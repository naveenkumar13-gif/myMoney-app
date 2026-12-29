import { describe, expect, it } from 'vitest';
import { summarizeBudgetPeriod } from '@/lib/engine/periods';
import { rupeesToPaise } from '@/lib/money';
import type { Account, Transaction } from '@/types/models';

const mainAcc: Account = {
  id: 'acc-main',
  name: 'Main',
  type: 'spending',
  openingBalance: 0,
};

const savingsAcc: Account = {
  id: 'acc-savings',
  name: 'Savings',
  type: 'savings',
  openingBalance: 0,
};

describe('period carry-forward and effective salary', () => {
  it('carries forward a 4,000 closing balance plus 20,000 planned salary = 24,000 available in the next period', () => {
    const txs: Transaction[] = [
      {
        id: 'tx-sal-1',
        accountId: 'acc-main',
        categoryId: 'cat-salary',
        type: 'income',
        amount: rupeesToPaise(20000),
        date: '2026-11-01',
        description: 'Nov salary',
        paymentMethod: 'Bank',
        source: 'Employer',
      },
      {
        id: 'tx-exp-1',
        accountId: 'acc-main',
        categoryId: 'cat-rent',
        type: 'expense',
        amount: rupeesToPaise(16000),
        date: '2026-11-05',
        description: 'Nov expenses',
        paymentMethod: 'UPI',
        source: '',
      },
    ];

    const nov = summarizeBudgetPeriod(
      '2026-11-01',
      '2026-11-30',
      [mainAcc, savingsAcc],
      txs,
      rupeesToPaise(20000),
      '2026-11-01'
    );
    expect(nov.closingBalance).toBe(rupeesToPaise(4000));

    const dec = summarizeBudgetPeriod(
      '2026-12-01',
      '2026-12-31',
      [mainAcc, savingsAcc],
      txs,
      rupeesToPaise(20000),
      '2026-11-01'
    );
    expect(dec.openingBalance).toBe(rupeesToPaise(4000));
    expect(dec.spendableOpeningBalance).toBe(rupeesToPaise(4000));
    expect(dec.availableWithCarryForward).toBe(rupeesToPaise(24000));

    // Editing an old transaction in Nov updates Dec's opening & available balances
    const editedTxs = txs.map((t) =>
      t.id === 'tx-exp-1' ? { ...t, amount: rupeesToPaise(17500) } : t
    );
    const decAfterEdit = summarizeBudgetPeriod(
      '2026-12-01',
      '2026-12-31',
      [mainAcc, savingsAcc],
      editedTxs,
      rupeesToPaise(20000),
      '2026-11-01'
    );
    expect(decAfterEdit.openingBalance).toBe(rupeesToPaise(2500));
    expect(decAfterEdit.availableWithCarryForward).toBe(rupeesToPaise(22500));
  });

  it('uses actual salary received once recorded, even if different from planned salary', () => {
    const txs: Transaction[] = [
      {
        id: 'tx-sal-actual',
        accountId: 'acc-main',
        categoryId: 'cat-salary',
        type: 'income',
        amount: rupeesToPaise(18500),
        date: '2026-12-05', // late and different amount
        description: 'Dec salary',
        paymentMethod: 'Bank',
        source: 'Employer',
      },
    ];

    const dec = summarizeBudgetPeriod(
      '2026-12-01',
      '2026-12-31',
      [mainAcc, savingsAcc],
      txs,
      rupeesToPaise(20000),
      '2026-12-01'
    );
    expect(dec.hasReceivedSalary).toBe(true);
    expect(dec.actualSalaryReceived).toBe(rupeesToPaise(18500));
    expect(dec.effectiveSalary).toBe(rupeesToPaise(18500));
    expect(dec.availableWithCarryForward).toBe(rupeesToPaise(18500));
  });
});
