import React, { useMemo, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, CheckCircle2, Edit3, Save, Lock, AlertTriangle, RotateCcw, Upload, Trash2, Sparkles } from 'lucide-react';
import { OfficialReceipt, PaymentMethod } from '../../types/member';
import { Language } from '../../types';
import { BrandingSettings } from '../../types/dashboard';
import { memberService } from '../../services/memberService';
import { partnerService } from '../../services/partnerService';
import { partnerFinancialService } from '../../services/partnerFinancialService';
import { getActiveBranding, normalizeSomitiAddress, sanitizeSomitiName } from '../../data/defaultSettings';
import { formatAmountInBengaliWords, toBengaliDigits } from '../../utils/numberToBengaliWords';
import { removeSignatureBackground } from '../../utils/signatureBackgroundRemover';
import { emitCloudSyncApplied, emitLocalStorageMutation } from '../../utils/cloudSyncBus';
import { sanitizeAuthorityLabel } from '../../utils/authorityLabel';
import { compareInvestmentsChronological } from '../../utils/partnerIdentityHelper';

interface ReceiptModalProps {
  receipt: OfficialReceipt;
  lang: Language;
  branding?: BrandingSettings;
  onClose: () => void;
  hideProfitBreakdown?: boolean;
  canEditMetadata?: boolean;
  onReceiptUpdated?: (updated: OfficialReceipt | null) => void;
  onReportMistake?: (receipt: OfficialReceipt) => void;
}

function formatReceiptDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  return dateStr;
}

function formatPaymentMethodBn(method?: string): string {
  switch ((method || '').toUpperCase()) {
    case 'BANK':
      return 'ব্যাংক';
    case 'CASH':
      return 'ক্যাশ (নগদ)';
    case 'BKASH':
      return 'বিকাশ (bKash)';
    case 'NAGAD':
      return 'নগদ (Nagad)';
    case 'ROCKET':
      return 'রকেট (Rocket)';
    default:
      return method || 'ক্যাশ';
  }
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  receipt: propReceipt,
  lang,
  branding,
  onClose,
  hideProfitBreakdown = false,
  canEditMetadata = false,
  onReceiptUpdated,
  onReportMistake,
}) => {
  const isBn = lang === 'bn';
  const [liveReceipt, setLiveReceipt] = useState<OfficialReceipt>(propReceipt);
  const [isEditing, setIsEditing] = useState(false);
  const [editTab, setEditTab] = useState<'METADATA' | 'FINANCIAL'>('METADATA');
  const [editNotice, setEditNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmReverseOpen, setConfirmReverseOpen] = useState(false);
  const [reverseReason, setReverseReason] = useState('');

  const [liveDefaultSig, setLiveDefaultSig] = useState<string>(
    () => getActiveBranding().defaultReceiptSignatureUrl || branding?.defaultReceiptSignatureUrl || ''
  );

  useEffect(() => {
    setLiveReceipt(propReceipt);
    setIsEditing(false);
    setEditTab('METADATA');
    setEditNotice(null);
    setConfirmReverseOpen(false);
    setReverseReason('');
    setLiveDefaultSig(
      getActiveBranding().defaultReceiptSignatureUrl || branding?.defaultReceiptSignatureUrl || ''
    );
  }, [propReceipt, branding?.defaultReceiptSignatureUrl]);

  const receipt = liveReceipt;
  const activeBranding = branding || getActiveBranding();
  const somitiNameEn = activeBranding.englishName || 'BBL SOMITI';
  const somitiNameBn = sanitizeSomitiName(activeBranding.banglaName) || 'বি বি এল সমিতি';
  const somitiAddress = normalizeSomitiAddress(activeBranding.address);
  const logoSrc = activeBranding.logoUrl || '/bbl-logo.png';

  const isPartnerReceipt =
    receipt.variant !== undefined
      ? receipt.variant === 'PARTNER'
      : Boolean(
          receipt.receiptNumber?.startsWith('RCP-INV') ||
            receipt.receiptNumber?.startsWith('RCP-DEP') ||
            receipt.receiptNumber?.startsWith('RCP-MC') ||
            receipt.receiptNumber?.startsWith('RCP-PTR') ||
            receipt.receivedBy?.includes('অংশীদার') ||
            receipt.detailsNote?.includes('পার্টনার') ||
            receipt.detailsNote?.includes('মাসিক চাঁদা')
        );

  const associatedLoan = receipt.loanId ? memberService.getLoanById(receipt.loanId) : null;
  const isDisbursementVoucher = Boolean(
    /^LV-/i.test(String(receipt.receiptNumber || '').trim()) ||
      (!receipt.installmentNumber &&
        (receipt.detailsNote?.includes('বিতরণ') ||
          receipt.detailsNote?.includes('Disbursed') ||
          receipt.detailsNote?.includes('Disbursement')))
  );

  const serialInstallmentNo = useMemo(() => {
    if (isPartnerReceipt || isDisbursementVoucher) return undefined;
    if (typeof receipt.installmentNumber === 'number' && receipt.installmentNumber > 0) {
      return receipt.installmentNumber;
    }
    if (receipt.detailsNote) {
      const m = /(\d+)\s*নং\s*কিস্তি/.exec(receipt.detailsNote);
      if (m) return Number(m[1]);
    }
    return undefined;
  }, [isPartnerReceipt, isDisbursementVoucher, receipt.installmentNumber, receipt.detailsNote]);

  const effectiveReceiptDate = formatReceiptDate(
    isDisbursementVoucher && associatedLoan?.disbursementDate
      ? associatedLoan.disbursementDate
      : receipt.paymentDate
  );

  // Resolve exact previousDeposit, totalDepositAfter, installment/savings snapshots, AND per-category table rows
  const {
    previousDeposit,
    totalDepositAfter,
    memberTableRows,
  } = useMemo(() => {
    const storedMatch = isPartnerReceipt
      ? partnerFinancialService.getReceiptByNumber(receipt.receiptNumber, receipt.memberId)
      : memberService.getReceiptByNumber(receipt.receiptNumber);

    const resolveMemberSnapshots = () => {
      if (isPartnerReceipt) {
        return {
          previousInstallmentPaid: 0,
          currentInstallmentPaid: 0,
          totalInstallmentPaidAfter: 0,
          remainingLoanDueAfter: 0,
          previousSavingsBalance: 0,
          currentSavingsDeposit: 0,
          totalSavingsAfter: 0,
        };
      }

      const member = memberService.getMemberById(receipt.memberId);
      const memberReceipts = memberService.getReceiptsByMember(receipt.memberId);

      // Extract current installment & savings components
      let currInst = 0;
      let currSav = 0;
      if (receipt.itemizedLines && receipt.itemizedLines.length > 0) {
        for (const line of receipt.itemizedLines) {
          const lbl = line.label || '';
          const amt = Number(line.amount) || 0;
          if (lbl.includes('কিস্তি') || lbl.includes('Installment')) currInst += amt;
          else if (lbl.includes('সঞ্চয়') || lbl.includes('সঞ্চয়') || lbl.includes('Savings')) currSav += amt;
        }
      } else if (
        typeof receipt.currentInstallmentPaid === 'number' ||
        typeof receipt.currentSavingsDeposit === 'number'
      ) {
        currInst = Math.max(0, Number(receipt.currentInstallmentPaid) || 0);
        currSav = Math.max(0, Number(receipt.currentSavingsDeposit) || 0);
      } else if (receipt.type === 'LOAN_INSTALLMENT' && !isDisbursementVoucher) {
        currInst = Number(receipt.amount) || 0;
      } else if (receipt.type === 'SAVINGS_DEPOSIT') {
        currSav = Number(receipt.amount) || 0;
      }

      const storedOrSelf = storedMatch || receipt;

      let prevInst =
        typeof storedOrSelf.previousInstallmentPaid === 'number'
          ? Math.max(0, storedOrSelf.previousInstallmentPaid)
          : undefined;
      if (prevInst === undefined && receipt.type === 'LOAN_INSTALLMENT' && !isDisbursementVoucher) {
        const loanReceipts = memberReceipts
          .filter(
            (r) =>
              r.postedStatus !== 'REVERSED' &&
              r.type === 'LOAN_INSTALLMENT' &&
              (!receipt.loanId || r.loanId === receipt.loanId) &&
              !/^LV-/i.test(String(r.receiptNumber || '').trim()) &&
              !r.detailsNote?.includes('বিতরণ') &&
              !r.detailsNote?.includes('Disbursed') &&
              !r.detailsNote?.includes('Disbursement')
          )
          .slice()
          .reverse();
        const rIdx = loanReceipts.findIndex((r) => r.receiptNumber === receipt.receiptNumber);
        const getRInstAmt = (r: OfficialReceipt) => {
          if (typeof r.currentInstallmentPaid === 'number') return r.currentInstallmentPaid;
          if (r.itemizedLines && r.itemizedLines.length > 0) {
            return r.itemizedLines
              .filter((l) => l.label.includes('কিস্তি') || l.label.includes('Installment'))
              .reduce((s, l) => s + (Number(l.amount) || 0), 0);
          }
          return r.amount || 0;
        };
        if (rIdx >= 0) {
          prevInst = loanReceipts.slice(0, rIdx).reduce((s, r) => s + getRInstAmt(r), 0);
        } else {
          const totalRepaid = associatedLoan
            ? (associatedLoan.totalPrincipalRepaid || 0) + (associatedLoan.totalProfitRepaid || 0)
            : (member?.totalLoanPrincipalPaid || 0) + (member?.totalLoanProfitPaid || 0);
          prevInst = Math.max(0, totalRepaid - currInst);
        }
      }
      const safePrevInst = prevInst ?? 0;
      const totalInstAfter =
        typeof storedOrSelf.totalInstallmentPaidAfter === 'number'
          ? storedOrSelf.totalInstallmentPaidAfter
          : safePrevInst + currInst;

      const remLoanAfter =
        typeof storedOrSelf.remainingLoanDueAfter === 'number'
          ? Math.max(0, storedOrSelf.remainingLoanDueAfter)
          : associatedLoan
          ? Math.max(0, (associatedLoan.totalPayableAmount || 0) - totalInstAfter)
          : memberService.getMemberFinancialTotals(receipt.memberId).remainingLoanTotal;

      const prevSav =
        typeof storedOrSelf.previousSavingsBalance === 'number'
          ? Math.max(0, storedOrSelf.previousSavingsBalance)
          : Math.max(0, (member?.currentSavingsBalance || 0) - currSav);
      const totalSavAfter =
        typeof storedOrSelf.totalSavingsAfter === 'number'
          ? Math.max(0, storedOrSelf.totalSavingsAfter)
          : prevSav + currSav;

      return {
        previousInstallmentPaid: safePrevInst,
        currentInstallmentPaid: currInst,
        totalInstallmentPaidAfter: totalInstAfter,
        remainingLoanDueAfter: remLoanAfter,
        previousSavingsBalance: prevSav,
        currentSavingsDeposit: currSav,
        totalSavingsAfter: totalSavAfter,
      };
    };

    const computedInstSnapshot = resolveMemberSnapshots();

    const buildMemberTableRows = (): Array<{ label: string; amount: number; totalAfter: number }> => {
      if (isPartnerReceipt) return [];

      if (isDisbursementVoucher) {
        return [
          {
            label: 'ঋণ বিতরণ',
            amount: receipt.amount || 0,
            totalAfter: receipt.amount || 0,
          },
        ];
      }

      const member = memberService.getMemberById(receipt.memberId);
      const memberReceipts = memberService.getReceiptsByMember(receipt.memberId);
      const storedOrSelf = storedMatch || receipt;

      const defaultLabel =
        receipt.type === 'LOAN_INSTALLMENT'
          ? 'কিস্তি আদায়'
          : receipt.type === 'SAVINGS_DEPOSIT'
          ? receipt.detailsNote?.includes('ডিপিএস') || receipt.detailsNote?.includes('DPS')
            ? 'ডিপিএস জমা'
            : 'সঞ্চয় জমা'
          : receipt.type === 'ADMISSION_FEE'
          ? 'ভর্তি ফি জমা'
          : 'বীমা ফান্ড জমা';

      let rawLines: Array<{ label: string; amount: number; totalAfter?: number }> = [];
      if (storedOrSelf.itemizedLines && storedOrSelf.itemizedLines.length > 0) {
        rawLines = storedOrSelf.itemizedLines.map((l) => ({
          label: l.label,
          amount: Number(l.amount) || 0,
          totalAfter: typeof l.totalAfter === 'number' ? l.totalAfter : undefined,
        }));
      } else if (
        typeof storedOrSelf.currentInstallmentPaid === 'number' ||
        typeof storedOrSelf.currentSavingsDeposit === 'number'
      ) {
        const inst = Math.max(0, Number(storedOrSelf.currentInstallmentPaid) || 0);
        const sav = Math.max(0, Number(storedOrSelf.currentSavingsDeposit) || 0);
        if (inst > 0) rawLines.push({ label: 'কিস্তি আদায়', amount: inst });
        if (sav > 0) rawLines.push({ label: 'সঞ্চয় জমা', amount: sav });
      }
      if (rawLines.length === 0) {
        rawLines = [{ label: defaultLabel, amount: Number(receipt.amount) || 0 }];
      }

      const classifyLine = (label: string): 'INST' | 'SAV' | 'DPS' | 'ADM' | 'INS' | 'OTHER' => {
        if (label.includes('কিস্তি') || label.includes('Installment')) return 'INST';
        if (label.includes('সঞ্চয়') || label.includes('সঞ্চয়') || label.includes('Savings')) return 'SAV';
        if (label.includes('ডিপিএস') || label.includes('DPS')) return 'DPS';
        if (label.includes('ভর্তি') || label.includes('Admission')) return 'ADM';
        if (label.includes('বীমা') || label.includes('ইনস্যুরেন্স') || label.includes('Insurance')) return 'INS';
        return 'OTHER';
      };

      const extractReceiptCategoryAmt = (
        r: OfficialReceipt,
        cat: 'INST' | 'SAV' | 'DPS' | 'ADM' | 'INS'
      ): number => {
        if (r.itemizedLines && r.itemizedLines.length > 0) {
          return r.itemizedLines
            .filter((l) => classifyLine(l.label || '') === cat)
            .reduce((s, l) => s + (Number(l.amount) || 0), 0);
        }
        const isDpsNote = Boolean(r.detailsNote?.includes('ডিপিএস') || r.detailsNote?.includes('DPS'));
        if (cat === 'INST') {
          if (typeof r.currentInstallmentPaid === 'number') return Math.max(0, r.currentInstallmentPaid);
          return r.type === 'LOAN_INSTALLMENT' ? Number(r.amount) || 0 : 0;
        }
        if (cat === 'SAV') {
          if (typeof r.currentSavingsDeposit === 'number') return Math.max(0, r.currentSavingsDeposit);
          return r.type === 'SAVINGS_DEPOSIT' && !isDpsNote ? Number(r.amount) || 0 : 0;
        }
        if (cat === 'ADM') return r.type === 'ADMISSION_FEE' ? Number(r.amount) || 0 : 0;
        if (cat === 'INS') return r.type === 'INSURANCE_FEE' ? Number(r.amount) || 0 : 0;
        if (cat === 'DPS') return isDpsNote ? Number(r.amount) || 0 : 0;
        return 0;
      };

      // Chronological oldest-first list of non-reversed, non-disbursement receipts for this member
      const chronoReceipts = memberReceipts
        .filter(
          (r) =>
            r.postedStatus !== 'REVERSED' &&
            !/^LV-/i.test(String(r.receiptNumber || '').trim()) &&
            !r.detailsNote?.includes('বিতরণ') &&
            !r.detailsNote?.includes('Disbursed') &&
            !r.detailsNote?.includes('Disbursement')
        )
        .slice()
        .reverse()
        .map((r, idx) => ({ r, idx }))
        .sort((a, b) => {
          const cmp = (a.r.paymentDate || '').localeCompare(b.r.paymentDate || '');
          if (cmp !== 0) return cmp;
          return a.idx - b.idx;
        })
        .map((x) => x.r);

      const thisIdx = chronoReceipts.findIndex((r) => r.receiptNumber === receipt.receiptNumber);
      const subsequentReceipts = thisIdx >= 0 ? chronoReceipts.slice(thisIdx + 1) : [];

      let subsequentSavWithdrawals = 0;
      try {
        const rawTx = localStorage.getItem('bbl_transactions_v1');
        if (rawTx) {
          const txs = JSON.parse(rawTx) as Array<{
            memberId?: string;
            type?: string;
            status?: string;
            date?: string;
            amount?: number;
          }>;
          subsequentSavWithdrawals = txs
            .filter(
              (t) =>
                t.memberId === receipt.memberId &&
                t.type === 'SAVINGS_WITHDRAWAL' &&
                t.status !== 'REVERSED' &&
                (t.date || '') > (receipt.paymentDate || '')
            )
            .reduce((s, t) => s + (Number(t.amount) || 0), 0);
        }
      } catch {
        // ignore storage parse error
      }

      return rawLines.map((line) => {
        const amt = Math.max(0, Number(line.amount) || 0);
        if (typeof line.totalAfter === 'number' && line.totalAfter >= amt) {
          return { label: line.label, amount: amt, totalAfter: line.totalAfter };
        }

        const cat = classifyLine(line.label);
        if (cat === 'INST') {
          if (typeof storedOrSelf.totalInstallmentPaidAfter === 'number' && storedOrSelf.totalInstallmentPaidAfter >= amt) {
            return { label: line.label, amount: amt, totalAfter: storedOrSelf.totalInstallmentPaidAfter };
          }
          const subsequentLoanInst = subsequentReceipts
            .filter((r) => !receipt.loanId || r.loanId === receipt.loanId)
            .reduce((s, r) => s + extractReceiptCategoryAmt(r, 'INST'), 0);
          const currentLoanPaid = associatedLoan
            ? (associatedLoan.totalPrincipalRepaid || 0) + (associatedLoan.totalProfitRepaid || 0)
            : (member?.totalLoanPrincipalPaid || 0) + (member?.totalLoanProfitPaid || 0);
          return {
            label: line.label,
            amount: amt,
            totalAfter: Math.max(amt, currentLoanPaid - subsequentLoanInst),
          };
        }

        if (cat === 'SAV') {
          if (typeof storedOrSelf.totalSavingsAfter === 'number' && storedOrSelf.totalSavingsAfter >= amt && amt > 0) {
            return { label: line.label, amount: amt, totalAfter: storedOrSelf.totalSavingsAfter };
          }
          const subsequentSav = subsequentReceipts.reduce((s, r) => s + extractReceiptCategoryAmt(r, 'SAV'), 0);
          const currentSav = member?.currentSavingsBalance || 0;
          return {
            label: line.label,
            amount: amt,
            totalAfter: Math.max(amt, currentSav - subsequentSav + subsequentSavWithdrawals),
          };
        }

        if (cat === 'DPS') {
          const subsequentDps = subsequentReceipts.reduce((s, r) => s + extractReceiptCategoryAmt(r, 'DPS'), 0);
          const currentDps = Number((member as any)?.currentDpsBalance ?? (member as any)?.totalDpsDeposits ?? 0);
          return {
            label: line.label,
            amount: amt,
            totalAfter: Math.max(amt, currentDps - subsequentDps),
          };
        }

        if (cat === 'ADM') {
          const subsequentAdm = subsequentReceipts.reduce((s, r) => s + extractReceiptCategoryAmt(r, 'ADM'), 0);
          return {
            label: line.label,
            amount: amt,
            totalAfter: Math.max(amt, (member?.admissionFeePaid || 0) - subsequentAdm),
          };
        }

        if (cat === 'INS') {
          const subsequentIns = subsequentReceipts.reduce((s, r) => s + extractReceiptCategoryAmt(r, 'INS'), 0);
          return {
            label: line.label,
            amount: amt,
            totalAfter: Math.max(amt, (member?.insuranceFeePaid || 0) - subsequentIns),
          };
        }

        return { label: line.label, amount: amt, totalAfter: amt };
      });
    };

    const computedMemberRows = buildMemberTableRows();

    if (typeof receipt.previousDeposit === 'number') {
      const prev = Math.max(0, receipt.previousDeposit);
      const total =
        typeof receipt.totalDepositAfter === 'number'
          ? receipt.totalDepositAfter
          : prev + receipt.amount;
      return { previousDeposit: prev, totalDepositAfter: total, memberTableRows: computedMemberRows };
    }
    if (storedMatch && typeof storedMatch.previousDeposit === 'number') {
      const prev = Math.max(0, storedMatch.previousDeposit);
      const total =
        typeof storedMatch.totalDepositAfter === 'number'
          ? storedMatch.totalDepositAfter
          : prev + receipt.amount;
      return { previousDeposit: prev, totalDepositAfter: total, memberTableRows: computedMemberRows };
    }
    if (typeof receipt.totalDepositAfter === 'number') {
      return {
        previousDeposit: Math.max(0, receipt.totalDepositAfter - receipt.amount),
        totalDepositAfter: receipt.totalDepositAfter,
        memberTableRows: computedMemberRows,
      };
    }

    if (isPartnerReceipt) {
      const isMonthly =
        receipt.receiptNumber?.startsWith('RCP-MC') ||
        receipt.detailsNote?.includes('চাঁদা');

      if (isMonthly) {
        const mcList = partnerFinancialService
          .getMonthlyContributions(receipt.memberId)
          .filter((m) => m.paidAmount > 0);
        const totalPaidMc = mcList.reduce((s, m) => s + m.paidAmount, 0);
        const idx = mcList.findIndex((m) => m.receiptNumber === receipt.receiptNumber);
        if (idx >= 0) {
          const prev = mcList.slice(0, idx).reduce((s, m) => s + m.paidAmount, 0);
          return { previousDeposit: prev, totalDepositAfter: prev + receipt.amount, memberTableRows: computedMemberRows };
        }
        const prev = Math.max(0, totalPaidMc - receipt.amount);
        return { previousDeposit: prev, totalDepositAfter: prev + receipt.amount, memberTableRows: computedMemberRows };
      }

      const invs = partnerService
        .getInvestmentsByPartner(receipt.memberId)
        .filter((i) => i.approvalStatus === 'APPROVED')
        .sort(compareInvestmentsChronological);

      const matchIdx = invs.findIndex(
        (i) =>
          (receipt.receiptNumber && i.generatedReceiptNumber === receipt.receiptNumber) ||
          (receipt.transactionId && i.postedTransactionId === receipt.transactionId)
      );
      if (matchIdx >= 0) {
        const prev = invs.slice(0, matchIdx).reduce((s, i) => s + i.amount, 0);
        return { previousDeposit: prev, totalDepositAfter: prev + receipt.amount, memberTableRows: computedMemberRows };
      }

      const breakdown = partnerFinancialService.getPartnerAccountBreakdown(receipt.memberId);
      const prev = Math.max(0, breakdown.totalExternalDeposits - receipt.amount);
      return { previousDeposit: prev, totalDepositAfter: prev + receipt.amount, memberTableRows: computedMemberRows };
    }

    // Member fallback totals (for edit banner summary)
    const prevMember = Math.max(0, computedInstSnapshot.previousInstallmentPaid + (computedInstSnapshot.currentSavingsDeposit > 0 ? computedInstSnapshot.previousSavingsBalance : 0));
    return {
      previousDeposit: prevMember,
      totalDepositAfter: prevMember + receipt.amount,
      memberTableRows: computedMemberRows,
    };
  }, [receipt, isPartnerReceipt, associatedLoan, isDisbursementVoucher]);

  const resolvedMobile = useMemo(() => {
    if (receipt.memberMobile) return receipt.memberMobile;
    if (isPartnerReceipt) {
      return partnerService.getPartnerById(receipt.memberId)?.mobileNumber || '—';
    }
    return memberService.getMemberById(receipt.memberId)?.mobileNumber || '—';
  }, [receipt.memberMobile, receipt.memberId, isPartnerReceipt]);

  const rawRefCandidate = (receipt.referenceNumber || receipt.transactionReference || '').trim();
  const isSyntheticReference =
    !rawRefCandidate ||
    rawRefCandidate === receipt.receiptNumber ||
    rawRefCandidate === receipt.transactionId ||
    /^(TRX|RCP|INV|INV-REF|PTR-REF|PR-REF|DIRECT|COUNTER|DEP-ADM|BAL-ADJ|PAY-MAN)-/i.test(rawRefCandidate) ||
    /^\d{4}-\d{2}$/.test(rawRefCandidate) ||
    /\sকিস্তি-\d+$/.test(rawRefCandidate);
  const refDisplay = isSyntheticReference ? undefined : rawRefCandidate;

  const isReversed = receipt.postedStatus === 'REVERSED';
  const matchedPartnerInv = isPartnerReceipt
    ? partnerService.getInvestmentByIdOrReceipt(receipt.receiptNumber) ||
      (receipt.transactionId ? partnerService.getInvestmentByIdOrReceipt(receipt.transactionId) : undefined)
    : undefined;
  const canCorrectFinancial = !isReversed && (isPartnerReceipt ? Boolean(matchedPartnerInv) : !isDisbursementVoucher);
  const canDeleteReceipt = Boolean(canEditMetadata) && (isPartnerReceipt ? true : !isDisbursementVoucher);

  const [editForm, setEditForm] = useState({
    receiptNumber: receipt.receiptNumber || '',
    paymentDate: receipt.paymentDate || '',
    paymentTime: receipt.paymentTime || '',
    memberName: receipt.memberName || '',
    memberMobile: receipt.memberMobile || '',
    paymentMethod: (receipt.paymentMethod || 'CASH') as PaymentMethod,
    transactionReference: isSyntheticReference ? '' : rawRefCandidate,
    detailsNote: sanitizeAuthorityLabel(receipt.detailsNote, ''),
    receivedBy: receipt.receivedBy ? sanitizeAuthorityLabel(receipt.receivedBy) : '',
  });

  // Signature Upload & Auto Background Removal State
  const [authSigDraft, setAuthSigDraft] = useState<string>(receipt.authoritySignatureUrl || '');
  const [custSigDraft, setCustSigDraft] = useState<string>(receipt.customerSignatureUrl || '');
  const [authSigAction, setAuthSigAction] = useState<'KEEP' | 'SET' | 'CLEAR_RECEIPT' | 'CLEAR_ALL'>('KEEP');
  const [custSigAction, setCustSigAction] = useState<'KEEP' | 'SET' | 'CLEAR'>('KEEP');
  const [saveAsDefaultSig, setSaveAsDefaultSig] = useState<boolean>(true);
  const [sigProcessing, setSigProcessing] = useState<'AUTH' | 'CUST' | null>(null);

  const persistDefaultSignatureToBranding = (nextDefaultSig: string | null) => {
    try {
      const current = getActiveBranding();
      const updatedBranding: BrandingSettings = {
        ...current,
        defaultReceiptSignatureUrl: nextDefaultSig,
      };
      localStorage.setItem('bbl_branding_settings', JSON.stringify(updatedBranding));
      emitLocalStorageMutation('bbl_branding_settings');
      emitCloudSyncApplied(['bbl_branding_settings']);
      setLiveDefaultSig(nextDefaultSig || '');
    } catch {
      // ignore storage errors
    }
  };

  const handleUploadSignature = async (role: 'AUTH' | 'CUST', file?: File | null) => {
    if (!file) return;
    setSigProcessing(role);
    setEditNotice(null);
    try {
      const cleanPng = await removeSignatureBackground(file);
      if (role === 'AUTH') {
        setAuthSigDraft(cleanPng);
        setAuthSigAction('SET');
      } else {
        setCustSigDraft(cleanPng);
        setCustSigAction('SET');
      }
      setEditNotice({
        type: 'success',
        text: 'স্বাক্ষরের ব্যাকগ্রাউন্ড অটোমেটিক রিমুভ হয়েছে — সংরক্ষণ করতে "তথ্য সংরক্ষণ করুন" বাটনে ক্লিক করুন।',
      });
    } catch (err) {
      setEditNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'স্বাক্ষর প্রসেস করা যায়নি।',
      });
    } finally {
      setSigProcessing(null);
    }
  };

  const parseMemberItemized = (r: OfficialReceipt) => {
    let installmentAmt = 0;
    let savingsAmt = 0;
    let dpsAmt = 0;
    let admissionAmt = 0;
    let insuranceAmt = 0;
    const isInstReceipt =
      r.type === 'LOAN_INSTALLMENT' &&
      !r.detailsNote?.includes('বিতরণ') &&
      !r.detailsNote?.includes('Disbursed');
    const hasItemized = Boolean((r.itemizedLines && r.itemizedLines.length > 0) || isInstReceipt);
    if (r.itemizedLines && r.itemizedLines.length > 0) {
      for (const line of r.itemizedLines) {
        if (line.label.includes('কিস্তি')) installmentAmt += line.amount;
        else if (line.label.includes('সঞ্চয়') || line.label.includes('সঞ্চয়')) savingsAmt += line.amount;
        else if (line.label.includes('ডিপিএস')) dpsAmt += line.amount;
        else if (line.label.includes('ভর্তি')) admissionAmt += line.amount;
        else if (line.label.includes('বীমা') || line.label.includes('ইনস্যুরেন্স')) insuranceAmt += line.amount;
      }
    } else if (isInstReceipt) {
      installmentAmt =
        typeof r.currentInstallmentPaid === 'number' ? r.currentInstallmentPaid : r.amount || 0;
      savingsAmt =
        typeof r.currentSavingsDeposit === 'number' ? r.currentSavingsDeposit : 0;
    }
    return { hasItemized, installmentAmt, savingsAmt, dpsAmt, admissionAmt, insuranceAmt };
  };

  const [finForm, setFinForm] = useState(() => {
    const parsed = parseMemberItemized(receipt);
    return {
      receiptNumber: receipt.receiptNumber || '',
      paymentDate: receipt.paymentDate || '',
      paymentMethod: (receipt.paymentMethod || 'CASH') as PaymentMethod,
      transactionReference: isSyntheticReference ? '' : rawRefCandidate,
      detailsNote: matchedPartnerInv?.purpose || receipt.detailsNote || '',
      partnerAmount: matchedPartnerInv?.amount ?? receipt.amount ?? 0,
      hasItemized: parsed.hasItemized,
      installmentAmt: parsed.installmentAmt,
      savingsAmt: parsed.savingsAmt,
      dpsAmt: parsed.dpsAmt,
      admissionAmt: parsed.admissionAmt,
      insuranceAmt: parsed.insuranceAmt,
      singleAmount: receipt.amount ?? 0,
      correctionReason: '',
    };
  });

  const handleOpenEdit = () => {
    setEditForm({
      receiptNumber: receipt.receiptNumber || '',
      paymentDate: receipt.paymentDate || '',
      paymentTime: receipt.paymentTime || '',
      memberName: receipt.memberName || '',
      memberMobile: receipt.memberMobile || (resolvedMobile !== '—' ? resolvedMobile : ''),
      paymentMethod: (receipt.paymentMethod || 'CASH') as PaymentMethod,
      transactionReference: isSyntheticReference ? '' : rawRefCandidate,
      detailsNote: sanitizeAuthorityLabel(receipt.detailsNote, ''),
      receivedBy: receipt.receivedBy ? sanitizeAuthorityLabel(receipt.receivedBy) : '',
    });
    setAuthSigDraft(receipt.authoritySignatureUrl || '');
    setCustSigDraft(receipt.customerSignatureUrl || '');
    setAuthSigAction('KEEP');
    setCustSigAction('KEEP');
    setSaveAsDefaultSig(true);
    const parsed = parseMemberItemized(receipt);
    setFinForm({
      receiptNumber: receipt.receiptNumber || '',
      paymentDate: receipt.paymentDate || '',
      paymentMethod: (receipt.paymentMethod || 'CASH') as PaymentMethod,
      transactionReference: isSyntheticReference ? '' : rawRefCandidate,
      detailsNote: matchedPartnerInv?.purpose || receipt.detailsNote || '',
      partnerAmount: matchedPartnerInv?.amount ?? receipt.amount ?? 0,
      hasItemized: parsed.hasItemized,
      installmentAmt: parsed.installmentAmt,
      savingsAmt: parsed.savingsAmt,
      dpsAmt: parsed.dpsAmt,
      admissionAmt: parsed.admissionAmt,
      insuranceAmt: parsed.insuranceAmt,
      singleAmount: receipt.amount ?? 0,
      correctionReason: '',
    });
    setConfirmReverseOpen(false);
    setReverseReason('');
    setIsEditing(true);
    setEditNotice(null);
  };

  const handleSaveMetadata = (e: React.FormEvent) => {
    e.preventDefault();
    const updates: Partial<OfficialReceipt> = {
      receiptNumber: editForm.receiptNumber,
      paymentDate: editForm.paymentDate,
      paymentTime: editForm.paymentTime,
      memberName: editForm.memberName,
      memberMobile: editForm.memberMobile,
      paymentMethod: editForm.paymentMethod,
      transactionReference: editForm.transactionReference,
      referenceNumber: editForm.transactionReference,
      detailsNote: editForm.detailsNote,
      receivedBy: editForm.receivedBy,
    };

    if (authSigAction === 'SET') {
      updates.authoritySignatureUrl = authSigDraft;
    } else if (authSigAction === 'CLEAR_RECEIPT' || authSigAction === 'CLEAR_ALL') {
      updates.authoritySignatureUrl = '';
    }

    if (custSigAction === 'SET') {
      updates.customerSignatureUrl = custSigDraft;
    } else if (custSigAction === 'CLEAR') {
      updates.customerSignatureUrl = '';
    }

    const res = isPartnerReceipt
      ? partnerFinancialService.updateReceiptMetadata(
          receipt.receiptNumber,
          updates,
          'সমিতি কর্তৃপক্ষ',
          receipt
        )
      : memberService.updateReceiptMetadata(
          receipt.receiptNumber,
          updates,
          'সমিতি কর্তৃপক্ষ',
          receipt
        );

    if (res.success && res.receipt) {
      if (authSigAction === 'SET' && saveAsDefaultSig && authSigDraft) {
        persistDefaultSignatureToBranding(authSigDraft);
      } else if (authSigAction === 'CLEAR_ALL') {
        persistDefaultSignatureToBranding(null);
      }
      setLiveReceipt(res.receipt);
      setIsEditing(false);
      setEditNotice({ type: 'success', text: res.message });
      onReceiptUpdated?.(res.receipt);
      setTimeout(() => setEditNotice(null), 5000);
    } else {
      setEditNotice({ type: 'error', text: res.message });
    }
  };

  const finPreviewTotal = isPartnerReceipt
    ? Math.max(0, Number(finForm.partnerAmount) || 0)
    : finForm.hasItemized
    ? (Number(finForm.installmentAmt) || 0) +
      (Number(finForm.savingsAmt) || 0) +
      (Number(finForm.dpsAmt) || 0) +
      (Number(finForm.admissionAmt) || 0) +
      (Number(finForm.insuranceAmt) || 0)
    : Math.max(0, Number(finForm.singleAmount) || 0);

  const handleSaveFinancialCorrection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!finForm.correctionReason.trim()) {
      setEditNotice({ type: 'error', text: 'সংশোধনের কারণ উল্লেখ করা বাধ্যতামূলক।' });
      return;
    }

    const res = isPartnerReceipt
      ? partnerFinancialService.correctPartnerDepositRecord({
          investmentIdOrReceiptNo: matchedPartnerInv?.id || receipt.receiptNumber,
          newAmount: Number(finForm.partnerAmount) || 0,
          newDate: finForm.paymentDate,
          newPaymentMethod: finForm.paymentMethod,
          newTransactionReference: finForm.transactionReference,
          newPurpose: finForm.detailsNote,
          newReceiptNumber: finForm.receiptNumber,
          correctionReason: finForm.correctionReason.trim(),
          actor: 'সমিতি কর্তৃপক্ষ',
          fallbackReceipt: receipt,
        })
      : memberService.correctMemberDepositReceipt({
          receiptNumber: receipt.receiptNumber,
          ...(finForm.hasItemized
            ? {
                newInstallmentAmount: Number(finForm.installmentAmt) || 0,
                newSavingsAmount: Number(finForm.savingsAmt) || 0,
                newDpsAmount: Number(finForm.dpsAmt) || 0,
                newAdmissionAmount: Number(finForm.admissionAmt) || 0,
                newInsuranceAmount: Number(finForm.insuranceAmt) || 0,
              }
            : {
                newSingleAmount: Number(finForm.singleAmount) || 0,
              }),
          newDate: finForm.paymentDate,
          newPaymentMethod: finForm.paymentMethod,
          newTransactionReference: finForm.transactionReference,
          newDetailsNote: finForm.detailsNote,
          newReceiptNumber: finForm.receiptNumber,
          correctionReason: finForm.correctionReason.trim(),
          actor: 'সমিতি কর্তৃপক্ষ',
          fallbackReceipt: receipt,
        });

    if (res.success && res.receipt) {
      setLiveReceipt(res.receipt);
      setIsEditing(false);
      setEditNotice({ type: 'success', text: res.message });
      onReceiptUpdated?.(res.receipt);
    } else {
      setEditNotice({ type: 'error', text: res.message });
    }
  };

  const handleConfirmReverse = () => {
    const cleanReason = reverseReason.trim() || 'অ্যাডমিন কর্তৃক স্থায়ীভাবে ডিলিট';

    const res = isPartnerReceipt
      ? partnerFinancialService.reversePartnerDepositRecord(
          matchedPartnerInv?.id || receipt.receiptNumber,
          cleanReason,
          'সমিতি কর্তৃপক্ষ',
          receipt
        )
      : memberService.reverseMemberDepositReceipt(
          receipt.receiptNumber,
          cleanReason,
          'সমিতি কর্তৃপক্ষ',
          receipt
        );

    if (res.success) {
      setIsEditing(false);
      setConfirmReverseOpen(false);
      if (res.deleted || !res.receipt) {
        onReceiptUpdated?.(null);
        onClose();
        return;
      }
      setLiveReceipt(res.receipt);
      setEditNotice({ type: 'success', text: res.message });
      onReceiptUpdated?.(res.receipt);
    } else {
      setEditNotice({ type: 'error', text: res.message });
    }
  };

  const amountInWordsBn = formatAmountInBengaliWords(receipt.amount);
  const methodBn = formatPaymentMethodBn(receipt.paymentMethod);

  const memberCategoryLabel =
    receipt.type === 'LOAN_INSTALLMENT'
      ? isDisbursementVoucher
        ? 'ঋণ বিতরণ'
        : 'কিস্তি আদায়'
      : receipt.type === 'SAVINGS_DEPOSIT'
      ? 'সঞ্চয় জমা'
      : receipt.type === 'ADMISSION_FEE'
      ? 'ভর্তি ফি জমা'
      : 'ইনস্যুরেন্স ফান্ড জমা';

  const rawDisplayedDetailsNote = hideProfitBreakdown
    ? isDisbursementVoucher
      ? `ঋণ বিতরণ ভাউচার (তারিখ: ${effectiveReceiptDate})`
      : receipt.type === 'LOAN_INSTALLMENT'
      ? `কিস্তি জমা (${methodBn})`
      : receipt.detailsNote
    : receipt.detailsNote;
  const displayedDetailsNote = rawDisplayedDetailsNote
    ? sanitizeAuthorityLabel(rawDisplayedDetailsNote, rawDisplayedDetailsNote)
    : rawDisplayedDetailsNote;
  const displayedReceivedBy = receipt.receivedBy
    ? sanitizeAuthorityLabel(receipt.receivedBy)
    : undefined;

  useEffect(() => {
    const cleanup = () => {
      document.body.removeAttribute('data-print-mode');
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const handlePrintReceipt = () => {
    document.body.setAttribute('data-print-mode', 'portal');
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const effectiveAuthoritySig = isEditing
    ? authSigAction === 'CLEAR_RECEIPT' || authSigAction === 'CLEAR_ALL'
      ? ''
      : authSigDraft || liveDefaultSig
    : receipt.authoritySignatureUrl === ''
    ? ''
    : receipt.authoritySignatureUrl || liveDefaultSig;

  const effectiveCustomerSig = isEditing
    ? custSigAction === 'CLEAR'
      ? ''
      : custSigDraft
    : receipt.customerSignatureUrl || '';

  const modalContent = (
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-2 sm:p-4 bg-slate-950/65 backdrop-blur-xs animate-fadeIn font-bengali print:static print:bg-white print:p-0">
      <div className="w-full max-w-2xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[94dvh] print:max-h-none print:shadow-none print:border-none print:rounded-none">
        {/* Top Control Bar */}
        <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50 shrink-0 print:hidden">
          <div className="flex items-center gap-1.5 sm:gap-2 text-slate-800 font-bold text-xs sm:text-sm min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">
              {isPartnerReceipt
                ? isBn
                  ? 'পার্টনার / বিনিয়োগকারী মানি রিসিট'
                  : 'Partner Money Receipt'
                : isDisbursementVoucher
                ? isBn
                  ? 'ঋণ বিতরণ ভাউচার (Loan Disbursement Voucher)'
                  : 'Loan Disbursement Voucher'
                : isBn
                ? 'গ্রাহক / সদস্য মানি রিসিট'
                : 'Customer Money Receipt'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {!canEditMetadata && onReportMistake && !isReversed && (
              <button
                type="button"
                onClick={() => onReportMistake(receipt)}
                className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] sm:text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs transition-colors"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                <span>ভুল আছে? অভিযোগ জানান</span>
              </button>
            )}
            {canEditMetadata && (
              <>
                <button
                  type="button"
                  onClick={() => (isEditing ? setIsEditing(false) : handleOpenEdit())}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs transition-colors ${
                    isEditing
                      ? 'bg-slate-200 text-slate-800 hover:bg-slate-300'
                      : 'bg-blue-700 hover:bg-blue-800 text-white'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{isEditing ? 'এডিট বন্ধ' : 'সংশোধন'}</span>
                </button>
                {canDeleteReceipt && (
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenEdit();
                      setEditTab('FINANCIAL');
                      setConfirmReverseOpen(true);
                    }}
                    className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] sm:text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ডিলিট</span>
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={handlePrintReceipt}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-[11px] sm:text-xs font-bold text-white flex items-center gap-1 cursor-pointer shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isBn ? 'প্রিন্ট / PDF' : 'Print / PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-200/70 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Voided / Reversed Status Alert */}
        {isReversed && (
          <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-900 text-xs font-extrabold flex items-center gap-2 print:hidden">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>[বাতিল / রিভার্সকৃত ভাউচার] — এই জমাটি সমিতি কর্তৃপক্ষ কর্তৃক বাতিল করে ব্যালেন্স থেকে সমন্বয় করা হয়েছে।</span>
          </div>
        )}

        {/* Save Feedback Banner */}
        {editNotice && (
          <div
            className={`px-4 py-2 border-b text-xs font-bold flex items-center justify-between print:hidden ${
              editNotice.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <span>{editNotice.text}</span>
            <button type="button" onClick={() => setEditNotice(null)} className="cursor-pointer font-black px-1">
              ×
            </button>
          </div>
        )}

        {/* Admin Edit & Financial Correction Drawer */}
        {canEditMetadata && isEditing && (
          <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3 text-xs shrink-0 overflow-y-auto max-h-[52vh] print:hidden">
            {/* Segmented Mode Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-1.5 rounded-xl border border-slate-200">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditTab('METADATA')}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
                    editTab === 'METADATA'
                      ? 'bg-blue-700 text-white shadow-2xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  সাধারণ তথ্য এডিট
                </button>
                <button
                  type="button"
                  onClick={() => setEditTab('FINANCIAL')}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
                    editTab === 'FINANCIAL'
                      ? 'bg-amber-700 text-white shadow-2xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  টাকা ও তারিখ সংশোধন / ডিলিট
                </button>
              </div>
              <span className="font-mono text-[11px] text-slate-500 px-2 tabular-nums">
                বর্তমান: ৳{receipt.amount.toLocaleString('en-US')} · {receipt.paymentDate}
              </span>
            </div>

            {editTab === 'METADATA' ? (
              <form onSubmit={handleSaveMetadata} className="space-y-3">
                <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-xl flex items-start gap-2 text-blue-900">
                  <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <span className="font-bold block">কেবল রসিদের নাম, মোবাইল, সময় বা নোট সংশোধন (টাকার পরিমাণ অপরিবর্তিত)</span>
                    <span className="text-[11px] text-blue-800 block font-mono tabular-nums">
                      সাবেক জমা: ৳{previousDeposit.toLocaleString()} • বর্তমান জমা: ৳{receipt.amount.toLocaleString()} • মোট জমা: ৳{totalDepositAfter.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">রসিদ নম্বর (Receipt No)</label>
                    <input
                      type="text"
                      required
                      value={editForm.receiptNumber}
                      onChange={(e) => setEditForm({ ...editForm, receiptNumber: e.target.value })}
                      placeholder="যেমন: 1, 2, 3..."
                      className="w-full px-2.5 py-1.5 bg-white border border-blue-300 rounded-lg font-mono font-bold text-xs text-blue-950"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">জমার তারিখ</label>
                    <input
                      type="date"
                      value={editForm.paymentDate}
                      onChange={(e) => setEditForm({ ...editForm, paymentDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">গ্রহণের সময়</label>
                    <input
                      type="text"
                      value={editForm.paymentTime}
                      onChange={(e) => setEditForm({ ...editForm, paymentTime: e.target.value })}
                      placeholder="যেমন: 04:30 PM"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">নাম</label>
                    <input
                      type="text"
                      value={editForm.memberName}
                      onChange={(e) => setEditForm({ ...editForm, memberName: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">মোবাইল নম্বর</label>
                    <input
                      type="text"
                      value={editForm.memberMobile}
                      onChange={(e) => setEditForm({ ...editForm, memberMobile: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">লেনদেনের মাধ্যম</label>
                    <select
                      value={editForm.paymentMethod}
                      onChange={(e) => setEditForm({ ...editForm, paymentMethod: e.target.value as PaymentMethod })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold"
                    >
                      <option value="CASH">ক্যাশ (নগদ)</option>
                      <option value="BKASH">বিকাশ (bKash)</option>
                      <option value="NAGAD">নগদ (Nagad)</option>
                      <option value="ROCKET">রকেট (Rocket)</option>
                      <option value="BANK">ব্যাংক</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">রেফারেন্স নম্বর (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={editForm.transactionReference}
                      onChange={(e) => setEditForm({ ...editForm, transactionReference: e.target.value })}
                      placeholder="ফাঁকা রাখলে রসিদে দেখাবে না"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">জমার বিবরণ / নোট</label>
                    <input
                      type="text"
                      value={editForm.detailsNote}
                      onChange={(e) => setEditForm({ ...editForm, detailsNote: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">গ্রহণকারী / ক্যাশিয়ার</label>
                    <input
                      type="text"
                      value={editForm.receivedBy}
                      onChange={(e) => setEditForm({ ...editForm, receivedBy: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* Digital Signature Upload with Automatic Background Removal */}
                <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-extrabold text-slate-900">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                      <span>স্বাক্ষর আপলোড (অটো ব্যাকগ্রাউন্ড রিমুভ)</span>
                    </div>
                    <span className="text-[11px] text-emerald-700 font-bold">
                      সাদা/কাগজের ব্যাকগ্রাউন্ড নিজে থেকেই মুছে স্বচ্ছ স্বাক্ষর বসবে
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Authority / Cashier Signature */}
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="font-bold text-slate-800">
                        {isPartnerReceipt ? 'ক্যাশিয়ারের স্বাক্ষর' : 'সমিতি কর্তৃপক্ষের স্বাক্ষর'}
                      </div>
                      <div className="h-14 bg-white border border-dashed border-slate-300 rounded-lg flex items-center justify-center p-1 overflow-hidden">
                        {effectiveAuthoritySig ? (
                          <img
                            src={effectiveAuthoritySig}
                            alt="সমিতি কর্তৃপক্ষের স্বাক্ষর"
                            className="max-h-12 w-auto object-contain"
                          />
                        ) : (
                          <span className="text-[11px] text-slate-400">স্বাক্ষর দেওয়া নেই</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label className="px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer">
                          <Upload className="w-3 h-3" />
                          <span>{sigProcessing === 'AUTH' ? 'প্রসেস হচ্ছে...' : 'সাইন আপলোড'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={sigProcessing !== null}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              void handleUploadSignature('AUTH', file);
                            }}
                          />
                        </label>
                        {effectiveAuthoritySig && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setAuthSigDraft('');
                                setAuthSigAction('CLEAR_RECEIPT');
                              }}
                              className="px-2 py-1 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>এই রসিদ থেকে মুছুন</span>
                            </button>
                            {liveDefaultSig && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAuthSigDraft('');
                                  setAuthSigAction('CLEAR_ALL');
                                }}
                                className="px-2 py-1 rounded-md bg-rose-100 hover:bg-rose-200 text-rose-900 font-bold text-[11px] cursor-pointer"
                              >
                                ডিফল্টসহ মুছুন
                              </button>
                            )}
                          </>
                        )}
                      </div>
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-700 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={saveAsDefaultSig}
                          onChange={(e) => setSaveAsDefaultSig(e.target.checked)}
                          className="rounded border-slate-300"
                        />
                        <span>সকল রসিদে ডিফল্ট কর্তৃপক্ষ স্বাক্ষর হিসেবে সংরক্ষণ করুন</span>
                      </label>
                    </div>

                    {/* Customer / Partner Signature */}
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="font-bold text-slate-800">
                        {isPartnerReceipt ? 'বিনিয়োগকারীর স্বাক্ষর (ঐচ্ছিক)' : 'গ্রাহকের স্বাক্ষর (ঐচ্ছিক)'}
                      </div>
                      <div className="h-14 bg-white border border-dashed border-slate-300 rounded-lg flex items-center justify-center p-1 overflow-hidden">
                        {effectiveCustomerSig ? (
                          <img
                            src={effectiveCustomerSig}
                            alt="গ্রাহকের স্বাক্ষর"
                            className="max-h-12 w-auto object-contain"
                          />
                        ) : (
                          <span className="text-[11px] text-slate-400">স্বাক্ষর দেওয়া নেই</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-900 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer">
                          <Upload className="w-3 h-3" />
                          <span>{sigProcessing === 'CUST' ? 'প্রসেস হচ্ছে...' : 'সাইন আপলোড'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={sigProcessing !== null}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              void handleUploadSignature('CUST', file);
                            }}
                          />
                        </label>
                        {effectiveCustomerSig && (
                          <button
                            type="button"
                            onClick={() => {
                              setCustSigDraft('');
                              setCustSigAction('CLEAR');
                            }}
                            className="px-2 py-1 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>মুছুন</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>তথ্য সংরক্ষণ করুন</span>
                  </button>
                </div>
              </form>
            ) : !canCorrectFinancial ? (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
                  {isReversed
                    ? 'এই রসিদটি পূর্বে বাতিল চিহ্নিত ছিল — চাইলে এটি সিস্টেম থেকে স্থায়ীভাবে ডিলিট করে মুছে ফেলতে পারেন।'
                    : isDisbursementVoucher
                    ? 'ঋণ বিতরণ ভাউচারের টাকার পরিমাণ এখান থেকে পরিবর্তন করা যাবে না; কেবল তারিখ/নোট সাধারণ তথ্য এডিট থেকে পরিবর্তন করুন।'
                    : 'এই রসিদের টাকার পরিমাণ সরাসরি এডিটযোগ্য নয়; তবে ভুল রসিদ হলে এখান থেকে স্থায়ীভাবে ডিলিট ও ব্যালেন্স সমন্বয় করতে পারবেন।'}
                </div>

                {canDeleteReceipt && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-2xl border border-rose-200">
                    <div className="text-[11px] text-slate-600 font-semibold">
                      ডিলিট করলে এই রসিদ, এর টাকা ও রসিদ নম্বর (#{receipt.receiptNumber}) সকল অ্যাকাউন্ট ও ডাটাবেজ থেকে স্থায়ীভাবে মুছে যাবে।
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmReverseOpen((v) => !v)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>স্থায়ীভাবে ডিলিট ও বাতিল করুন</span>
                    </button>
                  </div>
                )}

                {canDeleteReceipt && confirmReverseOpen && (
                  <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-300 space-y-2.5">
                    <div className="flex items-start gap-2 text-rose-950">
                      <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-extrabold block">নিশ্চিত করুন: রসিদ #{receipt.receiptNumber} সম্পূর্ণ ডিলিট করতে চান?</span>
                        <span className="text-[11px] text-rose-800">
                          ৳{receipt.amount.toLocaleString('en-US')} টাকার হিসাব স্বয়ংক্রিয়ভাবে রোলব্যাক হবে এবং এই রসিদ নম্বরসহ সকল রেকর্ড সম্পূর্ণ মুছে যাবে (ভবিষ্যতেও এই রসিদ নম্বর আর আসবে না)।
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={reverseReason}
                        onChange={(e) => setReverseReason(e.target.value)}
                        placeholder="ডিলিট/বাতিলের কারণ (ঐচ্ছিক)"
                        className="flex-1 px-2.5 py-1.5 bg-white border border-rose-300 rounded-lg text-xs"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmReverseOpen(false)}
                          className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer"
                        >
                          না, ফিরে যান
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmReverse}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-extrabold cursor-pointer"
                        >
                          হ্যাঁ, সম্পূর্ণ ডিলিট করুন
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <form onSubmit={handleSaveFinancialCorrection} className="space-y-3 bg-white p-3.5 rounded-2xl border border-amber-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div>
                      <h4 className="font-extrabold text-slate-900">ভুল অ্যামাউন্ট, তারিখ বা রসিদ সম্পূর্ণ সংশোধন</h4>
                      <p className="text-[11px] text-slate-500">
                        টাকা কমালে/বাড়ালে সদস্য বা পার্টনারের সকল মূলধন, সঞ্চয়, ঋণ ও শেয়ার % স্বয়ংক্রিয়ভাবে সমন্বয় হবে।
                      </p>
                    </div>
                    <div className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 font-mono text-[11px] font-extrabold text-amber-950 tabular-nums">
                      পূর্বের: ৳{receipt.amount.toLocaleString('en-US')} → নতুন: ৳{finPreviewTotal.toLocaleString('en-US')}
                    </div>
                  </div>

                  {isPartnerReceipt ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">সঠিক ডিপোজিট পরিমাণ (৳) *</label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={finForm.partnerAmount}
                          onChange={(e) => setFinForm({ ...finForm, partnerAmount: Number(e.target.value) })}
                          className="w-full px-2.5 py-1.5 bg-white border border-amber-400 rounded-lg font-mono font-extrabold text-slate-900 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">উদ্দেশ্য / বিবরণ</label>
                        <input
                          type="text"
                          value={finForm.detailsNote}
                          onChange={(e) => setFinForm({ ...finForm, detailsNote: e.target.value })}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                      </div>
                    </div>
                  ) : finForm.hasItemized ? (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">কিস্তি (৳)</label>
                        <input
                          type="number"
                          min={0}
                          value={finForm.installmentAmt}
                          onChange={(e) => setFinForm({ ...finForm, installmentAmt: Number(e.target.value) })}
                          className="w-full px-2 py-1.5 bg-white border border-amber-300 rounded-lg font-mono font-bold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">সঞ্চয় (৳)</label>
                        <input
                          type="number"
                          min={0}
                          value={finForm.savingsAmt}
                          onChange={(e) => setFinForm({ ...finForm, savingsAmt: Number(e.target.value) })}
                          className="w-full px-2 py-1.5 bg-white border border-amber-300 rounded-lg font-mono font-bold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">ডিপিএস (৳)</label>
                        <input
                          type="number"
                          min={0}
                          value={finForm.dpsAmt}
                          onChange={(e) => setFinForm({ ...finForm, dpsAmt: Number(e.target.value) })}
                          className="w-full px-2 py-1.5 bg-white border border-amber-300 rounded-lg font-mono font-bold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">ভর্তি ফি (৳)</label>
                        <input
                          type="number"
                          min={0}
                          value={finForm.admissionAmt}
                          onChange={(e) => setFinForm({ ...finForm, admissionAmt: Number(e.target.value) })}
                          className="w-full px-2 py-1.5 bg-white border border-amber-300 rounded-lg font-mono font-bold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">বীমা ফান্ড (৳)</label>
                        <input
                          type="number"
                          min={0}
                          value={finForm.insuranceAmt}
                          onChange={(e) => setFinForm({ ...finForm, insuranceAmt: Number(e.target.value) })}
                          className="w-full px-2 py-1.5 bg-white border border-amber-300 rounded-lg font-mono font-bold tabular-nums"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">সঠিক জমার পরিমাণ (৳) *</label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={finForm.singleAmount}
                          onChange={(e) => setFinForm({ ...finForm, singleAmount: Number(e.target.value) })}
                          className="w-full px-2.5 py-1.5 bg-white border border-amber-400 rounded-lg font-mono font-extrabold text-slate-900 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">জমার বিবরণ / নোট</label>
                        <input
                          type="text"
                          value={finForm.detailsNote}
                          onChange={(e) => setFinForm({ ...finForm, detailsNote: e.target.value })}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">সঠিক তারিখ *</label>
                      <input
                        type="date"
                        required
                        value={finForm.paymentDate}
                        onChange={(e) => setFinForm({ ...finForm, paymentDate: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">পেমেন্ট মাধ্যম</label>
                      <select
                        value={finForm.paymentMethod}
                        onChange={(e) => setFinForm({ ...finForm, paymentMethod: e.target.value as PaymentMethod })}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold"
                      >
                        <option value="CASH">ক্যাশ (নগদ)</option>
                        <option value="BKASH">বিকাশ (bKash)</option>
                        <option value="NAGAD">নগদ (Nagad)</option>
                        <option value="ROCKET">রকেট (Rocket)</option>
                        <option value="BANK">ব্যাংক</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">রসিদ নম্বর</label>
                      <input
                        type="text"
                        required
                        value={finForm.receiptNumber}
                        onChange={(e) => setFinForm({ ...finForm, receiptNumber: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">রেফারেন্স</label>
                      <input
                        type="text"
                        value={finForm.transactionReference}
                        onChange={(e) => setFinForm({ ...finForm, transactionReference: e.target.value })}
                        placeholder="TRX..."
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-xs"
                      />
                    </div>
                  </div>

                  {!isPartnerReceipt && finForm.hasItemized && (
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">জমার বিবরণ / নোট</label>
                      <input
                        type="text"
                        value={finForm.detailsNote}
                        onChange={(e) => setFinForm({ ...finForm, detailsNote: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-rose-800 mb-1">সংশোধনের কারণ (বাধ্যতামূলক — অডিট লগে থাকবে) *</label>
                    <input
                      type="text"
                      required
                      value={finForm.correctionReason}
                      onChange={(e) => setFinForm({ ...finForm, correctionReason: e.target.value })}
                      placeholder="উদাঃ ভুলবশত ৫০০০ এর জায়গায় ৫০০০০ এন্ট্রি হয়েছিল / তারিখ ভুল ছিল"
                      className="w-full px-2.5 py-1.5 bg-amber-50/50 border border-amber-300 rounded-lg text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setConfirmReverseOpen((v) => !v)}
                      className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-800 font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>স্থায়ীভাবে ডিলিট ও বাতিল করুন</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditing(false)}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                      >
                        বন্ধ
                      </button>
                      <button
                        type="submit"
                        disabled={finPreviewTotal <= 0}
                        className="px-4 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>সংশোধন ও হিসাব সমন্বয় করুন</span>
                      </button>
                    </div>
                  </div>
                </form>

                {/* Inline 2-step Confirmation for Permanent Deletion */}
                {confirmReverseOpen && (
                  <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-300 space-y-2.5">
                    <div className="flex items-start gap-2 text-rose-950">
                      <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-extrabold block">নিশ্চিত করুন: রসিদ #{receipt.receiptNumber} সম্পূর্ণ ডিলিট করতে চান?</span>
                        <span className="text-[11px] text-rose-800">
                          ৳{receipt.amount.toLocaleString('en-US')} পুরোপুরি অ্যাকাউন্ট থেকে ফেরত নেওয়া হবে, লেজার ব্যালেন্স পূর্বাবস্থায় ফিরে যাবে এবং রসিদ নম্বরসহ সকল তথ্য সিস্টেম থেকে স্থায়ীভাবে মুছে যাবে।
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={reverseReason}
                        onChange={(e) => setReverseReason(e.target.value)}
                        placeholder="ডিলিট/বাতিলের কারণ (ঐচ্ছিক)"
                        className="flex-1 px-2.5 py-1.5 bg-white border border-rose-300 rounded-lg text-xs"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmReverseOpen(false)}
                          className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer"
                        >
                          না, ফিরে যান
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmReverse}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-extrabold cursor-pointer"
                        >
                          হ্যাঁ, সম্পূর্ণ ডিলিট করুন
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Printable Official Receipt Area */}
        <div className="p-2.5 sm:p-5 overflow-y-auto bg-slate-100/70 print:bg-white print:p-0">
          {isPartnerReceipt ? (
            /* ============================================================ */
            /* PARTNER / INVESTOR RECEIPT (Green Theme - Reference Image 1) */
            /* ============================================================ */
            <div
              id="official-money-receipt"
              className="bg-white border-2 border-[#234d18] p-[3px] shadow-sm print:shadow-none"
            >
              <div className="border border-[#234d18] px-4 py-5 sm:px-9 sm:py-7 relative overflow-hidden">
                {/* Watermark Logo */}
                <img
                  src={logoSrc}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute left-1/2 top-[56%] -translate-x-1/2 -translate-y-1/2 w-72 h-72 sm:w-[400px] sm:h-[400px] object-contain opacity-[0.065] blur-[2px] z-0"
                />

                {/* Top Header */}
                <div className="relative z-10 text-center space-y-1">
                  <div className="w-14 h-14 sm:w-16 sm:h-16 mx-auto rounded-full overflow-hidden bg-white">
                    <img src={logoSrc} alt={somitiNameEn} className="w-full h-full object-contain" />
                  </div>
                  <h2 className="text-lg sm:text-2xl font-extrabold text-slate-900 tracking-tight pt-1">
                    {somitiNameEn} ({somitiNameBn})
                  </h2>
                  <p className="text-xs sm:text-sm font-semibold text-slate-800">{somitiAddress}</p>
                  <div className="border-t-2 border-slate-900 mt-2.5 pt-0.5" />
                </div>

                {/* Dark Green Money Receipt Banner */}
                <div className="relative z-10 mt-3.5 mb-5 bg-[#274e13] text-[#d9ead3] py-1.5 px-3 text-center font-extrabold text-sm sm:text-base tracking-wide">
                  {isReversed ? 'বাতিল / রিভার্সকৃত রশিদ (VOIDED RECEIPT)' : 'টাকা আদায়ের রশিদ (Money Receipt)'}
                </div>

                {/* Meta Row: Receipt No + Date */}
                <div className="relative z-10 flex flex-wrap items-start justify-between gap-2 text-xs sm:text-sm font-bold text-slate-900 mb-5">
                  <div className="space-y-0.5">
                    <div>
                      রসিদ নম্বর: <span className="font-mono font-extrabold">{receipt.receiptNumber}</span>
                    </div>
                    {refDisplay && (
                      <div className="text-xs text-slate-700 font-semibold">
                        রেফারেন্স: <span className="font-mono">{refDisplay}</span>
                      </div>
                    )}
                  </div>
                  <div className="text-right space-y-0.5">
                    <div>
                      তারিখ: <span className="font-mono font-extrabold">{effectiveReceiptDate}</span>
                    </div>
                    {receipt.paymentTime && (
                      <div className="text-xs text-slate-700 font-semibold">
                        সময়: <span className="font-mono">{receipt.paymentTime}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Investor Info Section */}
                <div className="relative z-10 space-y-2 mb-5">
                  <h3 className="text-sm sm:text-base font-extrabold text-[#134f5c]">
                    বিনিয়োগকারীর তথ্য:-
                  </h3>
                  <div className="space-y-1.5 text-xs sm:text-sm text-slate-900">
                    <div className="grid grid-cols-[120px_1fr] sm:grid-cols-[140px_1fr] gap-1">
                      <span className="font-semibold">নাম</span>
                      <span className="font-bold">
                        : {receipt.memberName} ({receipt.memberId})
                      </span>
                    </div>
                    <div className="grid grid-cols-[120px_1fr] sm:grid-cols-[140px_1fr] gap-1">
                      <span className="font-semibold">মোবাইল নম্বর</span>
                      <span className="font-mono font-bold">: {resolvedMobile}</span>
                    </div>
                    <div className="grid grid-cols-[120px_1fr] sm:grid-cols-[140px_1fr] gap-1">
                      <span className="font-semibold">লেনদেনের মাধ্যম</span>
                      <span className="font-bold">: {methodBn}</span>
                    </div>
                    {displayedDetailsNote && (
                      <div className="grid grid-cols-[120px_1fr] sm:grid-cols-[140px_1fr] gap-1">
                        <span className="font-semibold">জমার বিবরণ</span>
                        <span className="text-slate-800">: {displayedDetailsNote}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* 4-Column Previous / Current / Total Deposit Table */}
                <div className="relative z-10 overflow-x-auto">
                  <table className="w-full border-collapse border border-slate-900 text-xs sm:text-sm text-slate-900">
                    <thead>
                      <tr className="bg-slate-50/80 font-bold">
                        <th className="border border-slate-900 py-2 px-2 text-center w-14">ক্র.নং</th>
                        <th className="border border-slate-900 py-2 px-3 text-center">লেনদেনের বিবরণ</th>
                        <th className="border border-slate-900 py-2 px-3 text-center">পরিমাণ (টাকা)</th>
                        <th className="border border-slate-900 py-2 px-3 text-center">মোট জমা</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="border border-slate-900 py-2 px-2 text-center font-bold">
                          {toBengaliDigits(1)}
                        </td>
                        <td className="border border-slate-900 py-2 px-3 text-center font-medium">
                          সাবেক জমা
                        </td>
                        <td className="border border-slate-900 py-2 px-3 text-center font-mono font-bold">
                          {previousDeposit.toLocaleString('en-US')}
                        </td>
                        <td
                          rowSpan={2}
                          className="border border-slate-900 py-2 px-3 text-center align-middle font-mono font-black text-base sm:text-lg text-slate-950"
                        >
                          {totalDepositAfter.toLocaleString('en-US')}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-slate-900 py-2 px-2 text-center font-bold">
                          {toBengaliDigits(2)}
                        </td>
                        <td className="border border-slate-900 py-2 px-3 text-center font-medium">
                          বর্তমান জমা
                        </td>
                        <td className="border border-slate-900 py-2 px-3 text-center font-mono font-bold text-emerald-800">
                          {receipt.amount.toLocaleString('en-US')}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Amount In Words */}
                <div className="relative z-10 mt-4 text-xs sm:text-sm font-bold text-slate-900">
                  বর্তমান জমা (কথায়) : <span className="font-extrabold">({amountInWordsBn})</span>
                </div>

                {/* Signature Area */}
                {effectiveCustomerSig ? (
                  <div className="relative z-10 mt-10 sm:mt-12 grid grid-cols-2 gap-8 sm:gap-16 text-center text-xs sm:text-sm font-bold text-slate-900 items-end">
                    <div className="flex flex-col items-center">
                      <div className="h-12 sm:h-14 flex items-end justify-center w-full mb-1">
                        <img
                          src={effectiveCustomerSig}
                          alt="বিনিয়োগকারীর স্বাক্ষর"
                          className="max-h-12 sm:max-h-14 w-auto object-contain select-none pointer-events-none"
                        />
                      </div>
                      <div className="w-full border-t-2 border-dashed border-slate-900 pt-1.5">
                        বিনিয়োগকারীর স্বাক্ষর
                      </div>
                    </div>
                    <div className="flex flex-col items-center">
                      <div className="h-12 sm:h-14 flex items-end justify-center w-full mb-1">
                        {effectiveAuthoritySig && (
                          <img
                            src={effectiveAuthoritySig}
                            alt="ক্যাশিয়ারের স্বাক্ষর"
                            className="max-h-12 sm:max-h-14 w-auto object-contain select-none pointer-events-none"
                          />
                        )}
                      </div>
                      <div className="w-full border-t-2 border-dashed border-slate-900 pt-1.5">
                        ক্যাশিয়ারের স্বাক্ষর
                      </div>
                      {displayedReceivedBy && (
                        <span className="text-[11px] text-slate-500 font-normal block mt-0.5">{displayedReceivedBy}</span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="relative z-10 mt-10 sm:mt-12 flex justify-end">
                    <div className="text-center w-44 sm:w-52 flex flex-col items-center">
                      <div className="h-12 sm:h-14 flex items-end justify-center w-full mb-1">
                        {effectiveAuthoritySig && (
                          <img
                            src={effectiveAuthoritySig}
                            alt="ক্যাশিয়ারের স্বাক্ষর"
                            className="max-h-12 sm:max-h-14 w-auto object-contain select-none pointer-events-none"
                          />
                        )}
                      </div>
                      <div className="w-full border-t-2 border-dashed border-slate-900 pt-1.5 text-xs sm:text-sm font-bold text-slate-900">
                        ক্যাশিয়ারের স্বাক্ষর
                      </div>
                      {displayedReceivedBy && (
                        <span className="text-[11px] text-slate-500 block mt-0.5">{displayedReceivedBy}</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : isDisbursementVoucher ? (
            /* ============================================================ */
            /* LOAN DISBURSEMENT VOUCHER (Distinct Emerald & Bronze Design) */
            /* ============================================================ */
            (() => {
              const memberRec = memberService.getMemberById(receipt.memberId);
              const totalInstallmentsCount =
                associatedLoan?.installmentCount || associatedLoan?.totalInstallments || 0;
              const installmentAmtVal =
                associatedLoan?.regularInstallmentAmount ||
                associatedLoan?.monthlyInstallmentAmount ||
                0;
              const principalAmt = associatedLoan?.approvedAmount || receipt.amount || 0;
              const profitTotalAmt = Math.max(
                0,
                (associatedLoan?.totalPayableAmount || principalAmt) - principalAmt
              );
              const freqBn =
                associatedLoan?.repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক কিস্তি' : 'মাসিক কিস্তি';

              return (
                <div
                  id="official-money-receipt"
                  className="bg-[#fdfcf7] border-[3px] border-[#0f3d2e] p-1 shadow-sm print:shadow-none"
                >
                  <div className="border-[1.5px] border-[#8b5e1a] px-4 py-5 sm:px-8 sm:py-7 relative overflow-hidden">
                    {/* Softly Blurred Watermark Logo */}
                    <img
                      src={logoSrc}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute left-1/2 top-[56%] -translate-x-1/2 -translate-y-1/2 w-72 h-72 sm:w-[400px] sm:h-[400px] object-contain opacity-[0.065] blur-[2px] z-0"
                    />

                    {/* Archival Voucher Header */}
                    <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b-2 border-[#0f3d2e]">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border border-[#8b5e1a]/60 overflow-hidden bg-white shrink-0 p-0.5">
                          <img src={logoSrc} alt={somitiNameEn} className="w-full h-full object-contain" />
                        </div>
                        <div>
                          <h2 className="text-base sm:text-xl font-extrabold text-[#0f3d2e] tracking-tight">
                            {somitiNameEn} ({somitiNameBn})
                          </h2>
                          <p className="text-[11px] sm:text-xs font-semibold text-[#5c4a26]">
                            {somitiAddress}
                          </p>
                        </div>
                      </div>
                      <div className="sm:text-right">
                        <span className="inline-block px-2.5 py-0.5 border border-[#8b5e1a] bg-[#0f3d2e] text-[#f5e7c1] text-[11px] font-extrabold tracking-wide uppercase">
                          LOAN DISBURSEMENT VOUCHER
                        </span>
                        <div className="text-xs font-extrabold text-[#0f3d2e] mt-1 font-bengali">
                          ঋণ বিতরণ অনুমোদন ভাউচার
                        </div>
                      </div>
                    </div>

                    {/* Voucher Identity & Date Strip */}
                    <div className="relative z-10 mt-3.5 mb-4 grid grid-cols-1 sm:grid-cols-3 gap-2 bg-[#f3efe2] border border-[#8b5e1a]/50 px-3 py-2 text-xs font-bold text-slate-900">
                      <div>
                        <span className="text-[#5c4a26]">ভাউচার নং: </span>
                        <span className="font-mono font-black text-[#0f3d2e]">{receipt.receiptNumber}</span>
                      </div>
                      <div className="sm:text-center">
                        <span className="text-[#5c4a26]">ঋণ নম্বর: </span>
                        <span className="font-mono font-black text-slate-900">
                          {associatedLoan?.id || receipt.loanId || '—'}
                        </span>
                      </div>
                      <div className="sm:text-right">
                        <span className="text-[#5c4a26]">বিতরণের তারিখ: </span>
                        <span className="font-mono font-black text-[#0f3d2e]">{effectiveReceiptDate}</span>
                      </div>
                    </div>

                    {/* Two-Column Borrower & Loan Terms Card */}
                    <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 text-xs">
                      <div className="border border-[#0f3d2e]/30 bg-white/85 p-3 space-y-1.5">
                        <div className="font-extrabold text-[#0f3d2e] border-b border-[#0f3d2e]/20 pb-1">
                          ঋণগ্রহীতার পরিচিতি
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600 font-semibold">সদস্যের নাম:</span>
                          <span className="font-bold text-slate-900 text-right">{receipt.memberName}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600 font-semibold">সদস্য আইডি:</span>
                          <span className="font-mono font-bold text-slate-900">{receipt.memberId}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600 font-semibold">মোবাইল নম্বর:</span>
                          <span className="font-mono font-bold text-slate-900">{resolvedMobile}</span>
                        </div>
                        {memberRec?.fatherOrHusbandName && (
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600 font-semibold">পিতা/স্বামী:</span>
                            <span className="font-semibold text-slate-800 text-right">
                              {memberRec.fatherOrHusbandName}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="border border-[#8b5e1a]/40 bg-white/85 p-3 space-y-1.5">
                        <div className="font-extrabold text-[#8b5e1a] border-b border-[#8b5e1a]/25 pb-1">
                          অনুমোদিত ঋণের শর্তাবলি
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600 font-semibold">পরিশোধের ধরন:</span>
                          <span className="font-bold text-slate-900">{freqBn}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600 font-semibold">মোট কিস্তি সংখ্যা:</span>
                          <span className="font-bold text-slate-900">
                            {totalInstallmentsCount > 0 ? `${toBengaliDigits(totalInstallmentsCount)} টি` : '—'}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600 font-semibold">প্রতি কিস্তির পরিমাণ:</span>
                          <span className="font-mono font-bold text-slate-900">
                            ৳{installmentAmtVal > 0 ? installmentAmtVal.toLocaleString('en-US') : '—'}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600 font-semibold">প্রদানের মাধ্যম:</span>
                          <span className="font-bold text-slate-900">{methodBn}</span>
                        </div>
                      </div>
                    </div>

                    {/* Structured Disbursement Ledger Table */}
                    <div className="relative z-10 overflow-x-auto">
                      <table className="w-full border-collapse border border-[#0f3d2e] text-xs sm:text-sm text-slate-900 bg-white/90">
                        <thead>
                          <tr className="bg-[#0f3d2e] text-[#f5e7c1] font-bold">
                            <th className="border border-[#0f3d2e] py-2 px-2 text-center w-14">ক্র.নং</th>
                            <th className="border border-[#0f3d2e] py-2 px-3 text-left">ভাউচার খাতের বিবরণ</th>
                            <th className="border border-[#0f3d2e] py-2 px-3 text-right">বিতরণকৃত / প্রদেয় টাকা</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="border border-[#0f3d2e]/40 py-2.5 px-2 text-center font-bold">
                              {toBengaliDigits(1)}
                            </td>
                            <td className="border border-[#0f3d2e]/40 py-2.5 px-3 font-semibold">
                              নগদ / অ্যাকাউন্টের মাধ্যমে প্রদত্ত মূল ঋণ (বিতরণকৃত আসল)
                            </td>
                            <td className="border border-[#0f3d2e]/40 py-2.5 px-3 text-right font-mono font-black text-[#0f3d2e]">
                              ৳{principalAmt.toLocaleString('en-US')}
                            </td>
                          </tr>
                          {!hideProfitBreakdown && associatedLoan && (
                            <tr>
                              <td className="border border-[#0f3d2e]/40 py-2 px-2 text-center font-bold">
                                {toBengaliDigits(2)}
                              </td>
                              <td className="border border-[#0f3d2e]/40 py-2 px-3 text-slate-700">
                                নির্ধারিত সার্ভিস চার্জ / মুনাফা ({associatedLoan.profitRatePercent || 0}%)
                              </td>
                              <td className="border border-[#0f3d2e]/40 py-2 px-3 text-right font-mono font-bold text-slate-800">
                                ৳{profitTotalAmt.toLocaleString('en-US')}
                              </td>
                            </tr>
                          )}
                          <tr className="bg-[#f3efe2] font-extrabold">
                            <td
                              colSpan={2}
                              className="border border-[#0f3d2e]/50 py-2 px-3 text-right text-[#0f3d2e]"
                            >
                              {hideProfitBreakdown
                                ? 'সর্বমোট গৃহীত মূল ঋণ:'
                                : 'মোট কিস্তিসহ পরিশোধযোগ্য (আসল + মুনাফা):'}
                            </td>
                            <td className="border border-[#0f3d2e]/50 py-2 px-3 text-right font-mono font-black text-base text-[#0f3d2e]">
                              ৳
                              {(hideProfitBreakdown
                                ? principalAmt
                                : associatedLoan?.totalPayableAmount || principalAmt
                              ).toLocaleString('en-US')}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Amount In Words & Borrower Undertaking */}
                    <div className="relative z-10 mt-3.5 space-y-2 text-xs text-slate-900">
                      <div className="font-bold">
                        বিতরণকৃত মূল ঋণ (কথায়):{' '}
                        <span className="font-extrabold text-[#0f3d2e]">({amountInWordsBn})</span>
                      </div>
                      <div className="p-2.5 border border-dashed border-[#8b5e1a]/70 bg-white/80 text-[11px] leading-relaxed text-slate-700">
                        <span className="font-extrabold text-[#0f3d2e]">অঙ্গীকারনামা: </span>
                        আমি উপরে বর্ণিত সম্পূর্ণ ঋণের টাকা সঠিক হিসাব অনুযায়ী বুঝিয়া পাইলাম এবং সমিতির নিয়ম মোতাবেক নির্ধারিত তারিখে নিয়মিত কিস্তি পরিশোধ করিতে বাধ্য থাকিব।
                      </div>
                    </div>

                    {/* Dual Signatures */}
                    <div className="relative z-10 mt-10 sm:mt-12 grid grid-cols-2 gap-8 sm:gap-16 text-center text-xs sm:text-sm font-bold text-slate-900 items-end">
                      <div className="flex flex-col items-center">
                        <div className="h-12 sm:h-14 flex items-end justify-center w-full mb-1">
                          {effectiveCustomerSig && (
                            <img
                              src={effectiveCustomerSig}
                              alt="ঋণগ্রহীতার স্বাক্ষর"
                              className="max-h-12 sm:max-h-14 w-auto object-contain select-none pointer-events-none"
                            />
                          )}
                        </div>
                        <div className="w-full border-t-2 border-dotted border-[#0f3d2e] pt-1.5 text-[#0f3d2e]">
                          ঋণগ্রহীতার স্বাক্ষর
                        </div>
                      </div>
                      <div className="flex flex-col items-center">
                        <div className="h-12 sm:h-14 flex items-end justify-center w-full mb-1">
                          {effectiveAuthoritySig && (
                            <img
                              src={effectiveAuthoritySig}
                              alt="অনুমোদনকারী ও ক্যাশিয়ারের স্বাক্ষর"
                              className="max-h-12 sm:max-h-14 w-auto object-contain select-none pointer-events-none"
                            />
                          )}
                        </div>
                        <div className="w-full border-t-2 border-dotted border-[#0f3d2e] pt-1.5 text-[#0f3d2e]">
                          অনুমোদনকারী / ক্যাশিয়ারের স্বাক্ষর
                        </div>
                        {displayedReceivedBy && (
                          <span className="text-[11px] text-slate-500 font-normal block mt-0.5">
                            {displayedReceivedBy}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            /* ============================================================ */
            /* MEMBER / CUSTOMER RECEIPT (Blue Navy Theme - Reference 2)    */
            /* ============================================================ */
            <div
              id="official-money-receipt"
              className="bg-white border border-slate-900 px-4 py-5 sm:px-9 sm:py-7 relative overflow-hidden shadow-sm print:shadow-none"
            >
              {/* Watermark Logo */}
              <img
                src={logoSrc}
                alt=""
                aria-hidden="true"
                className="pointer-events-none select-none absolute left-1/2 top-[56%] -translate-x-1/2 -translate-y-1/2 w-72 h-72 sm:w-[400px] sm:h-[400px] object-contain opacity-[0.065] blur-[2px] z-0"
              />

              {/* Header */}
              <div className="relative z-10 text-center space-y-1">
                <div className="w-14 h-14 sm:w-16 sm:h-16 mx-auto rounded-full overflow-hidden bg-white">
                  <img src={logoSrc} alt={somitiNameEn} className="w-full h-full object-contain" />
                </div>
                <h2 className="text-lg sm:text-2xl font-extrabold text-[#1f4e78] tracking-tight pt-1">
                  {somitiNameEn} ({somitiNameBn})
                </h2>
                <p className="text-xs sm:text-sm font-bold text-[#1f4e78]">{somitiAddress}</p>
                <div className="border-t-2 border-slate-900 mt-2.5 pt-0.5" />
              </div>

              {/* Navy Money Receipt Banner */}
              <div className="relative z-10 mt-3.5 mb-5 bg-[#16365c] text-white py-1.5 px-3 text-center font-extrabold text-sm sm:text-base tracking-wide">
                {isReversed ? 'বাতিল / রিভার্সকৃত রশিদ (VOIDED RECEIPT)' : 'টাকা আদায়ের রশিদ (Money Receipt)'}
              </div>

              {/* Meta Row: Receipt No + Serial Installment No + Ref No | Date */}
              <div className="relative z-10 flex flex-wrap items-start justify-between gap-2 text-xs sm:text-sm font-bold text-slate-900 mb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>
                      রসিদ নম্বর: <span className="font-mono font-extrabold">{receipt.receiptNumber}</span>
                    </span>
                    {serialInstallmentNo && (
                      <span className="px-2 py-0.5 bg-[#e8f0fe] border border-[#16365c]/40 text-[#16365c] text-xs font-extrabold">
                        {toBengaliDigits(serialInstallmentNo)} নং কিস্তি
                      </span>
                    )}
                  </div>
                  {refDisplay && (
                    <div>
                      রেফারেন্স নম্বর: <span className="font-mono font-extrabold">{refDisplay}</span>
                    </div>
                  )}
                </div>
                <div className="text-right space-y-0.5">
                  <div>
                    তারিখ: <span className="font-mono font-extrabold">{effectiveReceiptDate}</span>
                  </div>
                  {receipt.paymentTime && (
                    <div className="text-xs text-slate-700 font-semibold">
                      সময়: <span className="font-mono">{receipt.paymentTime}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Customer Details Section */}
              <div className="relative z-10 space-y-2 mb-5 text-xs sm:text-sm text-slate-900">
                <h3 className="text-sm sm:text-base font-extrabold text-[#1f4e78]">গ্রাহকের তথ্য</h3>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div>
                    <span className="font-bold">গ্রাহক আইডি: </span>
                    <span className="font-mono font-bold">{receipt.memberId}</span>
                  </div>
                  <div>
                    <span className="font-bold">মোবাইল নম্বর: </span>
                    <span className="font-mono font-bold">{resolvedMobile}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold">গ্রাহকের নাম: </span>
                    <span className="font-semibold">{receipt.memberName}</span>
                  </div>
                  <div>
                    <span className="font-bold">মাধ্যম: </span>
                    <span className="font-semibold">{methodBn}</span>
                  </div>
                </div>

                <div className="pt-1">
                  <span className="font-extrabold text-slate-900">জমার বিবরণ</span>
                  {displayedDetailsNote && (
                    <span className="text-xs text-slate-600 ml-2">({displayedDetailsNote})</span>
                  )}
                </div>
              </div>

              {/* Clean 4-Column Member Collection Table */}
              <div className="relative z-10 overflow-x-auto">
                <table className="w-full border-collapse border border-slate-900 text-xs sm:text-sm text-slate-900">
                  <thead>
                    <tr className="bg-slate-50/80 font-bold">
                      <th className="border border-slate-900 py-2 px-2 text-center w-14">ক্র.নং</th>
                      <th className="border border-slate-900 py-2 px-3 text-center">খাতের বিবরণ</th>
                      <th className="border border-slate-900 py-2 px-3 text-center">পরিমাণ (টাকা)</th>
                      <th className="border border-slate-900 py-2 px-3 text-center">মোট জমা</th>
                    </tr>
                  </thead>
                  <tbody>
                    {memberTableRows.map((row, index) => (
                      <tr key={`${row.label}-${index}`}>
                        <td className="border border-slate-900 py-2.5 px-2 text-center font-bold">
                          {toBengaliDigits(index + 1)}
                        </td>
                        <td className="border border-slate-900 py-2.5 px-3 text-center font-medium">
                          {row.label}
                        </td>
                        <td className="border border-slate-900 py-2.5 px-3 text-center font-mono font-bold text-slate-900">
                          {row.amount.toLocaleString('en-US')}
                        </td>
                        <td className="border border-slate-900 py-2.5 px-3 text-center font-mono font-black text-slate-950">
                          {row.totalAfter.toLocaleString('en-US')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Current Deposit in Words */}
              <div className="relative z-10 mt-4 text-xs sm:text-sm font-bold text-slate-900">
                বর্তমান জমা (কথায়) : <span className="font-extrabold">({amountInWordsBn})</span>
              </div>

              {/* Dual Signatures */}
              <div className="relative z-10 mt-10 sm:mt-12 grid grid-cols-2 gap-8 sm:gap-16 text-center text-xs sm:text-sm font-bold text-slate-900 items-end">
                <div className="flex flex-col items-center">
                  <div className="h-12 sm:h-14 flex items-end justify-center w-full mb-1">
                    {effectiveCustomerSig && (
                      <img
                        src={effectiveCustomerSig}
                        alt="গ্রাহকের স্বাক্ষর"
                        className="max-h-12 sm:max-h-14 w-auto object-contain select-none pointer-events-none"
                      />
                    )}
                  </div>
                  <div className="w-full border-t-2 border-dotted border-slate-900 pt-1.5">
                    গ্রাহকের স্বাক্ষর
                  </div>
                </div>
                <div className="flex flex-col items-center">
                  <div className="h-12 sm:h-14 flex items-end justify-center w-full mb-1">
                    {effectiveAuthoritySig && (
                      <img
                        src={effectiveAuthoritySig}
                        alt="সমিতি কর্তৃপক্ষের স্বাক্ষর"
                        className="max-h-12 sm:max-h-14 w-auto object-contain select-none pointer-events-none"
                      />
                    )}
                  </div>
                  <div className="w-full border-t-2 border-dotted border-slate-900 pt-1.5">
                    সমিতি কর্তৃপক্ষের স্বাক্ষর
                  </div>
                  {displayedReceivedBy && (
                    <span className="text-[11px] text-slate-500 font-normal block mt-0.5">
                      {displayedReceivedBy}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
