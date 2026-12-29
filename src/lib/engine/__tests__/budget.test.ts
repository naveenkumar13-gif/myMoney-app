import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES } from '@/lib/defaults';
import {
  allocateByPercentage,
  calculateWeeklyLimitsForCategory,
  evaluateBudgetAllocations,
  getBudgetPeriodForDate,
  getBudgetStatus,
  validateBudgetTotal,
} from '@/lib/engine/budget';
import { rupeesToPaise } from '@/lib/money';
import type { Allocation, Transaction } from '@/types/models';

describe('budget planner engine', () => {
  it('computes budget periods from salaryDay with month-end clamping', () => {
    expect(getBudgetPeriodForDate('2026-11-15', 1)).toEqual({
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
    });

    // Salary day 31 in Feb 2026 (non-leap year: Feb has 28 days)
    expect(getBudgetPeriodForDate('2026-02-28', 31)).toEqual({
      periodStart: '2026-02-28',
      periodEnd: '2026-03-30',
    });

    // Mid-month before salary day 10
    expect(getBudgetPeriodForDate('2026-12-05', 10)).toEqual({
      periodStart: '2026-11-10',
      periodEnd: '2026-12-09',
    });
  });

  it('allocates by percentage without losing or creating paise', () => {
    // 10001 paise split 33% / 33% / 34% = 100%
    const alloc = allocateByPercentage(10001, [
      { categoryId: 'a', percent: 33, priority: 1 },
      { categoryId: 'b', percent: 33, priority: 2 },
      { categoryId: 'c', percent: 34, priority: 3 },
    ]);
    const sum = alloc.a + alloc.b + alloc.c;
    expect(sum).toBe(10001);
    expect(Number.isInteger(alloc.a)).toBe(true);
    expect(Number.isInteger(alloc.b)).toBe(true);
    expect(Number.isInteger(alloc.c)).toBe(true);

    // 100 paise split 1/3 each (33.33 / 33.33 / 33.34)
    const even = allocateByPercentage(100, [
      { categoryId: 'x', percent: 33.33 },
      { categoryId: 'y', percent: 33.33 },
      { categoryId: 'z', percent: 33.34 },
    ]);
    expect(even.x + even.y + even.z).toBe(100);
  });

  it('counts transfers into Savings accounts as progress on the Savings budget', () => {
    const allocations: Allocation[] = [
      {
        budgetId: 'b1',
        categoryId: 'cat-savings',
        amount: rupeesToPaise(3000),
        percent: 15,
        locked: false,
        priority: 4,
        minimum: rupeesToPaise(1000),
        weekly: false,
      },
    ];
    const txs: Transaction[] = [
      {
        id: 't1-out',
        accountId: 'acc-main',
        categoryId: 'cat-savings',
        type: 'transferOut',
        amount: rupeesToPaise(2500),
        date: '2026-11-05',
        description: 'Save',
        paymentMethod: 'Bank',
        source: '',
        linkedTransferId: 't1-in',
      },
      {
        id: 't1-in',
        accountId: 'acc-savings',
        categoryId: 'cat-savings',
        type: 'transferIn',
        amount: rupeesToPaise(2500),
        date: '2026-11-05',
        description: 'Save',
        paymentMethod: 'Bank',
        source: '',
        linkedTransferId: 't1-out',
      },
    ];

    const evalRes = evaluateBudgetAllocations(
      allocations,
      DEFAULT_CATEGORIES,
      txs,
      DEFAULT_ACCOUNTS,
      '2026-11-01',
      '2026-11-30'
    );
    expect(evalRes.items[0].spent).toBe(rupeesToPaise(2500));
    expect(evalRes.items[0].remaining).toBe(rupeesToPaise(500));
    expect(evalRes.items[0].status).toBe('Approaching limit');
  });

  it('computes budget statuses accurately', () => {
    expect(getBudgetStatus(10000, 7999)).toBe('Within budget');
    expect(getBudgetStatus(10000, 8000)).toBe('Approaching limit');
    expect(getBudgetStatus(10000, 10000)).toBe('Approaching limit');
    expect(getBudgetStatus(10000, 10001)).toBe('Exceeded');
  });

  it('rejects budgets that allocate more than available funds', () => {
    const check = validateBudgetTotal(
      [{ amount: rupeesToPaise(15000) }, { amount: rupeesToPaise(6000) }],
      rupeesToPaise(20000)
    );
    expect(check.valid).toBe(false);
    expect(check.excess).toBe(rupeesToPaise(1000));
  });

  it('computes weekly limits for a 30-day month and 3,000 groceries budget: week 1 is 700, after spending 900 in week 1, week 2 is 639.13', () => {
    const groceriesCat = DEFAULT_CATEGORIES.find((c) => c.id === 'cat-groceries');
    const txs: Transaction[] = [
      {
        id: 'tx-w1',
        accountId: 'acc-main',
        categoryId: 'cat-groceries',
        type: 'expense',
        amount: rupeesToPaise(900),
        date: '2026-11-03', // Week 1 of 2026-11-01..2026-11-30 (30-day month)
        description: 'Week 1 groceries',
        paymentMethod: 'UPI',
        source: '',
      },
    ];

    const weeks = calculateWeeklyLimitsForCategory(
      rupeesToPaise(3000),
      groceriesCat,
      'cat-groceries',
      txs,
      DEFAULT_ACCOUNTS,
      '2026-11-01',
      '2026-11-30'
    );

    expect(weeks).toHaveLength(5); // 7+7+7+7+2 = 30 days
    expect(weeks[0].daysInWeek).toBe(7);
    expect(weeks[0].daysLeftInMonth).toBe(30);
    expect(weeks[0].limit).toBe(rupeesToPaise(700)); // 3000 * 7 / 30 = 700.00

    expect(weeks[1].daysInWeek).toBe(7);
    expect(weeks[1].daysLeftInMonth).toBe(23);
    expect(weeks[1].remainingAtWeekStart).toBe(rupeesToPaise(2100));
    expect(weeks[1].limit).toBe(rupeesToPaise(639.13)); // 2100 * 7 / 23 = 639.13
  });
});
