import { calculateLoan, getLocalTodayDateISO } from '../services/loanCalculator';
import { MemberLoan, MemberRecord, OfficialReceipt } from '../types/member';
import {
  persistLoansLocalAndIdb,
  persistMembersLocalAndIdb,
  persistReceiptsLocalAndIdb,
} from './memberIdbStorage';
import { isLoanDisbursementReceipt } from './ledgerDedupeHelper';

export const MOHSINA_LOAN_11_5_FIXED_LOCAL_FLAG = 'bbl_mohsina_loan_11_5_fixed_v1';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function isMohsinaBegumMember(member?: Partial<MemberRecord> | null): boolean {
  if (!member) return false;
  const bn = String(member.fullNameBn || '').trim();
  const en = String(member.fullNameEn || '').trim().toLowerCase();
  const userId = String(member.userId || '').trim().toLowerCase();
  return (
    bn.includes('মহসিনা') ||
    en.includes('mohsina') ||
    en.includes('mahsina') ||
    userId.includes('mohsina')
  );
}

function getReceiptInstallmentAmount(r: OfficialReceipt): number {
  if (Array.isArray(r.itemizedLines) && r.itemizedLines.length > 0) {
    let sum = 0;
    for (const line of r.itemizedLines) {
      const a = Number(line?.amount) || 0;
      if (a <= 0) continue;
      const cat = String((line as { category?: string })?.category || '');
      const lbl = String(line?.label || '');
      if (
        cat === 'LOAN_INSTALLMENT' ||
        lbl.includes('কিস্তি') ||
        lbl.toLowerCase().includes('installment')
      ) {
        sum += a;
      }
    }
    return sum;
  }
  if (typeof r.currentInstallmentPaid === 'number' && r.currentInstallmentPaid > 0) {
    return r.currentInstallmentPaid;
  }
  if (r.type === 'LOAN_INSTALLMENT') {
    return Number(r.amount) || 0;
  }
  return 0;
}

export interface MohsinaLoanFixResult {
  changed: boolean;
  changedKeys: string[];
  affectedDomains: string[];
}

/**
 * Silently updates Mohsina Begum's ৳30,000 loan to the exact agreed terms:
 * - Principal: ৳30,000
 * - Rate: 10% flat (৳3,000 profit => ৳33,000 total payable)
 * - Frequency: MONTHLY
 * - Duration: 12 months (1 year)
 * - Installment count: 11.5 (11 × ৳2,870 + 1 × ৳1,430 = 12 schedule rows)
 *
 * Strictly produces ZERO auditLogs or edit history markers.
 */
export function runSilentMohsinaLoanFix(options?: {
  ignoreLocalFlag?: boolean;
}): MohsinaLoanFixResult {
  if (typeof window === 'undefined') {
    return { changed: false, changedKeys: [], affectedDomains: [] };
  }

  const rawMembers = readJson<MemberRecord[]>('bbl_somiti_members_v1', []);
  const rawLoans = readJson<MemberLoan[]>('bbl_somiti_loans_v1', []);
  const rawReceipts = readJson<OfficialReceipt[]>('bbl_somiti_receipts_v1', []);
  const rawLoanRequests = readJson<any[]>('bbl_somiti_loan_requests_v1', []);

  if (!Array.isArray(rawMembers) || !Array.isArray(rawLoans)) {
    return { changed: false, changedKeys: [], affectedDomains: [] };
  }

  const mohsinaMembers = rawMembers.filter((m) => isMohsinaBegumMember(m));
  if (mohsinaMembers.length === 0) {
    return { changed: false, changedKeys: [], affectedDomains: [] };
  }

  const mohsinaIds = new Set(mohsinaMembers.map((m) => m.id));
  const alreadyCheckedLocally =
    !options?.ignoreLocalFlag &&
    localStorage.getItem(MOHSINA_LOAN_11_5_FIXED_LOCAL_FLAG) === 'true';

  const targetLoansQuick = rawLoans.filter(
    (l) =>
      l &&
      mohsinaIds.has(l.memberId) &&
      l.loanStatus !== 'REJECTED' &&
      (Number(l.approvedAmount) === 30000 || Number(l.requestedAmount) === 30000)
  );

  if (alreadyCheckedLocally && targetLoansQuick.length > 0) {
    const allAlreadyAligned = targetLoansQuick.every(
      (l) =>
        Number(l.installmentCount) === 11.5 &&
        Number(l.totalInstallments) === 12 &&
        Number(l.durationMonths) === 12 &&
        Number(l.profitRatePercent) === 10 &&
        Number(l.totalPayableAmount) === 33000 &&
        Number(l.regularInstallmentAmount) === 2870 &&
        Number(l.monthlyInstallmentAmount) === 2870 &&
        Number(l.lastInstallmentAmount) === 1430 &&
        l.repaymentFrequency === 'MONTHLY' &&
        Array.isArray(l.schedule) &&
        l.schedule.length === 12 &&
        Number(l.schedule[0]?.totalAmount) === 2870 &&
        Number(l.schedule[11]?.totalAmount) === 1430
    );
    if (allAlreadyAligned) {
      return { changed: false, changedKeys: [], affectedDomains: [] };
    }
  }

  const finalLoans = rawLoans.map((l) => ({ ...l }));
  const finalMembers = rawMembers.map((m) => ({ ...m }));
  const finalReceipts = Array.isArray(rawReceipts) ? rawReceipts.map((r) => ({ ...r })) : [];
  const finalLoanReqs = Array.isArray(rawLoanRequests) ? rawLoanRequests.map((rq) => ({ ...rq })) : [];

  let loansChanged = false;
  let membersChanged = false;
  let receiptsChanged = false;
  let loanReqsChanged = false;

  const activeLoanCountFor = (memberId: string) =>
    finalLoans.filter(
      (l) =>
        l.memberId === memberId &&
        (l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE')
    ).length;

  for (const loan of finalLoans) {
    if (
      !loan ||
      !mohsinaIds.has(loan.memberId) ||
      loan.loanStatus === 'REJECTED' ||
      (Number(loan.approvedAmount) !== 30000 && Number(loan.requestedAmount) !== 30000)
    ) {
      continue;
    }

    const memberLoanCount = activeLoanCountFor(loan.memberId);

    const matchingReceipts = finalReceipts
      .filter((r) => {
        if (!r || r.postedStatus === 'REVERSED' || r.type !== 'LOAN_INSTALLMENT') return false;
        if (isLoanDisbursementReceipt(r)) return false;
        const rNo = String(r.receiptNumber || '').trim();
        if (!rNo || /^RCP-.*-K\d+$/i.test(rNo)) return false;
        const belongs =
          r.loanId === loan.id ||
          (!r.loanId && r.memberId === loan.memberId && memberLoanCount <= 1);
        return belongs && getReceiptInstallmentAmount(r) > 0;
      })
      .sort((a, b) => {
        const da = a.paymentDate || '';
        const db = b.paymentDate || '';
        if (da !== db) return da.localeCompare(db);
        const rNoCmp = String(a.receiptNumber || '').localeCompare(String(b.receiptNumber || ''), undefined, {
          numeric: true,
        });
        if (rNoCmp !== 0) return rNoCmp;
        return (a.installmentNumber || 9999) - (b.installmentNumber || 9999);
      });

    const firstInstDate =
      loan.firstInstallmentDate ||
      loan.schedule?.[0]?.dueDate ||
      loan.disbursementDate ||
      loan.plannedDisbursementDate ||
      getLocalTodayDateISO();

    const calc = calculateLoan({
      principal: 30000,
      profitRatePercent: 10,
      installmentCount: 11.5,
      calculationMethod: 'FLAT',
      firstInstallmentDate: firstInstDate,
      repaymentFrequency: 'MONTHLY',
      durationMonths: 12,
      dueDayRule: loan.dueDayRule || 'DISBURSEMENT_DAY',
      customDueDay: loan.customDueDay,
    });

    const oldSchedule = Array.isArray(loan.schedule) ? loan.schedule : [];
    const newSchedule = calc.schedule.map((row, idx) => {
      const prevRow = oldSchedule[idx];
      const dueDate = prevRow?.dueDate || row.dueDate;
      const matchedR = matchingReceipts[idx];
      if (matchedR) {
        const paidAmt = getReceiptInstallmentAmount(matchedR);
        return {
          ...row,
          dueDate,
          status: 'PAID' as const,
          paidAmount: paidAmt,
          paidDate: matchedR.paymentDate,
        };
      }
      if (matchingReceipts.length === 0 && prevRow && prevRow.status === 'PAID' && (prevRow.paidAmount || 0) > 0) {
        return {
          ...row,
          dueDate,
          status: 'PAID' as const,
          paidAmount: prevRow.paidAmount,
          paidDate: prevRow.paidDate,
        };
      }
      return {
        ...row,
        dueDate,
        status: 'PENDING' as const,
        paidAmount: 0,
        paidDate: undefined,
      };
    });

    const totalPaidCount = newSchedule.filter((s) => s.status === 'PAID').length;
    const sumPaidFromReceipts =
      matchingReceipts.length > 0
        ? matchingReceipts.reduce((s, r) => s + getReceiptInstallmentAmount(r), 0)
        : newSchedule.reduce((s, row) => s + (row.paidAmount || 0), 0);

    const principalRatio = calc.totalPayableAmount > 0 ? 30000 / calc.totalPayableAmount : 1;
    const newPrinRepaid = Math.min(30000, Math.round(sumPaidFromReceipts * principalRatio));
    const newProfRepaid = Math.max(0, sumPaidFromReceipts - newPrinRepaid);
    const newOutPrin = Math.max(0, 30000 - newPrinRepaid);
    const newOutTotal = Math.max(0, calc.totalPayableAmount - sumPaidFromReceipts);
    const nextPending = newSchedule.find((s) => s.status !== 'PAID');

    const scheduleDiffer =
      !Array.isArray(loan.schedule) ||
      loan.schedule.length !== 12 ||
      loan.schedule.some((s, i) => {
        const t = newSchedule[i];
        return (
          s.installmentNumber !== t.installmentNumber ||
          Number(s.totalAmount) !== Number(t.totalAmount) ||
          Number(s.principalAmount) !== Number(t.principalAmount) ||
          Number(s.profitAmount) !== Number(t.profitAmount) ||
          s.status !== t.status ||
          Number(s.paidAmount || 0) !== Number(t.paidAmount || 0)
        );
      });

    const fieldsDiffer =
      Number(loan.requestedAmount) !== 30000 ||
      Number(loan.approvedAmount) !== 30000 ||
      Number(loan.profitRatePercent) !== 10 ||
      loan.calculationMethod !== 'FLAT' ||
      loan.repaymentFrequency !== 'MONTHLY' ||
      Number(loan.durationMonths) !== 12 ||
      Number(loan.installmentCount) !== 11.5 ||
      Number(loan.totalInstallments) !== 12 ||
      Number(loan.totalProfitAmount) !== 3000 ||
      Number(loan.totalPayableAmount) !== 33000 ||
      Number(loan.regularInstallmentAmount) !== 2870 ||
      Number(loan.monthlyInstallmentAmount) !== 2870 ||
      Number(loan.lastInstallmentAmount) !== 1430 ||
      Number(loan.installmentsPaidCount) !== totalPaidCount ||
      Number(loan.totalPrincipalRepaid) !== newPrinRepaid ||
      Number(loan.totalProfitRepaid) !== newProfRepaid ||
      Number(loan.outstandingPrincipal) !== newOutPrin ||
      Number(loan.outstandingTotal) !== newOutTotal;

    if (fieldsDiffer || scheduleDiffer) {
      loan.requestedAmount = 30000;
      loan.approvedAmount = 30000;
      loan.profitRatePercent = 10;
      loan.calculationMethod = 'FLAT';
      loan.repaymentFrequency = 'MONTHLY';
      loan.durationMonths = 12;
      loan.installmentCount = 11.5;
      loan.totalInstallments = 12;
      loan.totalProfitAmount = 3000;
      loan.totalPayableAmount = 33000;
      loan.regularInstallmentAmount = 2870;
      loan.monthlyInstallmentAmount = 2870;
      loan.lastInstallmentAmount = 1430;
      loan.firstInstallmentDate = firstInstDate;
      loan.schedule = newSchedule;
      if (Array.isArray((loan as any).installments)) {
        (loan as any).installments = newSchedule;
      }
      loan.installmentsPaidCount = totalPaidCount;
      loan.totalPrincipalRepaid = newPrinRepaid;
      loan.totalProfitRepaid = newProfRepaid;
      loan.outstandingPrincipal = newOutPrin;
      loan.outstandingTotal = newOutTotal;
      if (loan.loanStatus === 'ACTIVE' || loan.loanStatus === 'OVERDUE' || loan.loanStatus === 'COMPLETED') {
        if (newOutTotal <= 0) {
          loan.loanStatus = 'COMPLETED';
          loan.nextInstallmentDueDate = undefined;
        } else {
          if (loan.loanStatus === 'COMPLETED') {
            loan.loanStatus = 'ACTIVE';
          }
          loan.nextInstallmentDueDate = nextPending?.dueDate;
        }
      } else if (nextPending) {
        loan.nextInstallmentDueDate = nextPending.dueDate;
      }
      loansChanged = true;
    }

    // Silently align matching installment receipts' remainingLoanDueAfter against ৳33,000
    let runningPaid = 0;
    for (const r of matchingReceipts) {
      const currAmt = getReceiptInstallmentAmount(r);
      const expPrev = runningPaid;
      const expAfter = runningPaid + currAmt;
      const expRem = Math.max(0, 33000 - expAfter);
      if (
        r.previousInstallmentPaid !== expPrev ||
        r.currentInstallmentPaid !== currAmt ||
        r.totalInstallmentPaidAfter !== expAfter ||
        r.remainingLoanDueAfter !== expRem
      ) {
        r.previousInstallmentPaid = expPrev;
        r.currentInstallmentPaid = currAmt;
        r.totalInstallmentPaidAfter = expAfter;
        r.remainingLoanDueAfter = expRem;
        receiptsChanged = true;
      }
      runningPaid = expAfter;
    }
  }

  // Silently sync linked loan requests for Mohsina (if present)
  for (const rq of finalLoanReqs) {
    if (
      rq &&
      mohsinaIds.has(rq.memberId) &&
      Number(rq.requestedAmount) === 30000 &&
      (Number(rq.installmentCount) !== 11.5 ||
        Number(rq.durationMonths) !== 12 ||
        Number(rq.tenureMonths) !== 12 ||
        rq.repaymentFrequency !== 'MONTHLY')
    ) {
      rq.installmentCount = 11.5;
      rq.durationMonths = 12;
      rq.tenureMonths = 12;
      rq.repaymentFrequency = 'MONTHLY';
      loanReqsChanged = true;
    }
  }

  // Sync Member profile financial cache
  for (const member of finalMembers) {
    if (!mohsinaIds.has(member.id)) continue;
    const mLoans = finalLoans.filter(
      (l) =>
        l.memberId === member.id &&
        (l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE')
    );
    if (mLoans.length === 0) continue;

    const sumPrin = mLoans.reduce((s, l) => s + (l.totalPrincipalRepaid || 0), 0);
    const sumProf = mLoans.reduce((s, l) => s + (l.totalProfitRepaid || 0), 0);
    const sumOut = mLoans
      .filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
      .reduce((s, l) => s + (l.outstandingPrincipal || 0), 0);
    const focusLoan =
      (member.activeLoanId ? mLoans.find((l) => l.id === member.activeLoanId) : undefined) ||
      mLoans.find((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE');
    const nextPending = focusLoan?.schedule?.find((s) => s.status !== 'PAID');
    const expectedNextDate = focusLoan?.nextInstallmentDueDate || nextPending?.dueDate;
    const expectedNextAmt =
      focusLoan && focusLoan.loanStatus !== 'COMPLETED'
        ? nextPending?.totalAmount || focusLoan.regularInstallmentAmount || 2870
        : 0;

    if (
      member.totalLoanPrincipalPaid !== sumPrin ||
      member.totalLoanProfitPaid !== sumProf ||
      member.currentLoanOutstanding !== sumOut ||
      (expectedNextDate && member.nextInstallmentDate !== expectedNextDate) ||
      (expectedNextAmt > 0 && member.nextInstallmentAmount !== expectedNextAmt)
    ) {
      member.totalLoanPrincipalPaid = sumPrin;
      member.totalLoanProfitPaid = sumProf;
      member.currentLoanOutstanding = sumOut;
      if (expectedNextDate) member.nextInstallmentDate = expectedNextDate;
      if (expectedNextAmt > 0) member.nextInstallmentAmount = expectedNextAmt;
      membersChanged = true;
    }
  }

  const changedKeys: string[] = [];
  const affectedDomains: string[] = [];

  if (loansChanged) {
    persistLoansLocalAndIdb('bbl_somiti_loans_v1', finalLoans);
    changedKeys.push('bbl_somiti_loans_v1');
    affectedDomains.push('loans');
  }
  if (receiptsChanged) {
    persistReceiptsLocalAndIdb('bbl_somiti_receipts_v1', finalReceipts);
    changedKeys.push('bbl_somiti_receipts_v1');
    affectedDomains.push('member_receipts');
  }
  if (membersChanged) {
    persistMembersLocalAndIdb('bbl_somiti_members_v1', finalMembers);
    changedKeys.push('bbl_somiti_members_v1');
    affectedDomains.push('members');
  }
  if (loanReqsChanged) {
    writeJson('bbl_somiti_loan_requests_v1', finalLoanReqs);
    changedKeys.push('bbl_somiti_loan_requests_v1');
    affectedDomains.push('member_requests');
  }

  try {
    localStorage.setItem(MOHSINA_LOAN_11_5_FIXED_LOCAL_FLAG, 'true');
  } catch {}

  return {
    changed: changedKeys.length > 0,
    changedKeys,
    affectedDomains: Array.from(new Set(affectedDomains)),
  };
}
