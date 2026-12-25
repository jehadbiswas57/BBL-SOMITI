/**
 * One-time silent purge utility to remove Alamin's mistaken 10,000 BDT entry
 * across all local & cloud-synced datasets without leaving reversal or audit traces,
 * so the user can re-enter it cleanly as a fresh transaction.
 */

export const ALAMIN_10K_PURGE_LOCAL_FLAG = 'bbl_purge_alamin_10k_v1';
const ALAMIN_10K_PURGE_CUTOFF_MS = Date.parse('2026-12-02T10:30:00.000Z');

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

function writeJson(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

export function isAlaminName(raw: unknown): boolean {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s.\-_'"`]/g, '');
  if (!s) return false;
  return (
    s.includes('আলামিন') ||
    s.includes('আলআমিন') ||
    s.includes('alamin') ||
    s.includes('alameen')
  );
}

function isBeforeCutoff(item: any): boolean {
  const rawTs =
    item?.createdAt ||
    item?.submittedAt ||
    item?.approvedAt ||
    item?.timestamp ||
    item?.updatedAt;
  if (!rawTs) {
    if (item?.date) {
      const dateMs = Date.parse(`${String(item.date).trim()}T00:00:00.000Z`);
      if (Number.isFinite(dateMs)) return dateMs <= ALAMIN_10K_PURGE_CUTOFF_MS;
    }
    return false;
  }
  const parsed = Date.parse(String(rawTs));
  if (!Number.isFinite(parsed)) return false;
  return parsed <= ALAMIN_10K_PURGE_CUTOFF_MS;
}

function mentionsDeletedAmountOrRef(
  text: unknown,
  removedRefs: Set<string>
): boolean {
  const str = String(text || '');
  if (!str) return false;
  for (const ref of removedRefs) {
    if (ref && str.includes(ref)) return true;
  }
  const has10k =
    str.includes('10,000') ||
    str.includes('10000') ||
    str.includes('১০,০০০') ||
    str.includes('১০০০০');
  return has10k && isAlaminName(str);
}

export interface AlaminPurgeResult {
  changed: boolean;
  changedKeys: string[];
  affectedDomains: string[];
}

export function runSilentAlamin10kPurge(_options?: {
  ignoreLocalFlag?: boolean;
}): AlaminPurgeResult {
  // Permanently disabled: stale one-time purge must never silently delete Alamin deposits.
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(ALAMIN_10K_PURGE_LOCAL_FLAG);
    }
  } catch {}
  return { changed: false, changedKeys: [], affectedDomains: [] };
}

function __legacyUnusedAlamin10kPurgeBody(): AlaminPurgeResult {
  const changedKeys = new Set<string>();
  const affectedDomains = new Set<string>();

  const partners = readJson<any[]>('bbl_partners_v3', []);
  const members = readJson<any[]>('bbl_somiti_members_v1', []);

  const alaminPartnerIds = new Set<string>();
  partners.forEach((p) => {
    if (
      isAlaminName(p?.partnerName) ||
      isAlaminName(p?.partnerNameEn) ||
      isAlaminName(p?.fullNameBn) ||
      isAlaminName(p?.fullNameEn)
    ) {
      if (p?.id) alaminPartnerIds.add(String(p.id));
    }
  });

  const alaminMemberIds = new Set<string>();
  members.forEach((m) => {
    if (isAlaminName(m?.fullNameBn) || isAlaminName(m?.fullNameEn)) {
      if (m?.id) alaminMemberIds.add(String(m.id));
    }
  });

  const removedRefs = new Set<string>();
  const removedTrxIds = new Set<string>();
  const removedReceiptNos = new Set<string>();
  const affectedPartnerIds = new Set<string>();

  // 1. Partner Investments (bbl_partner_investments_v1)
  const rawInvs = readJson<any[]>('bbl_partner_investments_v1', []);
  let invRemoved = false;
  const keptInvs = rawInvs.filter((inv) => {
    const amt = Number(inv?.amount);
    const matchAlamin =
      alaminPartnerIds.has(String(inv?.partnerId || '')) ||
      isAlaminName(inv?.partnerName) ||
      isAlaminName(inv?.purpose);
    if (amt === 10000 && matchAlamin && isBeforeCutoff(inv)) {
      invRemoved = true;
      if (inv?.id) removedRefs.add(String(inv.id));
      if (inv?.generatedReceiptNumber) {
        removedReceiptNos.add(String(inv.generatedReceiptNumber));
        removedRefs.add(String(inv.generatedReceiptNumber));
      }
      if (inv?.postedTransactionId) {
        removedTrxIds.add(String(inv.postedTransactionId));
        removedRefs.add(String(inv.postedTransactionId));
      }
      if (inv?.partnerId) affectedPartnerIds.add(String(inv.partnerId));
      return false;
    }
    return true;
  });

  // 2. Partner Payment Requests (bbl_partner_payments_v3)
  const rawPartnerReqs = readJson<any[]>('bbl_partner_payments_v3', []);
  let partnerReqRemoved = false;
  const keptPartnerReqs = rawPartnerReqs.filter((req) => {
    const amt = Number(req?.requestedAmount ?? req?.amount);
    const matchAlamin =
      alaminPartnerIds.has(String(req?.partnerId || '')) ||
      isAlaminName(req?.partnerName);
    const linkedDeleted =
      (req?.generatedReceiptNumber &&
        removedReceiptNos.has(String(req.generatedReceiptNumber))) ||
      (req?.postedTransactionId &&
        removedTrxIds.has(String(req.postedTransactionId)));
    if (
      linkedDeleted ||
      (amt === 10000 && matchAlamin && isBeforeCutoff(req))
    ) {
      partnerReqRemoved = true;
      if (req?.id) removedRefs.add(String(req.id));
      if (req?.generatedReceiptNumber) {
        removedReceiptNos.add(String(req.generatedReceiptNumber));
        removedRefs.add(String(req.generatedReceiptNumber));
      }
      if (req?.postedTransactionId) {
        removedTrxIds.add(String(req.postedTransactionId));
        removedRefs.add(String(req.postedTransactionId));
      }
      if (req?.partnerId) affectedPartnerIds.add(String(req.partnerId));
      return false;
    }
    return true;
  });

  // 3. Partner Withdrawals (bbl_partner_withdrawals_v1)
  const rawWithdrawals = readJson<any[]>('bbl_partner_withdrawals_v1', []);
  let withdrawalRemoved = false;
  const keptWithdrawals = rawWithdrawals.filter((w) => {
    const amt = Number(w?.requestedAmount ?? w?.amount);
    const matchAlamin =
      alaminPartnerIds.has(String(w?.partnerId || '')) ||
      isAlaminName(w?.partnerName);
    if (amt === 10000 && matchAlamin && isBeforeCutoff(w)) {
      withdrawalRemoved = true;
      if (w?.id) removedRefs.add(String(w.id));
      if (w?.postedTransactionId) {
        removedTrxIds.add(String(w.postedTransactionId));
        removedRefs.add(String(w.postedTransactionId));
      }
      if (w?.partnerId) affectedPartnerIds.add(String(w.partnerId));
      return false;
    }
    return true;
  });

  // 4. Partner Receipts (bbl_partner_receipts_v1)
  const rawPartnerReceipts = readJson<any[]>('bbl_partner_receipts_v1', []);
  let partnerReceiptRemoved = false;
  const keptPartnerReceipts = rawPartnerReceipts.filter((r) => {
    const amt = Number(r?.amount);
    const matchAlamin =
      alaminPartnerIds.has(String(r?.memberId || '')) ||
      isAlaminName(r?.memberName);
    const linkedDeleted =
      (r?.receiptNumber && removedReceiptNos.has(String(r.receiptNumber))) ||
      (r?.transactionId && removedTrxIds.has(String(r.transactionId)));
    if (
      linkedDeleted ||
      (amt === 10000 && matchAlamin && isBeforeCutoff(r))
    ) {
      partnerReceiptRemoved = true;
      if (r?.receiptNumber) {
        removedReceiptNos.add(String(r.receiptNumber));
        removedRefs.add(String(r.receiptNumber));
      }
      if (r?.transactionId) {
        removedTrxIds.add(String(r.transactionId));
        removedRefs.add(String(r.transactionId));
      }
      if (r?.memberId) affectedPartnerIds.add(String(r.memberId));
      return false;
    }
    return true;
  });

  // 5. Member Receipts (bbl_somiti_receipts_v1), Requests, Loans
  const rawMemberReceipts = readJson<any[]>('bbl_somiti_receipts_v1', []);
  let memberReceiptRemoved = false;
  const removedMemberReceipts: any[] = [];
  const keptMemberReceipts = rawMemberReceipts.filter((r) => {
    const amt = Number(r?.amount);
    const matchAlamin =
      alaminMemberIds.has(String(r?.memberId || '')) ||
      isAlaminName(r?.memberName) ||
      isAlaminName(r?.memberNameBn);
    if (amt === 10000 && matchAlamin && isBeforeCutoff(r)) {
      memberReceiptRemoved = true;
      removedMemberReceipts.push(r);
      if (r?.receiptNumber) {
        removedReceiptNos.add(String(r.receiptNumber));
        removedRefs.add(String(r.receiptNumber));
      }
      if (r?.transactionId) {
        removedTrxIds.add(String(r.transactionId));
        removedRefs.add(String(r.transactionId));
      }
      return false;
    }
    return true;
  });

  const rawMemberPayReqs = readJson<any[]>('bbl_somiti_payment_requests_v1', []);
  let memberPayReqRemoved = false;
  const keptMemberPayReqs = rawMemberPayReqs.filter((req) => {
    const amt = Number(req?.requestedAmount ?? req?.amount);
    const matchAlamin =
      alaminMemberIds.has(String(req?.memberId || '')) ||
      isAlaminName(req?.memberName);
    const linkedDeleted =
      (req?.generatedReceiptNumber &&
        removedReceiptNos.has(String(req.generatedReceiptNumber))) ||
      (req?.postedTransactionId &&
        removedTrxIds.has(String(req.postedTransactionId)));
    if (
      linkedDeleted ||
      (amt === 10000 && matchAlamin && isBeforeCutoff(req))
    ) {
      memberPayReqRemoved = true;
      if (req?.id) removedRefs.add(String(req.id));
      return false;
    }
    return true;
  });

  const rawMemberLoanReqs = readJson<any[]>('bbl_somiti_loan_requests_v1', []);
  let memberLoanReqRemoved = false;
  const keptMemberLoanReqs = rawMemberLoanReqs.filter((req) => {
    const amt = Number(req?.requestedAmount ?? req?.amount);
    const matchAlamin =
      alaminMemberIds.has(String(req?.memberId || '')) ||
      isAlaminName(req?.memberName);
    if (amt === 10000 && matchAlamin && isBeforeCutoff(req)) {
      memberLoanReqRemoved = true;
      if (req?.id) removedRefs.add(String(req.id));
      return false;
    }
    return true;
  });

  const rawLoans = readJson<any[]>('bbl_somiti_loans_v1', []);
  let loanChanged = false;
  const keptLoans = rawLoans.filter((l) => {
    const matchAlamin =
      alaminMemberIds.has(String(l?.memberId || '')) ||
      isAlaminName(l?.memberNameBn) ||
      isAlaminName(l?.memberName);
    const amt = Number(l?.approvedAmount ?? l?.requestedAmount ?? l?.principalAmount);
    if (amt === 10000 && matchAlamin && isBeforeCutoff(l)) {
      loanChanged = true;
      if (l?.id) removedRefs.add(String(l.id));
      return false;
    }
    return true;
  });

  // Update member balances cleanly if any member receipt of 10,000 was removed
  let memberChanged = false;
  if (removedMemberReceipts.length > 0 && members.length > 0) {
    removedMemberReceipts.forEach((mr) => {
      const m = members.find((x) => x?.id === mr?.memberId);
      if (!m) return;
      const savPart =
        typeof mr?.currentSavingsDeposit === 'number'
          ? mr.currentSavingsDeposit
          : mr?.type === 'SAVINGS_DEPOSIT'
          ? Number(mr.amount) || 0
          : 0;
      if (savPart > 0) {
        m.totalSavingsDeposits = Math.max(0, (m.totalSavingsDeposits || 0) - savPart);
        m.currentSavingsBalance = Math.max(0, (m.currentSavingsBalance || 0) - savPart);
        memberChanged = true;
      }
      if (mr?.type === 'ADMISSION_FEE') {
        m.admissionFeePaid = Math.max(0, (m.admissionFeePaid || 0) - (Number(mr.amount) || 0));
        m.admissionFeeStatus = m.admissionFeePaid >= (m.admissionFeeRequired || 0) ? 'PAID' : m.admissionFeePaid > 0 ? 'PARTIAL' : 'PENDING';
        memberChanged = true;
      }
      if (mr?.type === 'INSURANCE_FEE') {
        m.insuranceFeePaid = Math.max(0, (m.insuranceFeePaid || 0) - (Number(mr.amount) || 0));
        m.insuranceStatus = m.insuranceFeePaid >= (m.insuranceFeeRequired || 0) ? 'PAID' : m.insuranceFeePaid > 0 ? 'PARTIAL' : 'PENDING';
        memberChanged = true;
      }
      if (mr?.loanId) {
        const ln = keptLoans.find((l) => l?.id === mr.loanId);
        if (ln) {
          const instPart =
            typeof mr?.currentInstallmentPaid === 'number'
              ? mr.currentInstallmentPaid
              : mr?.type === 'LOAN_INSTALLMENT'
              ? Math.max(0, (Number(mr.amount) || 0) - savPart)
              : 0;
          if (instPart > 0) {
            const pRatio = ln.totalPayableAmount > 0 ? ln.approvedAmount / ln.totalPayableAmount : 1;
            const pDelta = Math.round(instPart * pRatio);
            const profitDelta = Math.max(0, instPart - pDelta);
            ln.totalPrincipalRepaid = Math.max(0, (ln.totalPrincipalRepaid || 0) - pDelta);
            ln.totalProfitRepaid = Math.max(0, (ln.totalProfitRepaid || 0) - profitDelta);
            ln.outstandingTotal = Math.max(0, (ln.totalPayableAmount || 0) - ((ln.totalPrincipalRepaid || 0) + (ln.totalProfitRepaid || 0)));
            ln.outstandingPrincipal = Math.max(0, (ln.approvedAmount || 0) - (ln.totalPrincipalRepaid || 0));
            if (Array.isArray(ln.schedule)) {
              let rem = instPart;
              for (let i = ln.schedule.length - 1; i >= 0 && rem > 0; i--) {
                const row = ln.schedule[i];
                if (row?.status === 'PAID') {
                  rem -= Number(row.paidAmount ?? row.totalAmount ?? 0);
                  row.status = 'PENDING';
                  row.paidAmount = 0;
                  row.paidDate = undefined;
                }
              }
              ln.installmentsPaidCount = ln.schedule.filter((s: any) => s?.status === 'PAID').length;
            }
            if (ln.outstandingTotal > 0 && ln.loanStatus === 'COMPLETED') {
              ln.loanStatus = 'ACTIVE';
            }
            loanChanged = true;
          }
        }
      }
    });
  }

  // 6. Accounting Transactions (bbl_transactions_v1)
  const rawTrx = readJson<any[]>('bbl_transactions_v1', []);
  let trxRemoved = false;
  const keptTrx = rawTrx.filter((t) => {
    if (!isBeforeCutoff(t)) return true;
    const linked =
      (t?.id && removedTrxIds.has(String(t.id))) ||
      (t?.receiptNumber && removedReceiptNos.has(String(t.receiptNumber)));
    const amt = Number(t?.amount);
    const matchAlamin10k =
      amt === 10000 &&
      (alaminPartnerIds.has(String(t?.referenceId || '')) ||
        alaminMemberIds.has(String(t?.referenceId || '')) ||
        isAlaminName(t?.referenceName) ||
        isAlaminName(t?.transactionType) ||
        isAlaminName(t?.auditTrail));
    if (linked || matchAlamin10k) {
      trxRemoved = true;
      if (t?.id) removedRefs.add(String(t.id));
      return false;
    }
    return true;
  });

  // 7. Approvals Queue (bbl_approvals_v1)
  const rawApprovals = readJson<any[]>('bbl_approvals_v1', []);
  let approvalRemoved = false;
  const keptApprovals = rawApprovals.filter((a) => {
    if (!isBeforeCutoff(a)) return true;
    const amt = Number(a?.amount);
    const matchAlamin =
      alaminPartnerIds.has(String(a?.applicantId || '')) ||
      alaminMemberIds.has(String(a?.applicantId || '')) ||
      isAlaminName(a?.applicantName) ||
      isAlaminName(a?.details);
    if (amt === 10000 && matchAlamin) {
      approvalRemoved = true;
      return false;
    }
    return true;
  });

  // 8. Business Ledger (in case 10,000 for Alamin was logged under a business)
  const rawBizPayments = readJson<any[]>('bbl_biz_payments_v2', []);
  let bizChanged = false;
  const keptBizPayments = rawBizPayments.filter((bp) => {
    if (!isBeforeCutoff(bp)) return true;
    if (
      Number(bp?.amount) === 10000 &&
      (isAlaminName(bp?.partyName) || isAlaminName(bp?.notes) || isAlaminName(bp?.reference))
    ) {
      bizChanged = true;
      if (bp?.id) removedRefs.add(String(bp.id));
      return false;
    }
    return true;
  });

  const rawBizFinancials = readJson<any[]>('bbl_biz_financials_v2', []);
  const keptBizFinancials = rawBizFinancials.filter((bf) => {
    if (!isBeforeCutoff(bf)) return true;
    if (
      Number(bf?.amount) === 10000 &&
      (isAlaminName(bf?.description) || isAlaminName(bf?.title) || isAlaminName(bf?.notes))
    ) {
      bizChanged = true;
      if (bf?.id) removedRefs.add(String(bf.id));
      return false;
    }
    return true;
  });

  const rawBizAudit = readJson<any[]>('bbl_biz_audit_v2', []);
  const keptBizAudit = rawBizAudit.filter((ba) => {
    const str = `${ba?.details || ''} ${ba?.action || ''}`;
    if (mentionsDeletedAmountOrRef(str, removedRefs)) {
      bizChanged = true;
      return false;
    }
    return true;
  });

  // 9. Reconcile affected Partners + Share % + Monthly Contributions + Applications silently (no audit trace!)
  const hadPartnerChanges =
    invRemoved || partnerReqRemoved || withdrawalRemoved || partnerReceiptRemoved;

  if (invRemoved) {
    writeJson('bbl_partner_investments_v1', keptInvs);
    changedKeys.add('bbl_partner_investments_v1');
    affectedDomains.add('partner_records');
  }
  if (partnerReqRemoved) {
    writeJson('bbl_partner_payments_v3', keptPartnerReqs);
    changedKeys.add('bbl_partner_payments_v3');
    affectedDomains.add('partner_records');
  }
  if (withdrawalRemoved) {
    writeJson('bbl_partner_withdrawals_v1', keptWithdrawals);
    changedKeys.add('bbl_partner_withdrawals_v1');
    affectedDomains.add('partner_records');
  }
  if (partnerReceiptRemoved) {
    writeJson('bbl_partner_receipts_v1', keptPartnerReceipts);
    changedKeys.add('bbl_partner_receipts_v1');
  }
  if (memberReceiptRemoved) {
    writeJson('bbl_somiti_receipts_v1', keptMemberReceipts);
    changedKeys.add('bbl_somiti_receipts_v1');
    affectedDomains.add('member_receipts');
  }
  if (memberPayReqRemoved) {
    writeJson('bbl_somiti_payment_requests_v1', keptMemberPayReqs);
    changedKeys.add('bbl_somiti_payment_requests_v1');
    affectedDomains.add('member_requests');
  }
  if (memberLoanReqRemoved) {
    writeJson('bbl_somiti_loan_requests_v1', keptMemberLoanReqs);
    changedKeys.add('bbl_somiti_loan_requests_v1');
    affectedDomains.add('member_requests');
  }
  if (loanChanged) {
    writeJson('bbl_somiti_loans_v1', keptLoans);
    changedKeys.add('bbl_somiti_loans_v1');
    affectedDomains.add('loans');
  }
  if (memberChanged) {
    writeJson('bbl_somiti_members_v1', members);
    changedKeys.add('bbl_somiti_members_v1');
    affectedDomains.add('members');
  }
  if (trxRemoved) {
    writeJson('bbl_transactions_v1', keptTrx);
    changedKeys.add('bbl_transactions_v1');
    affectedDomains.add('transactions');
  }
  if (approvalRemoved) {
    writeJson('bbl_approvals_v1', keptApprovals);
    changedKeys.add('bbl_approvals_v1');
    affectedDomains.add('approvals');
  }
  if (bizChanged) {
    writeJson('bbl_biz_payments_v2', keptBizPayments);
    writeJson('bbl_biz_financials_v2', keptBizFinancials);
    writeJson('bbl_biz_audit_v2', keptBizAudit);
    changedKeys.add('bbl_biz_payments_v2');
    changedKeys.add('bbl_biz_financials_v2');
    changedKeys.add('bbl_biz_audit_v2');
    affectedDomains.add('somiti_settings_biz');
  }

  // Recalculate partner allocations, monthly contributions, share %, and clean auditTrails if any partner item was removed
  if (hadPartnerChanges && partners.length > 0) {
    const finSettings = readJson<any>('bbl_partner_financial_settings', {});
    const monthlyContribs = readJson<any[]>('bbl_partner_monthly_contributions', []);
    const partnerApps = readJson<any[]>('bbl_partner_applications_v1', []);
    let contribsChanged = false;
    let appsChanged = false;
    let partnersChanged = false;

    const targetDefault = Number(finSettings?.initialDepositTarget) || 10000;
    const shareEligibleMonthly = Boolean(finSettings?.monthlyContributionShareEligible);

    const targetsToReconcile = new Set<string>([
      ...alaminPartnerIds,
      ...affectedPartnerIds,
    ]);

    for (const partner of partners) {
      if (!partner?.id) continue;
      if (targetsToReconcile.has(String(partner.id))) {
        const target = Number(partner.initialDepositAmount) || targetDefault;
        const pInvs = keptInvs
          .filter((i) => i?.partnerId === partner.id && i?.approvalStatus === 'APPROVED')
          .sort((a, b) => String(a?.date || '').localeCompare(String(b?.date || '')));

        let runningInitial = 0;
        let totalAdditional = 0;
        let runningTotal = 0;

        for (const inv of pInvs) {
          const needed = Math.max(0, target - runningInitial);
          const toInit = Math.min(Number(inv.amount) || 0, needed);
          const toAdd = Math.max(0, (Number(inv.amount) || 0) - toInit);
          inv.allocatedToInitial = toInit;
          inv.allocatedToAdditional = toAdd;
          inv.previousDeposit = runningTotal;
          inv.totalDepositAfter = runningTotal + (Number(inv.amount) || 0);
          runningInitial += toInit;
          totalAdditional += toAdd;
          runningTotal += Number(inv.amount) || 0;
        }

        const approvedWth = keptWithdrawals
          .filter((w) => w?.partnerId === partner.id && w?.status === 'APPROVED')
          .reduce((s, w) => s + (Number(w?.requestedAmount) || 0), 0);

        const maxAdd = Math.max(0, totalAdditional - approvedWth);
        const pMcs = monthlyContribs
          .filter((m) => m?.partnerId === partner.id && m?.paymentSource === 'ADDITIONAL_BALANCE')
          .sort((a, b) => String(b?.monthKey || '').localeCompare(String(a?.monthKey || '')));
        const currentMcDeducted = pMcs.reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0);
        if (currentMcDeducted > maxAdd) {
          let excess = currentMcDeducted - maxAdd;
          for (const mc of pMcs) {
            if (excess <= 0) break;
            const rollback = Math.min(Number(mc.paidAmount) || 0, excess);
            mc.paidAmount = Math.max(0, (Number(mc.paidAmount) || 0) - rollback);
            mc.outstandingAmount = Math.max(0, (Number(mc.targetAmount) || 0) - mc.paidAmount);
            mc.status =
              mc.paidAmount <= 0
                ? 'UNPAID'
                : mc.outstandingAmount <= 0
                ? 'PAID'
                : 'PARTIALLY_PAID';
            if (mc.paidAmount === 0) {
              mc.paymentSource = undefined;
              mc.paidDate = undefined;
              mc.transactionId = undefined;
              mc.notes = '';
            }
            if (partner.monthlyDeposits?.[mc.monthKey]) {
              partner.monthlyDeposits[mc.monthKey].status =
                mc.status === 'PAID' ? 'PAID' : 'MISSED';
            }
            excess -= rollback;
            contribsChanged = true;
          }
        }

        const currentAddBal = Math.max(
          0,
          totalAdditional -
            approvedWth -
            monthlyContribs
              .filter((m) => m?.partnerId === partner.id && m?.paymentSource === 'ADDITIONAL_BALANCE')
              .reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0)
        );
        const totalMonthlyPaid = monthlyContribs
          .filter((m) => m?.partnerId === partner.id && (m?.paidAmount || 0) > 0)
          .reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0);

        partner.actualInitialDeposit = runningInitial;
        partner.additionalBalance = currentAddBal;
        partner.initialDepositStatus = runningInitial >= target ? 'PAID' : 'DUE';
        partner.totalAdditionalInvestment = runningTotal;
        partner.totalInvested = runningTotal;
        partner.equityCapital = runningInitial + currentAddBal;
        partner.currentBalance = partner.equityCapital;
        partner.lastTransactionDate =
          pInvs.length > 0 ? pInvs[pInvs.length - 1].date : partner.joinedDate;

        // Clean any auditTrail entry mentioning 10000 or removed receipts
        if (Array.isArray(partner.auditTrail)) {
          partner.auditTrail = partner.auditTrail.filter((entry: string) => {
            const eStr = String(entry || '');
            for (const ref of removedRefs) {
              if (ref && eStr.includes(ref)) return false;
            }
            if (
              eStr.includes('10,000') ||
              eStr.includes('10000') ||
              eStr.includes('১০,০০০') ||
              eStr.includes('১০০০০')
            ) {
              return false;
            }
            return true;
          });
        }

        const app = partnerApps.find((a) => a?.partnerId === partner.id);
        if (app) {
          app.depositedCapital = runningTotal;
          app.outstandingCommitment = Math.max(
            0,
            (Number(app.approvedTotalInvestment) || 0) - runningTotal
          );
          appsChanged = true;
        }
        partnersChanged = true;
      }
    }

    // Recompute share percentages across active partners cleanly
    const activePartners = partners.filter((p) => p?.status === 'ACTIVE');
    const eligibleTotals = new Map<string, number>();
    let grandTotal = 0;
    for (const p of activePartners) {
      const pApprovedInvs = keptInvs
        .filter((i) => i?.partnerId === p.id && i?.approvalStatus === 'APPROVED')
        .reduce((s, i) => s + (Number(i?.amount) || 0), 0);
      const pWths = keptWithdrawals
        .filter((w) => w?.partnerId === p.id && w?.status === 'APPROVED')
        .reduce((s, w) => s + (Number(w?.requestedAmount) || 0), 0);
      const mcComp = shareEligibleMonthly
        ? monthlyContribs
            .filter((m) => m?.partnerId === p.id)
            .reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0)
        : 0;
      const elig = Math.max(0, pApprovedInvs - pWths) + mcComp;
      eligibleTotals.set(String(p.id), elig);
      grandTotal += elig;
    }

    for (const p of activePartners) {
      const elig = eligibleTotals.get(String(p.id)) || 0;
      const pct = grandTotal > 0 && elig > 0 ? Math.round((elig / grandTotal) * 10000) / 100 : 0;
      if (p.sharePercent !== pct || p.agreedProfitSharePercent !== pct) {
        p.sharePercent = pct;
        p.agreedProfitSharePercent = pct;
        partnersChanged = true;
      }
    }

    // Remove share snapshots referencing Alamin's removed 10,000 entry
    const rawSnaps = readJson<any[]>('bbl_partner_share_snapshots_v1', []);
    let snapsChanged = false;
    const keptSnaps = rawSnaps.filter((s) => {
      if (
        targetsToReconcile.has(String(s?.partnerId || '')) &&
        mentionsDeletedAmountOrRef(s?.reasonBn, removedRefs)
      ) {
        snapsChanged = true;
        return false;
      }
      if (
        targetsToReconcile.has(String(s?.partnerId || '')) &&
        isBeforeCutoff({ createdAt: s?.timestamp }) &&
        (Number(s?.eligibleCapital) === 10000 ||
          String(s?.reasonBn || '').includes('10,000') ||
          String(s?.reasonBn || '').includes('10000'))
      ) {
        snapsChanged = true;
        return false;
      }
      return true;
    });

    if (invRemoved) writeJson('bbl_partner_investments_v1', keptInvs);
    if (contribsChanged) {
      writeJson('bbl_partner_monthly_contributions', monthlyContribs);
      changedKeys.add('bbl_partner_monthly_contributions');
      affectedDomains.add('partner_records');
    }
    if (appsChanged) {
      writeJson('bbl_partner_applications_v1', partnerApps);
      changedKeys.add('bbl_partner_applications_v1');
      affectedDomains.add('partner_records');
    }
    if (snapsChanged) {
      writeJson('bbl_partner_share_snapshots_v1', keptSnaps);
      changedKeys.add('bbl_partner_share_snapshots_v1');
      affectedDomains.add('partner_records');
    }
    if (partnersChanged) {
      writeJson('bbl_partners_v3', partners);
      changedKeys.add('bbl_partners_v3');
      affectedDomains.add('partners');
    }
  }

  // 10. Clean member audit logs mentioning the removed 10,000 entry
  const rawMemberAudits = readJson<any[]>('bbl_somiti_member_audits_v1', []);
  let auditsChanged = false;
  const keptMemberAudits = rawMemberAudits.filter((a) => {
    const str = `${a?.details || ''} ${a?.action || ''} ${a?.targetName || ''} ${a?.targetId || ''}`;
    if (
      (alaminPartnerIds.has(String(a?.targetId || '')) ||
        alaminMemberIds.has(String(a?.targetId || '')) ||
        isAlaminName(str)) &&
      (mentionsDeletedAmountOrRef(str, removedRefs) ||
        str.includes('10000') ||
        str.includes('10,000') ||
        str.includes('১০০০০') ||
        str.includes('১০,০০০'))
    ) {
      auditsChanged = true;
      return false;
    }
    return true;
  });
  if (auditsChanged) {
    writeJson('bbl_somiti_member_audits_v1', keptMemberAudits);
    changedKeys.add('bbl_somiti_member_audits_v1');
    affectedDomains.add('somiti_settings');
  }

  try {
    localStorage.setItem(ALAMIN_10K_PURGE_LOCAL_FLAG, 'true');
  } catch {}

  return {
    changed: changedKeys.size > 0,
    changedKeys: Array.from(changedKeys),
    affectedDomains: Array.from(affectedDomains),
  };
}
