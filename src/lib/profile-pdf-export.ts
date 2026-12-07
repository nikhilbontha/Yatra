import {
  AccommodationStay,
  Expense,
  ItineraryDay,
  Place,
  TransportLeg,
  Trip,
  TripNote,
} from '@/types/trip';

export interface ProfilePdfSections {
  profile: boolean;
  trips: boolean;
  itineraries: boolean;
  transport: boolean;
  budget: boolean;
  expenses: boolean;
  destinations: boolean;
  memories: boolean;
  includePrivateMediaMeta: boolean;
}

export const DEFAULT_PDF_SECTIONS: ProfilePdfSections = {
  profile: true,
  trips: true,
  itineraries: true,
  transport: true,
  budget: true,
  expenses: true,
  destinations: true,
  memories: false,
  includePrivateMediaMeta: false,
};

export interface ProfilePdfInput {
  userName: string;
  userEmail: string;
  userBio: string;
  homeCity?: string;
  trips: Trip[];
  activeTrip?: Trip;
  days: ItineraryDay[];
  transportLegs: TransportLeg[];
  stays: AccommodationStay[];
  expenses: Expense[];
  places: Place[];
  notes: TripNote[];
  savedDestinations: string[];
  sections: ProfilePdfSections;
}

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(text: string, maxLen = 88): string[] {
  if (text.length <= maxLen) return [text];
  const words = text.split(/\s+/);
  const out: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length > maxLen) {
      if (current) out.push(current.trim());
      current = w;
    } else {
      current = (current + ' ' + w).trim();
    }
  }
  if (current) out.push(current.trim());
  return out.length > 0 ? out : [text.slice(0, maxLen)];
}

interface PdfLine {
  text: string;
  bold?: boolean;
  size?: number;
  kind?: 'header' | 'section' | 'body' | 'spacer';
}

export function buildProfileTravelPdfBlob(input: ProfilePdfInput): Blob {
  const exportDate = new Date().toISOString().slice(0, 10);
  const lines: PdfLine[] = [];

  const pushWrapped = (text: string, bold = false, size = 9) => {
    for (const part of wrapLine(text, 84)) {
      lines.push({ text: part, bold, size, kind: 'body' });
    }
  };

  const pushSection = (title: string) => {
    lines.push({ text: title, bold: true, size: 10.5, kind: 'section' });
  };

  if (input.sections.profile) {
    pushSection('1. USER PROFILE SUMMARY');
    pushWrapped(`Name: ${input.userName}   |   Email: ${input.userEmail}`);
    pushWrapped(`Bio: ${input.userBio}`);
    if (input.homeCity) pushWrapped(`Home City: ${input.homeCity}`);
    lines.push({ text: '', size: 6, kind: 'spacer' });
  }

  if (input.sections.trips) {
    pushSection(`2. TRIP HISTORY (${input.trips.length} Trips)`);
    if (input.trips.length === 0) {
      pushWrapped('No trips recorded.');
    } else {
      for (const t of input.trips) {
        pushWrapped(
          `- ${t.title} (${t.origin || '-'} -> ${t.destination || '-'}) | ${t.startDate} to ${t.endDate} | Budget: Rs ${Number(t.totalBudget || 0).toLocaleString('en-IN')}`
        );
      }
    }
    lines.push({ text: '', size: 6, kind: 'spacer' });
  }

  if (input.sections.itineraries) {
    pushSection(`3. ITINERARIES (${input.days.length} Days)`);
    if (input.days.length === 0) {
      pushWrapped('No itinerary days recorded for active trip.');
    } else {
      for (const d of input.days.slice(0, 40)) {
        pushWrapped(`Day ${d.dayNumber} (${d.date || '-'}): ${d.title || '-'} [${d.status || 'Planned'}]`);
      }
    }
    lines.push({ text: '', size: 6, kind: 'spacer' });
  }

  if (input.sections.transport) {
    pushSection(`4. TRANSPORT DETAILS (${input.transportLegs.length} Legs)`);
    if (input.transportLegs.length === 0) {
      pushWrapped('No transport legs recorded.');
    } else {
      for (const leg of input.transportLegs.slice(0, 30)) {
        pushWrapped(`${leg.mode || 'Transit'}: ${leg.fromLocation || '-'} -> ${leg.toLocation || '-'} | ${leg.departureTime || '-'} (${leg.status || 'Planned'})`);
      }
    }
    lines.push({ text: '', size: 6, kind: 'spacer' });
  }

  if (input.sections.budget) {
    const budgetTotal = Number(input.activeTrip?.totalBudget || 0);
    const spent = input.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    pushSection('5. BUDGET SUMMARY');
    pushWrapped(
      `Active Trip: ${input.activeTrip?.title || 'None'} | Planned: Rs ${budgetTotal.toLocaleString('en-IN')} | Spent: Rs ${spent.toLocaleString('en-IN')} | Remaining: Rs ${(budgetTotal - spent).toLocaleString('en-IN')}`
    );
    lines.push({ text: '', size: 6, kind: 'spacer' });
  }

  if (input.sections.expenses) {
    pushSection(`6. EXPENSES (${input.expenses.length} Items)`);
    if (input.expenses.length === 0) {
      pushWrapped('No expenses recorded.');
    } else {
      for (const exp of input.expenses.slice(0, 50)) {
        pushWrapped(`${(exp.date || '-').slice(0, 10)} | ${exp.category || 'Other'} | Rs ${Math.round(Number(exp.amount || 0))} | ${exp.title || 'Expense'}`);
      }
    }
    lines.push({ text: '', size: 6, kind: 'spacer' });
  }

  if (input.sections.destinations) {
    const allDest = Array.from(
      new Set([
        ...input.savedDestinations,
        ...input.places.map((p) => `${p.name}${p.city ? ` (${p.city})` : ''}`),
      ])
    );
    pushSection(`7. SAVED DESTINATIONS & PLACES (${allDest.length})`);
    if (allDest.length === 0) {
      pushWrapped('No saved destinations recorded.');
    } else {
      pushWrapped(allDest.slice(0, 30).join(', '));
    }
    lines.push({ text: '', size: 6, kind: 'spacer' });
  }

  if (input.sections.memories) {
    const eligibleNotes = input.sections.includePrivateMediaMeta
      ? input.notes
      : input.notes.filter((n) => !n.mediaDataUrl && !n.originalMediaUrl);
    pushSection(`8. MEMORIES & NOTES METADATA (${eligibleNotes.length})`);
    if (eligibleNotes.length === 0) {
      pushWrapped('No non-private memories selected for export.');
    } else {
      for (const n of eligibleNotes.slice(0, 30)) {
        pushWrapped(
          `[${n.date || '-'}] ${n.category || 'Note'}: ${n.title || ''} - ${(n.content || '').slice(0, 90)}`
        );
      }
    }
  }

  // Paginate dynamically based on vertical height budget
  const pages: PdfLine[][] = [];
  let currentPage: PdfLine[] = [];
  let availY = 670;
  for (const line of lines) {
    const cost =
      line.kind === 'section'
        ? 24
        : line.kind === 'spacer'
          ? 8
          : (line.size || 9) + 5.5;
    if (availY - cost < 54 && currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
      availY = 720;
    }
    currentPage.push(line);
    availY -= cost;
  }
  if (currentPage.length > 0) pages.push(currentPage);
  if (pages.length === 0) pages.push([{ text: 'NIKDHARA Travel Export', bold: true, size: 12, kind: 'body' }]);

  const objects: string[] = [];
  const pageObjNums: number[] = [];

  for (let p = 0; p < pages.length; p++) {
    const pageObjNum = 5 + p * 2;
    const contentObjNum = 6 + p * 2;
    pageObjNums.push(pageObjNum);

    let stream = '';
    // Soft warm cream page background
    stream += '0.992 0.980 0.953 rg\n0 0 612 792 re f\n';

    let y = 730;
    if (p === 0) {
      // Hero forest-green header banner
      stream += '0.043 0.208 0.157 rg\n0 714 612 78 re f\n';
      // Gold accent bar
      stream += '0.831 0.686 0.216 rg\n0 711 612 3 re f\n';
      stream += 'BT\n';
      stream += `/F2 17 Tf\n1 1 1 rg\n1 0 0 1 36 756 Tm\n(NIKDHARA) Tj\n`;
      stream += `/F1 10 Tf\n0.96 0.92 0.80 rg\n1 0 0 1 36 739 Tm\n(Personal Travel & Profile Report) Tj\n`;
      stream += `/F1 8.5 Tf\n0.85 0.88 0.86 rg\n1 0 0 1 36 724 Tm\n(${escapePdfText(`Account: ${input.userEmail || 'Local Account'}   |   Traveller: ${input.userName || 'NIKDHARA Explorer'}`)}) Tj\n`;
      stream += `/F2 9 Tf\n0.831 0.686 0.216 rg\n1 0 0 1 468 756 Tm\n(${escapePdfText(`Date: ${exportDate}`)}) Tj\n`;
      stream += 'ET\n';
      y = 688;
    } else {
      // Compact continuation header bar
      stream += '0.043 0.208 0.157 rg\n0 756 612 36 re f\n';
      stream += '0.831 0.686 0.216 rg\n0 754 612 2 re f\n';
      stream += 'BT\n';
      stream += `/F2 10 Tf\n1 1 1 rg\n1 0 0 1 36 768 Tm\n(NIKDHARA  -  Travel & Profile Report) Tj\n`;
      stream += `/F1 8.5 Tf\n0.831 0.686 0.216 rg\n1 0 0 1 478 768 Tm\n(${escapePdfText(exportDate)}) Tj\n`;
      stream += 'ET\n';
      y = 732;
    }

    for (const line of pages[p]) {
      if (line.kind === 'spacer') {
        y -= 8;
        continue;
      }
      if (line.kind === 'section') {
        stream += `0.953 0.929 0.875 rg\n34 ${y - 6} 544 20 re f\n`;
        stream += `0.059 0.357 0.267 rg\n34 ${y - 6} 4 20 re f\n`;
        stream += `0.902 0.851 0.761 RG\n0.6 w\n34 ${y - 6} 544 20 re S\n`;
        stream += 'BT\n';
        stream += `/F2 10.5 Tf\n0.043 0.208 0.157 rg\n1 0 0 1 46 ${y} Tm\n(${escapePdfText(line.text)}) Tj\n`;
        stream += 'ET\n';
        y -= 24;
        continue;
      }
      const font = line.bold ? '/F2' : '/F1';
      const size = line.size || 9;
      if (line.text) {
        stream += 'BT\n';
        stream += `${font} ${size} Tf\n0.14 0.18 0.16 rg\n1 0 0 1 42 ${y} Tm\n(${escapePdfText(line.text)}) Tj\n`;
        stream += 'ET\n';
      }
      y -= size + 5.5;
    }

    // Footer bar on every page
    stream += '0.831 0.686 0.216 RG\n0.75 w\n36 42 m 576 42 l S\n';
    stream += 'BT\n';
    stream += `/F1 8 Tf\n0.35 0.42 0.39 rg\n1 0 0 1 36 28 Tm\n(NIKDHARA  |  Bharat Travel & Pilgrimage Companion) Tj\n`;
    stream += `/F2 8 Tf\n0.043 0.208 0.157 rg\n1 0 0 1 520 28 Tm\n(Page ${p + 1} of ${pages.length}) Tj\n`;
    stream += 'ET\n';

    objects[pageObjNum] = `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`;
    objects[contentObjNum] = `${contentObjNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`;
  }

  objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`;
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
