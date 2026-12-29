import { describe, expect, it } from 'vitest';
import { generateAdjustmentProposal } from '@/lib/engine/adjustment';
import { rupeesToPaise } from '@/lib/money';
import type { Allocation } from '@/types/models';

describe('budget adjustment proposal engine', () => {
  it('matches the exact Section 4.4 table and totals ₹20,000 with ₹4,000 carry-forward untouched', () => {
    const allocations: Allocation[] = [
      {
        budgetId: 'b1',
        categoryId: 'cat-rent',
        amount: rupeesToPaise(5000),
        percent: 25,
        locked: true,
        priority: 7,
        minimum: rupeesToPaise(5000),
        weekly: false,
      },
      {
        budgetId: 'b1',
        categoryId: 'cat-groceries',
        amount: rupeesToPaise(3000),
        percent: 15,
        locked: false,
        priority: 2,
        minimum: rupeesToPaise(2000),
        weekly: true,
      },
      {
        budgetId: 'b1',
        categoryId: 'cat-family',
        amount: rupeesToPaise(5000),
        percent: 25,
        locked: false,
        priority: 6,
        minimum: rupeesToPaise(5000),
        weekly: false,
      },
      {
        budgetId: 'b1',
        categoryId: 'cat-transport',
        amount: rupeesToPaise(2000),
        percent: 10,
        locked: false,
        priority: 3,
        minimum: rupeesToPaise(1000),
        weekly: true,
      },
      {
        budgetId: 'b1',
        categoryId: 'cat-entertainment',
        amount: rupeesToPaise(1000),
        percent: 5,
        locked: false,
        priority: 1,
        minimum: 0,
        weekly: true,
      },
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
      {
        budgetId: 'b1',
        categoryId: 'cat-buffer',
        amount: rupeesToPaise(1000),
        percent: 5,
        locked: false,
        priority: 5,
        minimum: rupeesToPaise(1000),
        weekly: false,
      },
    ];

    const result = generateAdjustmentProposal({
      allocations,
      targetCategoryId: 'cat-family',
      increaseAmount: rupeesToPaise(5000),
      useCarryForward: false,
      availableCarryForward: rupeesToPaise(4000),
    });

    const byCat = Object.fromEntries(result.items.map((i) => [i.categoryId, i.newAmount]));
    expect(byCat['cat-rent']).toBe(rupeesToPaise(5000));
    expect(byCat['cat-groceries']).toBe(rupeesToPaise(2000));
    expect(byCat['cat-family']).toBe(rupeesToPaise(10000));
    expect(byCat['cat-transport']).toBe(rupeesToPaise(1000));
    expect(byCat['cat-entertainment']).toBe(0);
    expect(byCat['cat-savings']).toBe(rupeesToPaise(1000));
    expect(byCat['cat-buffer']).toBe(rupeesToPaise(1000));

    expect(result.totalBefore).toBe(rupeesToPaise(20000));
    expect(result.totalAfter).toBe(rupeesToPaise(20000));
    expect(result.carryForwardUsed).toBe(0);
    expect(result.shortfall).toBe(0);
  });

  it('reports shortfall when increase exceeds reducible room and carry-forward is separate', () => {
    const allocations: Allocation[] = [
      {
        budgetId: 'b1',
        categoryId: 'cat-rent',
        amount: rupeesToPaise(5000),
        percent: 50,
        locked: true,
        priority: 1,
        minimum: rupeesToPaise(5000),
        weekly: false,
      },
      {
        budgetId: 'b1',
        categoryId: 'cat-groceries',
        amount: rupeesToPaise(5000),
        percent: 50,
        locked: false,
        priority: 2,
        minimum: rupeesToPaise(4000),
        weekly: true,
      },
    ];

    const withoutCf = generateAdjustmentProposal({
      allocations,
      targetCategoryId: 'cat-family',
      increaseAmount: rupeesToPaise(3000),
      useCarryForward: false,
      availableCarryForward: rupeesToPaise(4000),
    });
    expect(withoutCf.absorbedFromCategories).toBe(rupeesToPaise(1000));
    expect(withoutCf.carryForwardUsed).toBe(0);
    expect(withoutCf.shortfall).toBe(rupeesToPaise(2000));

    const withCf = generateAdjustmentProposal({
      allocations,
      targetCategoryId: 'cat-family',
      increaseAmount: rupeesToPaise(3000),
      useCarryForward: true,
      availableCarryForward: rupeesToPaise(4000),
    });
    expect(withCf.carryForwardUsed).toBe(rupeesToPaise(2000));
    expect(withCf.shortfall).toBe(0);
  });
});
