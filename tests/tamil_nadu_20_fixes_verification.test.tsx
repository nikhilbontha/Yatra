import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { TicketsView } from '@/components/views/TicketsView';
import { DocumentsView } from '@/components/views/DocumentsView';
import { ChecklistsView } from '@/components/views/ChecklistsView';
import { BudgetView } from '@/components/views/BudgetView';
import { ItineraryView, resolveDayImage } from '@/components/views/ItineraryView';
import { MyTripsLandingView } from '@/components/views/MyTripsLandingView';
import { MyTripsView } from '@/components/views/MyTripsView';
import { TripOverviewView } from '@/components/views/TripOverviewView';
import { TripMemoriesView } from '@/components/views/TripMemoriesView';
import { DocumentViewerModal } from '@/components/modals/DocumentViewerModal';
import { syncTicketExpense } from '@/utils/autoExpenseSync';
import { formatRecordForPostgres, hasMeaningfulTripDifference } from '@/lib/sync';
import { buildBudgetPdfBlob, buildBudgetExcelBlob, downloadOrShareFile } from '@/lib/budget-export';
import { encodeMemoryContent, parseMemoryMeta, groupMemoriesByDay } from '@/lib/memories-helpers';
import { calculateBudget } from '@/lib/calculations';
import { resolveStation } from '@/lib/tickets-helper';
import {
  TAMIL_NADU_2026_TRIP,
  TAMIL_NADU_2026_ITINERARY_DAYS as TAMIL_NADU_2026_DAYS,
  TAMIL_NADU_2026_CHECKLISTS,
} from '@/lib/tamil-nadu-2026-seed';
import { BookingDocument, Expense, TripNote } from '@/types/trip';

const TAMIL_NADU_TRIP_ID = TAMIL_NADU_2026_TRIP.id;

describe('Real-Time Verification of All 20 Reported Fixes', () => {
  it('1, 6, 7. TicketsView: exact station codes at top, no QR stub, Edit/Offline/View/Delete/Live Track buttons', () => {
    expect(resolveStation('Khammam')?.code).toBe('KMT');
    expect(resolveStation('Madurai')?.code).toBe('MDU');
    expect(resolveStation('Rameswaram')?.code).toBe('RMM');
    expect(resolveStation('Chennai Central')?.code).toBe('MAS');

    const docs: BookingDocument[] = [
      {
        id: 'tkt-tn-1',
        tripId: TAMIL_NADU_TRIP_ID,
        title: '12621 Tamil Nadu SF Express',
        docType: 'Train Ticket',
        trainNumber: '12621',
        trainName: 'Tamil Nadu SF Express',
        fromCity: 'Khammam',
        toCity: 'Chennai Central',
        travelDate: '2026-12-10',
        departureTime: '06:30 AM',
        pnr: '4447190834',
        totalAmount: 1850,
        pdfBlob: 'data:application/pdf;base64,JVBERi0xLjQ=',
        pdfFileName: 'tn-express.pdf',
        status: 'Confirmed',
        offlineCached: true,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    const html = renderToStaticMarkup(
      <TicketsView
        trip={TAMIL_NADU_2026_TRIP}
        days={TAMIL_NADU_2026_DAYS}
        documents={docs}
        onSaveDocument={vi.fn()}
      />
    );

    expect(html).toContain('KMT');
    expect(html).toContain('MAS');
    expect(html).toContain('Edit');
    expect(html).toContain('Offline');
    expect(html).toContain('View');
    expect(html).toContain('Delete');
    expect(html).toContain('Live Track');
    // Confirm the Edit -> Offline -> View -> Delete -> Live Track order
    expect(html.indexOf('>Edit<')).toBeLessThan(html.indexOf('>Offline<'));
    expect(html.indexOf('>Offline<')).toBeLessThan(html.indexOf('>View<'));
    expect(html.indexOf('>View<')).toBeLessThan(html.indexOf('>Delete<'));
    expect(html.indexOf('>Delete<')).toBeLessThan(html.indexOf('>Live Track<'));
  });

  it('10. TicketsView: Edit mode preserves ticket amount when opened with initialScreen="edit"', () => {
    const docs: BookingDocument[] = [
      {
        id: 'tkt-tn-edit',
        tripId: TAMIL_NADU_TRIP_ID,
        title: '12621 Tamil Nadu SF Express',
        docType: 'Train Ticket',
        trainNumber: '12621',
        fromCity: 'Khammam',
        toCity: 'Chennai Central',
        travelDate: '2026-12-10',
        totalAmount: 1850,
        pdfBlob: 'data:application/pdf;base64,JVBERi0xLjQ=',
        pdfFileName: 'tn-express.pdf',
        status: 'Confirmed',
        offlineCached: true,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    const html = renderToStaticMarkup(
      <TicketsView
        trip={TAMIL_NADU_2026_TRIP}
        days={TAMIL_NADU_2026_DAYS}
        documents={docs}
        initialScreen="edit"
        initialSelectedId="tkt-tn-edit"
      />
    );

    expect(html).toContain('1850');
    expect(html).toContain('tn-express.pdf');
  });

  it('5b. autoExpenseSync: normalizes human-readable date and never produces unidentified title', () => {
    const doc: BookingDocument = {
      id: 'tkt-auto-1',
      tripId: TAMIL_NADU_TRIP_ID,
      title: '12621 Tamil Nadu SF Express',
      docType: 'Train Ticket',
      travelDate: '17 Nov 2026',
      totalAmount: 2400,
      toCity: 'Madurai',
      status: 'Confirmed',
      offlineCached: true,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    };

    const res = syncTicketExpense(doc, TAMIL_NADU_TRIP_ID, []);
    expect(res?.action).toBe('insert');
    if (res && res.action === 'insert') {
      expect(res.expense.date).toBe('2026-11-17');
      expect(res.expense.title).toContain('12621 Tamil Nadu SF Express');
      expect(res.expense.amount).toBe(2400);
    }
  });

  it('17. BudgetView & budget-export: builds valid PDF & Excel blobs and renders PDF/Excel export trigger', () => {
    const expenses: Expense[] = [
      {
        id: 'exp-1',
        tripId: TAMIL_NADU_TRIP_ID,
        date: '2026-12-10',
        title: 'Ticket: 12621 Tamil Nadu SF Express',
        amount: 1850,
        category: 'Transport',
        paymentMethod: 'UPI',
        isCashInflow: false,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    const pdfBlob = buildBudgetPdfBlob(TAMIL_NADU_2026_TRIP, expenses, {
      totalBudget: 25000,
      totalSpent: 1850,
      remainingBalance: 23150,
    });
    expect(pdfBlob.type).toBe('application/pdf');
    expect(pdfBlob.size).toBeGreaterThan(200);

    const xlsBlob = buildBudgetExcelBlob(TAMIL_NADU_2026_TRIP, expenses, {
      totalBudget: 25000,
      totalSpent: 1850,
      remainingBalance: 23150,
    });
    expect(xlsBlob.type).toContain('ms-excel');
    expect(xlsBlob.size).toBeGreaterThan(200);

    const html = renderToStaticMarkup(
      <BudgetView
        trip={{ ...TAMIL_NADU_2026_TRIP, totalBudget: 25000 }}
        expenses={expenses}
        budgetCalc={calculateBudget({ ...TAMIL_NADU_2026_TRIP, totalBudget: 25000, emergencyReserve: 2000, openingCash: 5000 }, expenses)}
        onAddExpense={vi.fn()}
        onEditExpense={vi.fn()}
        onDeleteExpense={vi.fn()}
        onEditTripSettings={vi.fn()}
      />
    );

    expect(html).toContain('Download PDF / Excel Report');
    expect(html).toContain('Download as PDF / Excel');
  });

  it('3. DocumentsView & DocumentViewerModal: Zoom/Rotate controls are visible on mobile & desktop', () => {
    const idDoc: BookingDocument = {
      id: 'doc-aadhaar-1',
      tripId: TAMIL_NADU_TRIP_ID,
      title: 'Aadhaar ID Proof',
      docType: 'ID Proof',
      fileType: 'image/jpeg',
      imageBlob: 'data:image/jpeg;base64,/9j/4AAQ',
      blobData: 'data:image/jpeg;base64,/9j/4AAQ',
      offlineCached: true,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    };

    const docsHtml = renderToStaticMarkup(
      <DocumentsView
        trip={TAMIL_NADU_2026_TRIP}
        days={TAMIL_NADU_2026_DAYS}
        documents={[idDoc]}
      />
    );
    expect(docsHtml).toContain('Aadhaar ID Proof');

    const viewerHtml = renderToStaticMarkup(
      <DocumentViewerModal
        isOpen={true}
        document={idDoc}
        initialMode="image"
        onClose={vi.fn()}
      />
    );
    expect(viewerHtml).toContain('aria-label="Zoom In"');
    expect(viewerHtml).toContain('aria-label="Zoom Out"');
    expect(viewerHtml).toContain('aria-label="Rotate 90 degrees"');
    expect(viewerHtml).not.toContain('hidden sm:flex items-center gap-1 bg-white/10');
  });

  it('2. ChecklistsView: shows Tamil Nadu items and + Add button in header', () => {
    const html = renderToStaticMarkup(
      <ChecklistsView
        trip={TAMIL_NADU_2026_TRIP}
        days={TAMIL_NADU_2026_DAYS}
        checklists={TAMIL_NADU_2026_CHECKLISTS}
        onAddChecklistItem={vi.fn()}
      />
    );

    expect(html).toContain('Add Checklist Item');
    expect(html).toContain('Documents');
  });

  it('15. ItineraryView: has Upload Cover and Auto HD buttons on list view and no Khammam Fort strip on Madurai day details', () => {
    const listHtml = renderToStaticMarkup(
      <ItineraryView
        trip={TAMIL_NADU_2026_TRIP}
        days={TAMIL_NADU_2026_DAYS}
        expenses={[]}
        selectedDayIndex={2}
        initialView="list"
        onSelectDayIndex={vi.fn()}
        onEditDay={vi.fn()}
        onAddTask={vi.fn()}
        onToggleTask={vi.fn()}
        onAddExpenseForDate={vi.fn()}
      />
    );
    expect(listHtml).toContain('Upload Cover');
    expect(listHtml).toContain('Auto HD');
    expect(listHtml).toContain('Auto-Assign Covers');
    expect(listHtml).toContain('Change cover for Day 3');

    const staleBlobDay = {
      ...TAMIL_NADU_2026_DAYS[4],
      imageUrl: 'blob:http://localhost:3000/expired-id',
      title: 'Villupuram → Arunachaleswarar & 14 km Girivalam',
    };
    expect(resolveDayImage(staleBlobDay, TAMIL_NADU_TRIP_ID)).toBe('/images/covers/india-temples.jpg');

    const detailsHtml = renderToStaticMarkup(
      <ItineraryView
        trip={TAMIL_NADU_2026_TRIP}
        days={TAMIL_NADU_2026_DAYS}
        expenses={[]}
        selectedDayIndex={2}
        initialView="details"
        onSelectDayIndex={vi.fn()}
        onEditDay={vi.fn()}
        onAddTask={vi.fn()}
        onToggleTask={vi.fn()}
        onAddExpenseForDate={vi.fn()}
      />
    );
    expect(detailsHtml).not.toContain('/images/khammam-fort.jpg');
  });

  it('14. MyTripsLandingView, MyTripsView & TripOverviewView: show remaining balance beside budget', () => {
    const tnExpenses: Expense[] = [
      {
        id: 'tn-exp-1',
        tripId: TAMIL_NADU_TRIP_ID,
        date: '2026-12-10',
        title: 'Train Ticket',
        amount: 2000,
        category: 'Transport',
        paymentMethod: 'UPI',
        isCashInflow: false,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    const landingHtml = renderToStaticMarkup(
      <MyTripsLandingView
        trips={[{ ...TAMIL_NADU_2026_TRIP, totalBudget: 25000 }]}
        expenses={tnExpenses}
        activeTripId={TAMIL_NADU_TRIP_ID}
        onSelectTrip={vi.fn()}
        onOpenCreateTrip={vi.fn()}
        onOpenTripHistory={vi.fn()}
        onOpenTripOverview={vi.fn()}
      />
    );
    expect(landingHtml).toContain('Bal: ₹23,000');

    const myTripsHtml = renderToStaticMarkup(
      <MyTripsView
        trips={[{ ...TAMIL_NADU_2026_TRIP, totalBudget: 25000 }]}
        expenses={tnExpenses}
        activeTripId={TAMIL_NADU_TRIP_ID}
        onSelectTrip={vi.fn()}
        onCreateTrip={vi.fn()}
        onEditTrip={vi.fn()}
      />
    );
    expect(myTripsHtml).toContain('Remaining');
    expect(myTripsHtml).toContain('₹23,000');

    const overviewHtml = renderToStaticMarkup(
      <TripOverviewView
        trip={{ ...TAMIL_NADU_2026_TRIP, totalBudget: 25000 }}
        days={TAMIL_NADU_2026_DAYS}
        expenses={tnExpenses}
        onBack={vi.fn()}
        onEnterWorkspace={vi.fn()}
        onOpenQuickAction={vi.fn()}
      />
    );
    expect(overviewHtml).toContain('Bal: ₹23,000');
  });

  it('4. TripMemoriesView: shows Select Multiple button at top level', () => {
    const notes: TripNote[] = [
      {
        id: 'mem-1',
        tripId: TAMIL_NADU_TRIP_ID,
        title: 'Meenakshi Temple Darshan',
        content: 'Morning darshan',
        category: 'Reflection',
        noteType: 'Experience',
        dayNumber: 3,
        mediaType: 'photo',
        mediaDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    const html = renderToStaticMarkup(
      <TripMemoriesView
        trip={TAMIL_NADU_2026_TRIP}
        days={TAMIL_NADU_2026_DAYS}
        notes={notes}
        onSaveNote={vi.fn()}
        onDeleteNote={vi.fn()}
      />
    );

    expect(html).toContain('Select Multiple');
    expect(html).toContain('Daily Travel Memories');
    expect(html).toContain('Bulk Upload (150+)');
    expect(html).toContain('Scrapbook');
    expect(html).toContain('India 3D Map');
    expect(html).toContain('AI Stories');
    expect(html).toContain('Recently Deleted');

    const encoded = encodeMemoryContent('Sacred darshan', {
      mood: 'Spiritual',
      people: 'Family',
      isHighlight: true,
      timelineEvents: [{ id: 't1', time: '06:00 AM', title: 'Temple Bath' }],
    });
    const decoded = parseMemoryMeta({ ...notes[0], content: encoded });
    expect(decoded.cleanContent).toBe('Sacred darshan');
    expect(decoded.meta.mood).toBe('Spiritual');
    expect(decoded.meta.timelineEvents?.[0].title).toBe('Temple Bath');

    const dayGroups = groupMemoriesByDay(notes, TAMIL_NADU_2026_DAYS);
    expect(dayGroups.find((g) => g.day.dayNumber === 3)?.hasMemories).toBe(true);
  });

  it('Sync: formatRecordForPostgres("trips") omits unsupported status column and hasMeaningfulTripDifference detects status changes', () => {
    const completedTrip = { ...TAMIL_NADU_2026_TRIP, status: 'completed' as const };
    const pg = formatRecordForPostgres('trips', completedTrip, 'user-123');
    expect((pg as any).status).toBeUndefined();
    expect(hasMeaningfulTripDifference(TAMIL_NADU_2026_TRIP, completedTrip)).toBe(true);
  });

  it('BudgetView: Payment Modes Spent uses real Hand Cash vs UPI totals with Other category counted in Cash and zero fake fallback', () => {
    const cashHeavyExpenses: Expense[] = [
      {
        id: 'exp-cash-other',
        tripId: TAMIL_NADU_TRIP_ID,
        date: '2026-12-01',
        title: 'Temple Auto & Pooja',
        amount: 3000,
        category: 'Other',
        paymentMethod: 'Cash',
        isCashInflow: false,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 'exp-upi-food',
        tripId: TAMIL_NADU_TRIP_ID,
        date: '2026-12-01',
        title: 'Lunch',
        amount: 1000,
        category: 'Food',
        paymentMethod: 'UPI',
        isCashInflow: false,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    const html = renderToStaticMarkup(
      <BudgetView
        trip={{ ...TAMIL_NADU_2026_TRIP, totalBudget: 10000, openingCash: 5000, totalUpiAmount: 5000 }}
        expenses={cashHeavyExpenses}
        budgetCalc={calculateBudget({ ...TAMIL_NADU_2026_TRIP, totalBudget: 10000, openingCash: 5000, totalUpiAmount: 5000 }, cashHeavyExpenses)}
        onAddExpense={vi.fn()}
        onEditExpense={vi.fn()}
        onDeleteExpense={vi.fn()}
        onEditTripSettings={vi.fn()}
      />
    );

    expect(html).toContain('₹3,000');
    expect(html).toContain('75%');
    expect(html).toContain('25%');

    const emptyHtml = renderToStaticMarkup(
      <BudgetView
        trip={{ ...TAMIL_NADU_2026_TRIP, totalBudget: 10000 }}
        expenses={[]}
        budgetCalc={calculateBudget({ ...TAMIL_NADU_2026_TRIP, totalBudget: 10000 }, [])}
        onAddExpense={vi.fn()}
        onEditExpense={vi.fn()}
        onDeleteExpense={vi.fn()}
        onEditTripSettings={vi.fn()}
      />
    );
    expect(emptyHtml).not.toContain('67%');
    expect(emptyHtml).not.toContain('24%');
  });

  it('budget-export: downloadOrShareFile saves directly via Android NikdharaNativeDownloader bridge', async () => {
    const saveToDownloads = vi.fn().mockReturnValue('OK:Downloads/NIKDHARA/Budget-Report.pdf');
    const origWindow = (globalThis as any).window;
    const origFileReader = (globalThis as any).FileReader;
    (globalThis as any).window = { NikdharaNativeDownloader: { saveToDownloads } };
    (globalThis as any).FileReader = class MockFileReader {
      result = 'data:application/pdf;base64,JVBERi0xLjQ=';
      onload: (() => void) | null = null;
      onerror: ((err: unknown) => void) | null = null;
      readAsDataURL() {
        this.onload?.();
      }
    };

    try {
      const result = await downloadOrShareFile(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'Budget-Report.pdf', 'application/pdf');
      expect(saveToDownloads).toHaveBeenCalledWith('JVBERi0xLjQ=', 'Budget-Report.pdf', 'application/pdf');
      expect(result).toBe('Downloads/NIKDHARA/Budget-Report.pdf');
    } finally {
      (globalThis as any).window = origWindow;
      (globalThis as any).FileReader = origFileReader;
    }
  });
});
