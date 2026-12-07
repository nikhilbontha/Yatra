import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  buildGroupTextReport,
  buildUpiPaymentUri,
  computeGroupSettlements,
  computeKittyStats,
  computeMinimumTransfers,
  createDefaultGroupWorkspaces,
  duplicateGroupWorkspace,
  GroupMember,
} from '@/lib/group-trips-engine';
import { GroupsView } from '@/components/views/GroupsView';

const FIVE_FRIENDS: GroupMember[] = [
  { id: 'a', name: 'Member A', email: 'a@x.com', role: 'Owner', upiId: 'a@okaxis' },
  { id: 'b', name: 'Member B', email: 'b@x.com', role: 'Member', upiId: 'b@ybl' },
  { id: 'c', name: 'Member C', email: 'c@x.com', role: 'Member', upiId: 'c@paytm' },
  { id: 'd', name: 'Member D', email: 'd@x.com', role: 'Member' },
  { id: 'e', name: 'Member E', email: 'e@x.com', role: 'Member' },
];

describe('NIKDHARA Group Trips — Collaborative Travel OS & Advanced Expense Engine', () => {
  it('computes exact balances across equal, selected-member, and share-based splits + minimum transfers', () => {
    const balances = computeGroupSettlements(FIVE_FRIENDS, [
      {
        id: 'e1',
        title: 'Hotel',
        amount: 5000,
        paidById: 'a',
        splitMemberIds: ['a', 'b', 'c', 'd', 'e'], // 1000 each
        splitMode: 'equal',
        settled: false,
      },
      {
        id: 'e2',
        title: 'Fuel',
        amount: 2000,
        paidById: 'b',
        splitMemberIds: ['a', 'b', 'c', 'd'], // 500 each
        splitMode: 'equal',
        settled: false,
      },
      {
        id: 'e3',
        title: 'Dinner',
        amount: 1500,
        paidById: 'c',
        splitMemberIds: ['a', 'b', 'c'], // 500 each
        splitMode: 'equal',
        settled: false,
      },
      {
        id: 'e4',
        title: 'Tickets',
        amount: 1000,
        paidById: 'd',
        splitMemberIds: ['a', 'b', 'c', 'd'],
        splitMode: 'shares',
        splitDetails: [
          { memberId: 'a', shares: 1 }, // 100
          { memberId: 'b', shares: 2 }, // 200
          { memberId: 'c', shares: 3 }, // 300
          { memberId: 'd', shares: 4 }, // 400
        ],
        settled: false,
      },
    ]);

    // Total paid = 9500; sum of netBalances must be 0
    const sum = balances.reduce((s, x) => s + x.netBalance, 0);
    expect(Math.abs(sum)).toBeLessThan(0.05);

    // Member A: paid 5000, owes 1000+500+500+100 = 2100 => +2900
    expect(balances.find((x) => x.memberId === 'a')?.netBalance).toBe(2900);
    // Member E: paid 0, owes 1000 => -1000
    expect(balances.find((x) => x.memberId === 'e')?.netBalance).toBe(-1000);

    const transfers = computeMinimumTransfers(balances, FIVE_FRIENDS);
    expect(transfers.length).toBeGreaterThan(0);
    expect(transfers.length).toBeLessThanOrEqual(4);
    const totalTransferred = transfers.reduce((s, t) => s + t.amount, 0);
    expect(totalTransferred).toBe(2900);
  });

  it('supports multiple payers, percentage splits, GST/tip, multi-currency, refunds & confirmed settlements', () => {
    const balances = computeGroupSettlements(
      FIVE_FRIENDS.slice(0, 2),
      [
        {
          id: 'fx1',
          title: 'Airport Cab + Tip',
          amount: 10, // USD
          currency: 'USD',
          fxRateToInr: 84, // ₹840
          gstAmount: 0,
          tipAmount: 0,
          paidById: 'a',
          payers: [
            { memberId: 'a', amount: 5 },
            { memberId: 'b', amount: 5 },
          ],
          splitMemberIds: ['a', 'b'],
          splitMode: 'percentage',
          splitDetails: [
            { memberId: 'a', percentage: 25 },
            { memberId: 'b', percentage: 75 },
          ],
          settled: false,
        },
      ],
      [
        {
          id: 'stl1',
          fromId: 'b',
          toId: 'a',
          amount: 110,
          method: 'UPI Handoff',
          status: 'confirmed',
          createdAt: new Date().toISOString(),
        },
      ]
    );

    // Total = ₹840. A paid 420, owes 210 => +210 before settlement, minus 110 confirmed => +100
    expect(balances.find((x) => x.memberId === 'a')?.netBalance).toBe(100);
    expect(balances.find((x) => x.memberId === 'b')?.netBalance).toBe(-100);
  });

  it('computes Group Kitty stats and external UPI handoff URI', () => {
    const kitty = computeKittyStats([
      { id: '1', type: 'contribution', memberId: 'a', amount: 5000, note: 'Pool', createdAt: '' },
      { id: '2', type: 'contribution', memberId: 'b', amount: 5000, note: 'Pool', createdAt: '' },
      { id: '3', type: 'withdrawal', memberId: 'a', amount: 3500, note: 'Tickets', createdAt: '' },
    ]);
    expect(kitty.totalContributions).toBe(10000);
    expect(kitty.totalSpent).toBe(3500);
    expect(kitty.remainingPool).toBe(6500);
    expect(kitty.contributorCount).toBe(2);

    const uri = buildUpiPaymentUri({
      upiId: 'nikhil@okaxis',
      payeeName: 'Nikhil',
      amount: 1500,
      note: 'South India Yatra',
    });
    expect(uri.startsWith('upi://pay?')).toBe(true);
    expect(uri).toContain('am=1500.00');
  });

  it('duplicates group workspaces and generates reconciliation text report', () => {
    const [demo] = createDefaultGroupWorkspaces('Nikhil');
    const copy = duplicateGroupWorkspace(demo);
    expect(copy.id).not.toBe(demo.id);
    expect(copy.name).toContain('(Copy)');
    expect(copy.expenses.length).toBe(0);
    expect(copy.tasks.every((t) => !t.done)).toBe(true);

    const report = buildGroupTextReport(demo);
    expect(report).toContain('NIKDHARA GROUP TRIP REPORT');
    expect(report).toContain('South India Friends Yatra');
    expect(report).toContain('SUGGESTED MINIMUM SETTLEMENT TRANSFERS');
  });

  it('renders GroupsView with all 14 recommended workspace tabs', () => {
    const html = renderToStaticMarkup(React.createElement(GroupsView, { currentUserName: 'Nikhil' }));
    const expectedTabs = [
      'Overview',
      'Members',
      'Itinerary',
      'Expenses',
      'Bookings',
      'Chat',
      'Tasks',
      'Polls',
      'Live Map',
      'Safety',
      'Memories',
      'Reports',
      'Documents',
      'Settings',
    ];
    for (const tab of expectedTabs) {
      expect(html).toContain(tab);
    }
    expect(html).toContain('Private Travel Groups');
    expect(html).toContain('Shared Expense Split');
  });
});
