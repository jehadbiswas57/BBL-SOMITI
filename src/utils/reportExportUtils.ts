import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas-pro';
import {
  FinancialReportSnapshot,
  ReportOrientation,
  formatIsoDateShort,
  toBnDigitsStr,
} from '../services/financialReportService';
import { Language } from '../types/dashboard';

/**
 * Exports a comprehensive multi-worksheet .xlsx workbook with real approved numbers.
 */
export function exportReportToExcel(report: FinancialReportSnapshot, lang: Language): void {
  const wb = XLSX.utils.book_new();
  const isBn = lang === 'bn';

  // Sheet 1: Executive Summary
  const summaryRows: (string | number)[][] = [
    [report.somiti.englishName, report.somiti.banglaName],
    [isBn ? report.period.titleBn : report.period.titleEn, isBn ? report.period.rangeLabelBn : report.period.rangeLabelEn],
    ['Report ID', report.reportId],
    ['Generated At', new Date(report.generatedAtIso).toLocaleString()],
    [],
    [isBn ? 'আর্থিক সারসংক্ষেপ (বর্তমান স্থিতি)' : 'Financial Position (Closing)', isBn ? 'পরিমাণ (BDT)' : 'Amount (BDT)'],
    [isBn ? 'মোট তহবিল (Total Fund)' : 'Total Fund', report.closingPosition.totalFund],
    [isBn ? 'বর্তমান নগদ ও ব্যাংক অর্থ (Present Cash)' : 'Present Cash & Bank', report.closingPosition.presentCashTotal],
    [isBn ? 'হাতে নগদ ভল্ট (Vault Cash)' : 'Vault Cash', report.closingPosition.vaultCash],
    [isBn ? 'ব্যাংক ও মোবাইল মানি' : 'Bank & MFS Balance', report.closingPosition.bankBalance],
    [isBn ? 'সদস্য সঞ্চয় স্থিতি (দায় — আয় নয়)' : 'Member Savings Liability (Not Income)', report.closingPosition.memberSavingsLiability],
    [isBn ? 'ইনস্যুরেন্স তহবিল (পৃথক রিজার্ভ)' : 'Insurance Reserve Fund', report.closingPosition.insuranceFundBalance],
    [isBn ? 'পার্টনার নিট মূলধন (ইকুইটি)' : 'Net Partner Capital (Equity)', report.closingPosition.netPartnerCapital],
    [isBn ? 'মোট বকেয়া ঋণ আসল' : 'Total Outstanding Loan Principal', report.closingPosition.totalOutstandingLoanPrincipal],
    [isBn ? 'ব্যবসায়িক বিনিয়োগ মূলধন' : 'Business Capital Allocated', report.closingPosition.businessCapitalAllocated],
    [isBn ? 'ব্যবসায়িক নিট মুনাফা (সর্বমোট)' : 'Cumulative Business Net Profit', report.closingPosition.businessNetProfitAllTime],
    [],
    [isBn ? 'সদস্য ও পার্টনার সংখ্যা' : 'Members & Partners Count', 'Count'],
    [isBn ? 'মোট সদস্য সংখ্যা' : 'Total Members', report.closingPosition.totalMembersCount],
    [isBn ? 'সক্রিয় সদস্য' : 'Active Members', report.closingPosition.activeMembersCount],
    [isBn ? 'সময়সীমায় নতুন সদস্য' : 'New Members in Period', report.periodSummary.newMembersCountPeriod],
    [isBn ? 'মোট পার্টনার সংখ্যা' : 'Total Partners', report.closingPosition.totalPartnersCount],
    [isBn ? 'সক্রিয় পার্টনার' : 'Active Partners', report.closingPosition.activePartnersCount],
    [],
    [isBn ? 'নির্বাচিত সময়সীমার কার্যক্রম' : 'Selected Period Summary', 'Amount (BDT)'],
    [isBn ? 'ঋণ থেকে অর্জিত মুনাফা (সুদ)' : 'Loan Profit Income', report.periodSummary.loanProfitIncome],
    [isBn ? 'ভর্তি ফি আয়' : 'Admission Fee Income', report.periodSummary.admissionFeeIncome],
    [isBn ? 'ব্যবসায়িক নিট মুনাফা' : 'Business Net Profit', report.periodSummary.businessNetProfit],
    [isBn ? 'অন্যান্য অনুমোদিত আয়' : 'Other Approved Income', report.periodSummary.otherApprovedIncome],
    [isBn ? 'মোট প্রকৃত আয়' : 'Total Real Operating Income', report.periodSummary.totalOperatingIncome],
    [isBn ? 'সমিতির পরিচালন ব্যয়' : 'Operating Expenses', report.periodSummary.somitiOperatingExpense],
    [isBn ? 'নিট পরিচালন উদ্বৃত্ত' : 'Net Operating Surplus', report.periodSummary.netOperatingSurplus],
    [isBn ? 'সময়সীমায় ঋণ বিতরণ' : 'Loan Disbursed (Period)', report.periodSummary.loanDisbursedPeriod],
    [isBn ? 'সময়সীমায় ঋণ আসল আদায় (মুনাফা নয়)' : 'Loan Principal Recovered (Period)', report.periodSummary.loanPrincipalRecoveredPeriod],
    [isBn ? 'সময়সীমায় সঞ্চয় জমা (দায়)' : 'Savings Deposited (Period)', report.periodSummary.savingsDepositedPeriod],
    [isBn ? 'সময়সীমায় সঞ্চয় উত্তোলন' : 'Savings Withdrawn (Period)', report.periodSummary.savingsWithdrawnPeriod],
    [isBn ? 'সময়সীমায় ইনস্যুরেন্স সংগ্রহ' : 'Insurance Collected (Period)', report.periodSummary.insuranceCollectedPeriod],
    [isBn ? 'সময়সীমায় পার্টনার মূলধন জমা' : 'Partner Capital Deposited (Period)', report.periodSummary.partnerDepositsPeriod],
    [isBn ? 'সময়সীমায় পার্টনার মূলধন উত্তোলন' : 'Partner Capital Withdrawn (Period)', report.periodSummary.partnerWithdrawalsPeriod],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 44 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  // Sheet 2: Income & Expense Breakdown
  const ieRows: (string | number)[][] = [
    ['Section', 'Item (BN)', 'Item (EN)', 'Count', 'Amount (BDT)', 'Accounting Note'],
    ...report.incomeLines.map((l) => [
      'INCOME',
      l.labelBn,
      l.labelEn,
      l.count,
      l.amount,
      l.noteBn || '',
    ]),
    ['INCOME_TOTAL', 'মোট প্রকৃত আয়', 'Total Real Operating Income', '', report.periodSummary.totalOperatingIncome, ''],
    [],
    ...(report.expenseLines.length > 0
      ? report.expenseLines.map((l) => ['EXPENSE', l.labelBn, l.labelEn, l.count, l.amount, l.noteBn || ''])
      : [['EXPENSE', 'কোনো অনুমোদিত ব্যয় নেই', 'No approved expenses in period', 0, 0, '']]),
    ['EXPENSE_TOTAL', 'মোট পরিচালন ব্যয়', 'Total Operating Expense', '', report.periodSummary.somitiOperatingExpense, ''],
    ['NET_SURPLUS', 'নিট পরিচালন মুনাফা / উদ্বৃত্ত', 'Net Operating Surplus', '', report.periodSummary.netOperatingSurplus, ''],
  ];
  const wsIe = XLSX.utils.aoa_to_sheet(ieRows);
  wsIe['!cols'] = [{ wch: 15 }, { wch: 38 }, { wch: 34 }, { wch: 10 }, { wch: 16 }, { wch: 34 }];
  XLSX.utils.book_append_sheet(wb, wsIe, 'Income_Expense');

  // Sheet 3: Monthly Comparison
  const monthRows: (string | number)[][] = [
    [
      'Month Key',
      'Month (BN)',
      'Loan Profit',
      'Admission Fee',
      'Business Net',
      'Other Income',
      'Total Income',
      'Total Expense',
      'Net Operating Result',
      'Loan Disbursed',
      'Principal Recovered',
      'Savings Net Change',
      'Partner Capital Change',
    ],
    ...report.monthlyComparison.map((m) => [
      m.monthKey,
      m.labelBn,
      m.loanProfitIncome,
      m.admissionIncome,
      m.businessNetIncome,
      m.otherIncome,
      m.totalIncome,
      m.totalExpense,
      m.netOperatingResult,
      m.loanDisbursed,
      m.loanPrincipalRecovered,
      m.savingsNetChange,
      m.partnerNetCapitalChange,
    ]),
  ];
  const wsMonth = XLSX.utils.aoa_to_sheet(monthRows);
  wsMonth['!cols'] = Array(13).fill({ wch: 18 });
  XLSX.utils.book_append_sheet(wb, wsMonth, 'Monthly_Comparison');

  // Sheet 4: Loan Portfolio
  const loanRows: (string | number)[][] = [
    [
      'Loan ID',
      'Member ID',
      'Member Name',
      'Disbursement Date',
      'Approved Principal',
      'Total Profit',
      'Period Principal Paid',
      'Period Profit Paid',
      'Total Principal Paid',
      'Total Profit Paid',
      'Outstanding Principal',
      'Status',
    ],
    ...report.loanPortfolioRows.map((l) => [
      l.id,
      l.memberId,
      l.memberName,
      l.disbursementDate,
      l.approvedAmount,
      l.totalProfitAmount,
      l.periodPrincipalPaid,
      l.periodProfitPaid,
      l.totalPrincipalPaid,
      l.totalProfitPaid,
      l.outstandingPrincipal,
      l.loanStatus,
    ]),
  ];
  const wsLoans = XLSX.utils.aoa_to_sheet(loanRows);
  wsLoans['!cols'] = Array(12).fill({ wch: 18 });
  XLSX.utils.book_append_sheet(wb, wsLoans, 'Loan_Portfolio');

  // Sheet 5: Approved Period Ledger
  const trxRows: (string | number)[][] = [
    ['Date', 'Ref / Receipt', 'Category (BN)', 'Party Name', 'Method', 'Accounting Nature', 'Amount (BDT)'],
    ...report.periodTransactions.map((t) => [
      t.date,
      t.receiptOrRef,
      t.categoryLabelBn,
      t.partyName,
      t.method,
      t.accountingNature,
      t.amount,
    ]),
  ];
  const wsTrx = XLSX.utils.aoa_to_sheet(trxRows);
  wsTrx['!cols'] = [{ wch: 14 }, { wch: 18 }, { wch: 30 }, { wch: 26 }, { wch: 12 }, { wch: 16 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsTrx, 'Approved_Ledger');

  const safeFile = `BBL-SOMITI-Financial-Report-${report.period.startDate}_to_${report.period.endDate}.xlsx`;
  XLSX.writeFile(wb, safeFile);
}

/**
 * Triggers native browser print with dynamic A4 orientation & zero blank page rules.
 */
export function triggerReportPrint(orientation: ReportOrientation): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const styleId = 'bbl-financial-report-print-style';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }

  styleEl.textContent = `
    @page {
      size: A4 ${orientation};
      margin: 10mm 11mm;
    }
    @media print {
      html, body {
        background: #ffffff !important;
        margin: 0 !important;
        padding: 0 !important;
        height: auto !important;
        overflow: visible !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body[data-print-mode="portal"] #root {
        display: none !important;
      }
      body[data-print-mode="portal"] #bbl-report-print-portal {
        display: block !important;
        position: static !important;
        width: 100% !important;
        max-width: none !important;
        height: auto !important;
        overflow: visible !important;
        background: #ffffff !important;
      }
      .pdf-avoid-break, tr {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
      thead {
        display: table-header-group !important;
      }
      tfoot {
        display: table-footer-group !important;
      }
      table {
        page-break-inside: auto !important;
      }
    }
  `;

  document.body.setAttribute('data-print-mode', 'portal');
  window.setTimeout(() => {
    window.print();
  }, 80);
}

/**
 * Packs logical [data-pdf-block] elements & long [data-pdf-table] rows into exact A4 page containers
 * so Bengali text uses native browser HarfBuzz font shaping and zero table rows or charts ever clip mid-page.
 */
export async function exportReportSheetToPdf(params: {
  sourceElement: HTMLElement;
  report: FinancialReportSnapshot;
  orientation: ReportOrientation;
  lang: Language;
}): Promise<void> {
  const { sourceElement, report, orientation, lang } = params;

  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {}
  }

  // Exact A4 dimensions at 96 DPI (with comfortable inner padding)
  const pageWidthPx = orientation === 'portrait' ? 794 : 1123;
  const pageHeightPx = orientation === 'portrait' ? 1123 : 794;
  const padX = 36;
  const padTop = 34;
  const padBottom = 42; // reserves room for page footer
  const contentWidthPx = pageWidthPx - padX * 2;
  const maxContentHeightPx = pageHeightPx - padTop - padBottom;

  // Create offscreen staging host at exact A4 printable width for accurate DOM measurement
  const stagingRoot = document.createElement('div');
  stagingRoot.setAttribute('aria-hidden', 'true');
  stagingRoot.style.cssText = `
    position: fixed;
    left: -14000px;
    top: 0;
    width: ${pageWidthPx}px;
    background: #ffffff;
    color: #0f172a;
    font-family: 'Hind Siliguri', 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif;
    z-index: -1;
    pointer-events: none;
  `;
  document.body.appendChild(stagingRoot);

  try {
    // 1. Clone the sheet at exact printable content width to measure atomic blocks cleanly
    const measureHost = document.createElement('div');
    measureHost.style.cssText = `width: ${contentWidthPx}px; background: #ffffff;`;
    const clonedSource = sourceElement.cloneNode(true) as HTMLElement;
    clonedSource.style.width = `${contentWidthPx}px`;
    clonedSource.style.maxWidth = `${contentWidthPx}px`;
    clonedSource.style.padding = '0';
    clonedSource.style.margin = '0';
    clonedSource.style.border = 'none';
    clonedSource.style.boxShadow = 'none';
    // Force print-layout desktop grids inside PDF even when triggered from a 360px phone!
    clonedSource.setAttribute('data-pdf-render', 'true');
    measureHost.appendChild(clonedSource);
    stagingRoot.appendChild(measureHost);

    // Wait a tick for images & SVG layout to settle
    await new Promise((r) => setTimeout(r, 90));
    const imgs = Array.from(measureHost.querySelectorAll('img'));
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete) return resolve();
            const timer = setTimeout(resolve, 1800);
            img.onload = () => {
              clearTimeout(timer);
              resolve();
            };
            img.onerror = () => {
              clearTimeout(timer);
              resolve();
            };
          })
      )
    );

    const blocks = Array.from(clonedSource.querySelectorAll<HTMLElement>('[data-pdf-block]'));

    // Build real A4 Page DIVs by measuring heights
    const pagesContainer = document.createElement('div');
    stagingRoot.appendChild(pagesContainer);

    const pages: HTMLDivElement[] = [];

    const createPage = (): { pageEl: HTMLDivElement; bodyEl: HTMLDivElement } => {
      const pageEl = document.createElement('div');
      pageEl.style.cssText = `
        width: ${pageWidthPx}px;
        height: ${pageHeightPx}px;
        background: #ffffff;
        padding: ${padTop}px ${padX}px ${padBottom}px ${padX}px;
        box-sizing: border-box;
        position: relative;
        overflow: hidden;
        font-family: 'Hind Siliguri', 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif;
      `;
      const bodyEl = document.createElement('div');
      bodyEl.style.cssText = `
        width: ${contentWidthPx}px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      `;
      pageEl.appendChild(bodyEl);
      pagesContainer.appendChild(pageEl);
      pages.push(pageEl);
      return { pageEl, bodyEl };
    };

    let current = createPage();

    const getUsedHeight = (bodyEl: HTMLDivElement) => bodyEl.getBoundingClientRect().height;

    const appendSplittableTableBlock = (blockClone: HTMLElement) => {
      const table = blockClone.querySelector('table');
      const tbody = table?.querySelector('tbody');
      if (!table || !tbody) {
        // Fallback: place on new page if it overflows
        const node = blockClone.cloneNode(true) as HTMLElement;
        current.bodyEl.appendChild(node);
        if (getUsedHeight(current.bodyEl) > maxContentHeightPx && current.bodyEl.children.length > 1) {
          current.bodyEl.removeChild(node);
          current = createPage();
          current.bodyEl.appendChild(node);
        }
        return;
      }

      const allRows = Array.from(tbody.querySelectorAll('tr'));
      if (allRows.length === 0) {
        current.bodyEl.appendChild(blockClone);
        return;
      }

      // Extract header banner above the table (e.g. section heading) if present
      const sectionHeader = blockClone.querySelector('[data-pdf-table-title]');

      const makeTableShell = (includeTitle: boolean): { shell: HTMLElement; targetTbody: HTMLElement } => {
        const shell = blockClone.cloneNode(true) as HTMLElement;
        if (!includeTitle) {
          const titleEl = shell.querySelector('[data-pdf-table-title]');
          if (titleEl) {
            const cont = document.createElement('div');
            cont.style.cssText =
              'padding: 6px 12px; font-size: 11px; font-weight: 700; color: #334155; background: #f8fafc; border-bottom: 1px solid #cbd5e1;';
            cont.textContent = `${titleEl.textContent || ''} (${lang === 'bn' ? 'চলমান অংশ' : 'Continued'})`;
            titleEl.replaceWith(cont);
          }
        }
        const tb = shell.querySelector('tbody')!;
        tb.innerHTML = '';
        return { shell, targetTbody: tb };
      };

      let { shell, targetTbody } = makeTableShell(Boolean(sectionHeader));
      current.bodyEl.appendChild(shell);

      // If even empty table header doesn't fit on current page, push it to next page
      if (getUsedHeight(current.bodyEl) > maxContentHeightPx && current.bodyEl.children.length > 1) {
        current.bodyEl.removeChild(shell);
        current = createPage();
        current.bodyEl.appendChild(shell);
      }

      for (let i = 0; i < allRows.length; i++) {
        const rowClone = allRows[i].cloneNode(true) as HTMLElement;
        targetTbody.appendChild(rowClone);

        if (getUsedHeight(current.bodyEl) > maxContentHeightPx) {
          // If this single row overflowed and current shell already has at least 1 row, move row to next page
          if (targetTbody.children.length > 1) {
            targetTbody.removeChild(rowClone);
            current = createPage();
            const nextParts = makeTableShell(false);
            shell = nextParts.shell;
            targetTbody = nextParts.targetTbody;
            current.bodyEl.appendChild(shell);
            targetTbody.appendChild(rowClone);
          } else if (current.bodyEl.children.length > 1) {
            // Whole table started too low on current page; move whole shell to fresh page
            current.bodyEl.removeChild(shell);
            current = createPage();
            current.bodyEl.appendChild(shell);
          }
        }
      }
    };

    for (const block of blocks) {
      const hasTable = Boolean(block.querySelector('[data-pdf-splittable-table]'));
      const blockClone = block.cloneNode(true) as HTMLElement;

      if (hasTable) {
        appendSplittableTableBlock(blockClone);
      } else {
        current.bodyEl.appendChild(blockClone);
        if (getUsedHeight(current.bodyEl) > maxContentHeightPx && current.bodyEl.children.length > 1) {
          current.bodyEl.removeChild(blockClone);
          current = createPage();
          current.bodyEl.appendChild(blockClone);
        }
      }
    }

    // Drop any trailing empty page just in case
    const nonEmptyPages = pages.filter((p) => (p.firstElementChild?.children.length || 0) > 0);
    const totalPages = nonEmptyPages.length;

    // Add crisp page footer to every page
    const genTimeLabel = `${formatIsoDateShort(report.generatedAtIso.slice(0, 10), lang)} · ${new Date(
      report.generatedAtIso
    ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

    nonEmptyPages.forEach((pageEl, idx) => {
      const footer = document.createElement('div');
      footer.style.cssText = `
        position: absolute;
        left: ${padX}px;
        right: ${padX}px;
        bottom: 14px;
        padding-top: 6px;
        border-top: 1px solid #cbd5e1;
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 10px;
        color: #475569;
        font-family: 'Hind Siliguri', 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif;
      `;
      const pageLabel =
        lang === 'bn'
          ? `পৃষ্ঠা ${toBnDigitsStr(idx + 1)} / ${toBnDigitsStr(totalPages)}`
          : `Page ${idx + 1} of ${totalPages}`;
      footer.innerHTML = `
        <span>${report.somiti.englishName} · ${report.somiti.banglaName} | ID: ${report.reportId}</span>
        <span>${lang === 'bn' ? 'প্রস্তুত:' : 'Generated:'} ${genTimeLabel} · <strong>${pageLabel}</strong></span>
      `;
      pageEl.appendChild(footer);
    });

    // Remove measurement clone before rendering canvases
    measureHost.remove();

    const pdf = new jsPDF({
      orientation,
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pdfW = orientation === 'portrait' ? 210 : 297;
    const pdfH = orientation === 'portrait' ? 297 : 210;

    for (let i = 0; i < nonEmptyPages.length; i++) {
      const pageEl = nonEmptyPages[i];
      const canvas = await html2canvas(pageEl, {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        width: pageWidthPx,
        height: pageHeightPx,
        windowWidth: pageWidthPx,
        windowHeight: pageHeightPx,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.94);
      if (i > 0) pdf.addPage('a4', orientation);
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH, undefined, 'FAST');
    }

    const fileName = `BBL-SOMITI-Financial-Report-${report.period.startDate}_to_${report.period.endDate}.pdf`;
    pdf.save(fileName);
  } finally {
    stagingRoot.remove();
  }
}
