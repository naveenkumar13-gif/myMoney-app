import { describe, expect, it } from 'vitest';
import {
  createInitialLedgerData,
  DEFAULT_ACCOUNTS,
  DEFAULT_CATEGORIES,
  DEFAULT_TEMPLATE,
} from '@/lib/defaults';
import { rupeesToPaise } from '@/lib/money';

describe('default seeds', () => {
  it('starts with Main (spending) and Savings (savings) accounts', () => {
    expect(DEFAULT_ACCOUNTS).toHaveLength(2);
    expect(DEFAULT_ACCOUNTS[0]).toMatchObject({ name: 'Main', type: 'spending', openingBalance: 0 });
    expect(DEFAULT_ACCOUNTS[1]).toMatchObject({ name: 'Savings', type: 'savings', openingBalance: 0 });
  });

  it('uses Food and groceries, Transportation, Savings, Buffer, Salary, and Other income', () => {
    const names = DEFAULT_CATEGORIES.map((c) => c.name);
    expect(names).toContain('Food and groceries');
    expect(names).toContain('Transportation');
    expect(names).toContain('Savings');
    expect(names).toContain('Buffer');
    expect(names).toContain('Salary');
    expect(names).toContain('Other income');
    expect(names).not.toContain('Groceries');
    expect(names).not.toContain('Transport');
  });

  it('default template allocates 100% of ₹20,000 salary', () => {
    const totalPercent = DEFAULT_TEMPLATE.reduce((sum, item) => sum + item.percent, 0);
    const totalAmount = DEFAULT_TEMPLATE.reduce((sum, item) => sum + item.amount, 0);
    expect(totalPercent).toBe(100);
    expect(totalAmount).toBe(rupeesToPaise(20000));
  });

  it('creates initial ledger data with schemaVersion 2 and trackingStartDate', () => {
    const data = createInitialLedgerData();
    expect(data.schemaVersion).toBe(2);
    expect(data.settings.currency).toBe('INR');
    expect(data.settings.trackingStartDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data.transactions).toEqual([]);
  });
});
