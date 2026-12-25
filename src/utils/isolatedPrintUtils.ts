export interface IsolatedPrintOptions {
  orientation?: 'portrait' | 'landscape';
  documentTitle?: string;
}

const PORTAL_ID = 'bbl-isolated-print-portal';
const STYLE_ID = 'bbl-isolated-print-style';

function cleanupIsolatedPrint(originalTitle?: string) {
  if (typeof document === 'undefined') return;
  if (document.body.getAttribute('data-print-mode') === 'isolated') {
    document.body.removeAttribute('data-print-mode');
  }
  const existingPortal = document.getElementById(PORTAL_ID);
  if (existingPortal) {
    existingPortal.remove();
  }
  if (originalTitle !== undefined) {
    document.title = originalTitle;
  }
}

/**
 * Clones ONLY the target report element into a dedicated print-only portal on document.body,
 * strips all interactive UI options/controls/buttons, hides the rest of the app (#root and any
 * underlying modals), and triggers native browser printing cleanly.
 */
export function printIsolatedElement(
  sourceElement: HTMLElement | null | undefined,
  options?: IsolatedPrintOptions
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  if (!sourceElement) {
    window.print();
    return;
  }

  const orientation = options?.orientation || 'portrait';
  const originalTitle = document.title;

  // Clean up any stale print portal before starting
  cleanupIsolatedPrint();

  let styleEl = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    document.head.appendChild(styleEl);
  }

  styleEl.textContent = `
    @media screen {
      #${PORTAL_ID} {
        display: none !important;
      }
    }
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
      body[data-print-mode="isolated"] > *:not(#${PORTAL_ID}) {
        display: none !important;
      }
      body[data-print-mode="isolated"] #${PORTAL_ID} {
        display: block !important;
        position: static !important;
        width: 100% !important;
        max-width: none !important;
        height: auto !important;
        margin: 0 !important;
        padding: 0 !important;
        overflow: visible !important;
        background: #ffffff !important;
      }
      #${PORTAL_ID} .overflow-x-auto,
      #${PORTAL_ID} .overflow-y-auto {
        overflow: visible !important;
        max-height: none !important;
      }
      #${PORTAL_ID} tr,
      #${PORTAL_ID} .pdf-avoid-break {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
      #${PORTAL_ID} thead {
        display: table-header-group !important;
      }
      #${PORTAL_ID} tfoot {
        display: table-footer-group !important;
      }
      #${PORTAL_ID} table {
        page-break-inside: auto !important;
      }
    }
  `;

  const clone = sourceElement.cloneNode(true) as HTMLElement;

  // Strip all non-printable UI bars, controls, and options from the cloned report
  const allNodes = Array.from(clone.querySelectorAll('*'));
  for (const node of allNodes) {
    if (!clone.contains(node)) continue;
    const htmlEl = node as HTMLElement;
    const cls = htmlEl.classList;
    if (
      cls.contains('print:hidden') ||
      cls.contains('no-print') ||
      htmlEl.getAttribute('data-print-exclude') === 'true'
    ) {
      htmlEl.remove();
      continue;
    }

    // Reveal print-only headers inside the cloned report
    if (
      cls.contains('hidden') &&
      (cls.contains('print:block') || cls.contains('print:flex') || cls.contains('print:grid'))
    ) {
      cls.remove('hidden');
    }

    // Convert any remaining inline buttons (like clickable receipt IDs) into clean non-interactive text
    if (htmlEl.tagName === 'BUTTON') {
      const span = document.createElement('span');
      const cleanedClasses = Array.from(cls).filter(
        (c) => !c.startsWith('hover:') && c !== 'underline' && c !== 'cursor-pointer'
      );
      if (cleanedClasses.length > 0) {
        span.className = cleanedClasses.join(' ');
      }
      span.innerHTML = htmlEl.innerHTML;
      htmlEl.replaceWith(span);
    }
  }

  // Ensure root clone itself expands naturally without modal scroll caps or drop shadows
  clone.style.maxHeight = 'none';
  clone.style.height = 'auto';
  clone.style.overflow = 'visible';
  clone.style.boxShadow = 'none';
  clone.style.margin = '0';
  clone.style.padding = '0';

  const portal = document.createElement('div');
  portal.id = PORTAL_ID;
  portal.className = 'font-bengali bg-white text-slate-900';
  portal.appendChild(clone);
  document.body.appendChild(portal);

  if (options?.documentTitle) {
    document.title = options.documentTitle;
  }

  document.body.setAttribute('data-print-mode', 'isolated');

  const handleAfterPrint = () => {
    window.removeEventListener('afterprint', handleAfterPrint);
    cleanupIsolatedPrint(originalTitle);
  };
  window.addEventListener('afterprint', handleAfterPrint);

  window.setTimeout(() => {
    window.print();
  }, 60);
}
