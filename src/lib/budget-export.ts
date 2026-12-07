import { Expense, Trip } from '@/types/trip';
import { isCapacitorNative } from './capacitor-native';

export interface BudgetExportSummary {
  totalBudget: number;
  totalSpent: number;
  remainingBalance: number;
}

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a valid multi-page PDF 1.4 document with standard Helvetica fonts (zero external dependencies).
 */
export function buildBudgetPdfBlob(
  trip: Trip,
  expenses: Expense[],
  summary: BudgetExportSummary
): Blob {
  const lines: { text: string; bold?: boolean; size?: number }[] = [
    { text: `${trip.title || 'YATRA Trip'} - Expense & Budget Report`, bold: true, size: 14 },
    {
      text: `Destination: ${trip.destination || '-'}   |   Generated: ${new Date().toISOString().slice(0, 10)}`,
      size: 9,
    },
    {
      text: `Total Budget: Rs ${summary.totalBudget.toLocaleString('en-IN')}   |   Spent: Rs ${summary.totalSpent.toLocaleString('en-IN')}   |   Remaining: Rs ${summary.remainingBalance.toLocaleString('en-IN')}`,
      bold: true,
      size: 10,
    },
    { text: '------------------------------------------------------------------------------------------------', size: 8 },
    { text: 'DATE         CATEGORY          METHOD       AMOUNT (Rs)   TITLE', bold: true, size: 9 },
    { text: '------------------------------------------------------------------------------------------------', size: 8 },
  ];

  const sorted = [...expenses].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  if (sorted.length === 0) {
    lines.push({ text: 'No expenses recorded yet.', size: 10 });
  } else {
    for (const exp of sorted) {
      const d = (exp.date || '-').slice(0, 10).padEnd(12, ' ');
      const cat = (exp.category || 'Other').slice(0, 16).padEnd(17, ' ');
      const method = (exp.paymentMethod || 'Cash').slice(0, 11).padEnd(12, ' ');
      const amt = String(Math.round(Number(exp.amount || 0))).padStart(10, ' ');
      const title = (exp.title || 'Expense').slice(0, 42);
      lines.push({ text: `${d} ${cat} ${method} ${amt}   ${title}`, size: 9 });
    }
  }

  const linesPerPage = 46;
  const pages: typeof lines[] = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }

  // Build PDF objects: 1=Catalog, 2=Pages, 3=Font(Helvetica), 4=FontBold(Helvetica-Bold), then pairs of (Page, Content)
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  for (let p = 0; p < pages.length; p++) {
    const pageObjNum = 5 + p * 2;
    const contentObjNum = 6 + p * 2;
    pageObjNums.push(pageObjNum);

    let stream = 'BT\n';
    let y = 760;
    for (const line of pages[p]) {
      const font = line.bold ? '/F2' : '/F1';
      const size = line.size || 9;
      stream += `${font} ${size} Tf\n1 0 0 1 36 ${y} Tm\n(${escapePdfText(line.text)}) Tj\n`;
      y -= size + 5;
    }
    stream += 'ET\n';

    objects[pageObjNum] = `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`;
    objects[contentObjNum] = `${contentObjNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`;
  }

  objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map(n => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`;
  objects[3] = `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;
  objects[4] = `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = pdf.length;
    pdf += objects[i];
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

/**
 * Generates an Excel-compatible (.xls) workbook with summary and itemized expenses.
 */
export function buildBudgetExcelBlob(
  trip: Trip,
  expenses: Expense[],
  summary: BudgetExportSummary
): Blob {
  const sorted = [...expenses].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const rows = sorted
    .map(
      exp => `
      <tr>
        <td>${escapeHtml(exp.date || '')}</td>
        <td>${escapeHtml(exp.title || 'Expense')}</td>
        <td>${escapeHtml(exp.category || 'Other')}</td>
        <td>${escapeHtml(exp.paymentMethod || 'Cash')}</td>
        <td>${Number(exp.amount || 0)}</td>
        <td>${escapeHtml(exp.notes || '')}</td>
      </tr>`
    )
    .join('');

  const html = `
  <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
    <head><meta charset="UTF-8" /></head>
    <body>
      <table>
        <tr><th colspan="6" style="font-size:16px;font-weight:bold;">${escapeHtml(trip.title || 'Trip')} — Budget & Expense Report</th></tr>
        <tr><td>Total Budget</td><td>${summary.totalBudget}</td><td>Total Spent</td><td>${summary.totalSpent}</td><td>Remaining Balance</td><td>${summary.remainingBalance}</td></tr>
        <tr><td colspan="6"></td></tr>
        <tr style="font-weight:bold;background:#eef6f2;">
          <th>Date</th><th>Title</th><th>Category</th><th>Payment Method</th><th>Amount (INR)</th><th>Notes</th>
        </tr>
        ${rows}
      </table>
    </body>
  </html>`;

  return new Blob(['\uFEFF', html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
}

/**
 * Downloads or saves a file reliably to Device Downloads on Android APK and Desktop Web.
 */
export async function downloadOrShareFile(
  blob: Blob,
  filename: string,
  mimeType: string
): Promise<'shared' | 'downloaded' | string> {
  // 1. Android Capacitor Native Bridge -> Save directly to Downloads/NIKDHARA in File Manager
  const nativeBridge = typeof window !== 'undefined' ? (window as any).NikdharaNativeDownloader : undefined;
  if (nativeBridge && typeof nativeBridge.saveToDownloads === 'function') {
    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    const res: string = nativeBridge.saveToDownloads(base64Data, filename, mimeType);
    if (res && res.startsWith('OK:')) {
      return res.slice(3);
    }
  }

  // 2. Desktop / Web Browser -> Direct Blob download into browser Downloads folder
  if (!isCapacitorNative() && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
    return 'downloaded';
  }

  // 3. Fallback share sheet if running in a WebView without native bridge
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File !== 'undefined') {
    try {
      const file = new File([blob], filename, { type: mimeType });
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    } catch {}
  }

  return 'downloaded';
}

export const downloadBlobCrossPlatform = downloadOrShareFile;
