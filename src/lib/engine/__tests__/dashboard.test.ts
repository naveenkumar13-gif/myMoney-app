import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES } from '@/lib/defaults';
import {
  buildMonthlyMoneyFlowSeries,
  buildPersonalExpenseBreakdown,
} from '@/lib/engine/dashboard';
import { rupeesToPaise } from '@/lib/money';
import type { FamilyCommitment, FamilyPayment, Transaction } from '@/types/models';

describe('dashboard money flow and personal breakdown', () => {
  const commitments: FamilyCommitment[] = [
    {
      id: 'fc-1',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      plannedAmount: rupeesToPaise(10000), // planned 10,000, only 5,000 paid
      notes: '',
      status: 'active',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ];

  const payments: FamilyPayment[] = [
    {
      id: 'fp-1',
      commitmentId: 'fc-1',
      transactionId: 'tx-fam',
      amount: rupeesToPaise(5000),
      paidAt: '2026-12-05',
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'tx-inc',
      accountId: 'acc-main',
      categoryId: 'cat-salary',
      type: 'income',
      amount: rupeesToPaise(20000),
      date: '2026-12-01',
      description: 'Salary',
      paymentMethod: 'Bank',
      source: 'Employer',
    },
    {
      id: 'tx-fam',
      accountId: 'acc-main',
      categoryId: 'cat-family',
      type: 'expense',
      amount: rupeesToPaise(5000),
      date: '2026-12-05',
      description: 'Family support',
      paymentMethod: 'UPI',
      source: '',
    },
    {
      id: 'tx-rent',
      accountId: 'acc-main',
      categoryId: 'cat-rent',
      type: 'expense',
      amount: rupeesToPaise(3000),
      date: '2026-12-06',
      description: 'Rent',
      paymentMethod: 'UPI',
      source: '',
    },
    {
      id: 'tx-groc',
      accountId: 'acc-main',
      categoryId: 'cat-groceries',
      type: 'expense',
      amount: rupeesToPaise(1000),
      date: '2026-12-08',
      description: 'Groceries',
      paymentMethod: 'UPI',
      source: '',
    },
  ];

  it('separates Income, Personal Expenses, and actual Family Support in monthly money flow', () => {
    const series = buildMonthlyMoneyFlowSeries({
      trackingStartDate: '2026-12-01',
      endDate: '2026-12-31',
      salaryDay: 1,
      accounts: DEFAULT_ACCOUNTS,
      transactions,
      familyCommitments: commitments,
      familyPayments: payments,
      plannedSalary: rupeesToPaise(20000),
    });

    expect(series).toHaveLength(1);
    expect(series[0].incomePaise).toBe(rupeesToPaise(20000));
    expect(series[0].personalExpensesPaise).toBe(rupeesToPaise(4000));
    expect(series[0].familySupportPaise).toBe(rupeesToPaise(5000));
  });

  it('excludes Family Support from Where Your Money Goes personal breakdown and computes percentages', () => {
    const breakdown = buildPersonalExpenseBreakdown({
      categories: DEFAULT_CATEGORIES,
      transactions,
      familyCommitments: commitments,
      familyPayments: payments,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      trackingStartDate: '2026-12-01',
    });

    expect(breakdown.totalPersonalPaise).toBe(rupeesToPaise(4000));
    expect(breakdown.items).toHaveLength(2);
    expect(breakdown.items.some((i) => i.categoryId === 'cat-family')).toBe(false);
    expect(breakdown.items[0]).toMatchObject({
      categoryId: 'cat-rent',
      paise: rupeesToPaise(3000),
      percent: 75,
    });
    expect(breakdown.items[1]).toMatchObject({
      categoryId: 'cat-groceries',
      paise: rupeesToPaise(1000),
      percent: 25,
    });
  });
});
