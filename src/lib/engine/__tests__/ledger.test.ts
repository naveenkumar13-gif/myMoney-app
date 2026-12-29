import { describe, expect, it } from 'vitest';
import {
  calculateAccountBalance,
  calculateBalances,
  calculatePeriodTotals,
  filterTransactions,
  isBeforeTrackingStartDate,
} from '@/lib/engine/ledger';
import { rupeesToPaise } from '@/lib/money';
import type { Account, Transaction } from '@/types/models';

const mainAcc: Account = {
  id: 'acc-main',
  name: 'Main',
  type: 'spending',
  openingBalance: rupeesToPaise(4000),
};

const savingsAcc: Account = {
  id: 'acc-savings',
  name: 'Savings',
  type: 'savings',
  openingBalance: 0,
};

describe('ledger calculations', () => {
  it('computes opening 4,000 + salary 20,000 - expense 5,000 = 19,000, and after transfer 3,000 to Savings: total 19,000, spendable 16,000', () => {
    const baseTxs: Transaction[] = [
      {
        id: 'tx-1',
        accountId: 'acc-main',
        categoryId: 'cat-salary',
        type: 'income',
        amount: rupeesToPaise(20000),
        date: '2026-12-01',
        description: 'Monthly salary',
        paymentMethod: 'Bank',
        source: 'Employer',
      },
      {
        id: 'tx-2',
        accountId: 'acc-main',
        categoryId: 'cat-rent',
        type: 'expense',
        amount: rupeesToPaise(5000),
        date: '2026-12-02',
        description: 'Rent',
        paymentMethod: 'UPI',
        source: '',
      },
    ];

    const beforeTransfer = calculateBalances([mainAcc, savingsAcc], baseTxs);
    expect(beforeTransfer.totalBalance).toBe(rupeesToPaise(19000));
    expect(beforeTransfer.spendableBalance).toBe(rupeesToPaise(19000));
    expect(beforeTransfer.savingsBalance).toBe(0);

    const withTransfer: Transaction[] = [
      ...baseTxs,
      {
        id: 'tx-3-out',
        accountId: 'acc-main',
        categoryId: 'cat-savings',
        type: 'transferOut',
        amount: rupeesToPaise(3000),
        date: '2026-12-03',
        description: 'Move to Savings',
        paymentMethod: 'Bank',
        source: '',
        linkedTransferId: 'tx-3-in',
      },
      {
        id: 'tx-3-in',
        accountId: 'acc-savings',
        categoryId: 'cat-savings',
        type: 'transferIn',
        amount: rupeesToPaise(3000),
        date: '2026-12-03',
        description: 'Move to Savings',
        paymentMethod: 'Bank',
        source: '',
        linkedTransferId: 'tx-3-out',
      },
    ];

    const afterTransfer = calculateBalances([mainAcc, savingsAcc], withTransfer);
    expect(afterTransfer.totalBalance).toBe(rupeesToPaise(19000));
    expect(afterTransfer.spendableBalance).toBe(rupeesToPaise(16000));
    expect(afterTransfer.savingsBalance).toBe(rupeesToPaise(3000));
    expect(afterTransfer.accountBalances['acc-main']).toBe(rupeesToPaise(16000));
    expect(afterTransfer.accountBalances['acc-savings']).toBe(rupeesToPaise(3000));
  });

  it('handles negative balances accurately', () => {
    const txs: Transaction[] = [
      {
        id: 'tx-over',
        accountId: 'acc-main',
        categoryId: 'cat-other',
        type: 'expense',
        amount: rupeesToPaise(6000),
        date: '2026-12-05',
        description: 'Emergency',
        paymentMethod: 'UPI',
        source: '',
      },
    ];
    expect(calculateAccountBalance(mainAcc, txs)).toBe(rupeesToPaise(-2000));
    const res = calculateBalances([mainAcc, savingsAcc], txs);
    expect(res.totalBalance).toBe(rupeesToPaise(-2000));
    expect(res.spendableBalance).toBe(rupeesToPaise(-2000));
  });

  it('computes period totals excluding transfers from income and expenses', () => {
    const txs: Transaction[] = [
      {
        id: 'tx-1',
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
        id: 'tx-2',
        accountId: 'acc-main',
        categoryId: 'cat-groceries',
        type: 'expense',
        amount: rupeesToPaise(2500),
        date: '2026-12-10',
        description: 'Groceries',
        paymentMethod: 'UPI',
        source: '',
      },
      {
        id: 'tx-3-in',
        accountId: 'acc-savings',
        categoryId: 'cat-savings',
        type: 'transferIn',
        amount: rupeesToPaise(3000),
        date: '2026-12-15',
        description: 'Save',
        paymentMethod: 'Bank',
        source: '',
      },
    ];

    const totals = calculatePeriodTotals(txs, [mainAcc, savingsAcc], '2026-12-01', '2026-12-31');
    expect(totals).toEqual({
      income: rupeesToPaise(20000),
      expenses: rupeesToPaise(2500),
      net: rupeesToPaise(17500),
      savingsTransferredIn: rupeesToPaise(3000),
    });
  });

  it('detects dates before trackingStartDate', () => {
    expect(isBeforeTrackingStartDate('2026-11-30', '2026-12-01')).toBe(true);
    expect(isBeforeTrackingStartDate('2026-12-01', '2026-12-01')).toBe(false);
    expect(isBeforeTrackingStartDate('2026-12-02', '2026-12-01')).toBe(false);
  });

  it('ignores transactions dated before trackingStartDate in balances while keeping them in history', () => {
    const txs: Transaction[] = [
      {
        id: 'tx-pre',
        accountId: 'acc-main',
        categoryId: 'cat-groceries',
        type: 'expense',
        amount: rupeesToPaise(1500),
        date: '2026-11-25',
        description: 'Pre-start expense',
        paymentMethod: 'UPI',
        source: '',
      },
      {
        id: 'tx-post',
        accountId: 'acc-main',
        categoryId: 'cat-groceries',
        type: 'expense',
        amount: rupeesToPaise(500),
        date: '2026-12-02',
        description: 'Post-start expense',
        paymentMethod: 'UPI',
        source: '',
      },
    ];

    // History still includes both
    expect(filterTransactions(txs, {})).toHaveLength(2);

    // Balances ignore tx-pre when trackingStartDate is 2026-12-01
    const res = calculateBalances([mainAcc, savingsAcc], txs, '2026-12-01');
    expect(res.totalExpenses).toBe(rupeesToPaise(500));
    expect(res.totalBalance).toBe(rupeesToPaise(3500));
    expect(res.spendableBalance).toBe(rupeesToPaise(3500));
    expect(calculateAccountBalance(mainAcc, txs, '2026-12-01')).toBe(rupeesToPaise(3500));
  });

  it('filters transactions by date, type, category, and search query', () => {
    const txs: Transaction[] = [
      {
        id: '1',
        accountId: 'acc-main',
        categoryId: 'cat-groceries',
        type: 'expense',
        amount: 10000,
        date: '2026-12-01',
        description: 'BigBasket order',
        paymentMethod: 'UPI',
        source: '',
      },
      {
        id: '2',
        accountId: 'acc-main',
        categoryId: 'cat-savings',
        type: 'transferOut',
        amount: 300000,
        date: '2026-12-05',
        description: 'Savings transfer',
        paymentMethod: 'Bank',
        source: '',
        linkedTransferId: '3',
      },
    ];

    expect(filterTransactions(txs, { search: 'bigbasket' })).toHaveLength(1);
    expect(filterTransactions(txs, { type: 'transfer' })).toHaveLength(1);
    expect(filterTransactions(txs, { startDate: '2026-12-02' })).toHaveLength(1);
  });
});
