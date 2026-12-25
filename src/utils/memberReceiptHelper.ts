import { MemberLoan, OfficialReceipt } from '../types/member';

const isDisbursementVoucher = (r: OfficialReceipt): boolean => {
  const rNo = String(r.receiptNumber || '').trim();
  if (/^LV-/i.test(rNo)) return true;
  const isInst =
    Boolean(r.installmentNumber) ||
    Boolean(r.detailsNote?.includes('কিস্তি আদায়')) ||
    Boolean(r.detailsNote?.includes('কিস্তি আদায়')) ||
    Boolean(r.detailsNote?.includes('Installment'));
  if (isInst) return false;
  return Boolean(
    r.detailsNote?.includes('বিতরণ') ||
      r.detailsNote?.includes('Disbursed') ||
      r.detailsNote?.includes('Disbursement')
  );
};

export interface CanonicalMemberReceiptsResult {
  visibleReceipts: OfficialReceipt[];
  installmentReceipts: OfficialReceipt[];
  voucherAndFeeReceipts: OfficialReceipt[];
}

/**
 * Single shared canonical filter, deduplication, and chronological sort for
 * member receipts used identically in both Admin MemberProfileDetail and MemberDashboardLayout.
 */
export function buildCanonicalMemberReceipts(
  receipts: OfficialReceipt[],
  loans: MemberLoan[]
): CanonicalMemberReceiptsResult {
  const validLoanIds = new Set(
    (loans || []).filter((l) => l.loanStatus !== 'REJECTED').map((l) => l.id)
  );

  const activeRaw = (receipts || []).filter((r) => {
    const rNo = String(r.receiptNumber || '').trim();
    if (
      !rNo ||
      /^RCP-.*-K\d+$/i.test(rNo) ||
      /^(RCP-MC-|RCP-ST-|ADJ-|BAL-ADJ-|TRX-CONTRA-)/i.test(rNo)
    ) {
      return false;
    }
    if (r.type === 'SAVINGS_DEPOSIT') return false;
    if (r.postedStatus === 'REVERSED') return false;
    if ((Number(r.amount) || 0) <= 0) return false;
    if (r.type === 'LOAN_INSTALLMENT' && r.loanId && loans.length > 0 && !validLoanIds.has(r.loanId)) {
      return false;
    }
    return true;
  });

  const seenRcpNos = new Set<string>();
  const seenTrxIds = new Set<string>();
  const seenDisbLoans = new Set<string>();
  const active = activeRaw.filter((r) => {
    const rNo = String(r.receiptNumber || '').trim();
    if (seenRcpNos.has(rNo)) return false;
    const trxId = String(r.transactionId || '').trim();
    if (trxId && !/^TRX-\d+$/i.test(trxId)) {
      if (seenTrxIds.has(trxId)) return false;
      seenTrxIds.add(trxId);
    }
    if (r.type === 'LOAN_INSTALLMENT' && isDisbursementVoucher(r)) {
      const matchedLoan =
        (r.loanId && (loans || []).find((l) => l.id === r.loanId)) ||
        (loans || []).find(
          (l) =>
            l.memberId === r.memberId &&
            Math.abs((l.approvedAmount || 0) - (Number(r.amount) || 0)) < 1 &&
            (!l.disbursementDate || !r.paymentDate || l.disbursementDate === r.paymentDate)
        );
      const disbKey =
        matchedLoan?.id ||
        r.loanId ||
        `${r.memberId}|${Math.round(Number(r.amount) || 0)}|${String(r.paymentDate || '').trim()}`;
      if (seenDisbLoans.has(disbKey)) return false;
      seenDisbLoans.add(disbKey);
    }
    seenRcpNos.add(rNo);
    return true;
  });

  const sortedAll = active.slice().sort((a, b) => {
    const da = a.paymentDate || '';
    const db = b.paymentDate || '';
    if (da !== db) return da.localeCompare(db);
    const disbA = isDisbursementVoucher(a) ? 0 : 1;
    const disbB = isDisbursementVoucher(b) ? 0 : 1;
    if (disbA !== disbB) return disbA - disbB;
    const ia = a.installmentNumber || 0;
    const ib = b.installmentNumber || 0;
    if (ia !== ib) return ia - ib;
    return String(a.receiptNumber || '').localeCompare(String(b.receiptNumber || ''), undefined, {
      numeric: true,
    });
  });

  const installmentReceipts = sortedAll.filter(
    (r) => r.type === 'LOAN_INSTALLMENT' && !isDisbursementVoucher(r)
  );
  const voucherAndFeeReceipts = sortedAll.filter(
    (r) => !(r.type === 'LOAN_INSTALLMENT' && !isDisbursementVoucher(r))
  );

  return {
    visibleReceipts: sortedAll,
    installmentReceipts,
    voucherAndFeeReceipts,
  };
}
