import { beforeEach, describe, expect, it } from 'vitest';
import { createInitialLedgerData } from '@/lib/defaults';
import { rupeesToPaise } from '@/lib/money';
import type { LedgerRepository } from '@/lib/storage/repository';
import { useLedgerStore } from '@/store/ledgerStore';
import type { LedgerData } from '@/types/models';

function createMemoryRepo(initial: LedgerData): LedgerRepository {
  let saved: LedgerData | null = initial;
  return {
    load: () => ({ ok: true, data: saved }),
    save: (data) => {
      saved = data;
      return { ok: true, data: undefined };
    },
    clear: () => {
      saved = null;
      return { ok: true, data: undefined };
    },
  };
}

describe('ledgerStore linked transfers', () => {
  beforeEach(() => {
    const initial = createInitialLedgerData();
    useLedgerStore.setState({
      data: initial,
      isHydrated: true,
      storageError: null,
      repository: createMemoryRepo(initial),
    });
  });

  it('creates two linked records on addTransfer, updates both on updateTransfer, and deletes both on deleteTransaction', () => {
    const store = useLedgerStore.getState();

    const added = store.addTransfer({
      fromAccountId: 'acc-main',
      toAccountId: 'acc-savings',
      amount: rupeesToPaise(3000),
      date: '2026-12-10',
      description: 'Monthly save',
      paymentMethod: 'Bank',
    });
    expect(added).toBe(true);

    let txs = useLedgerStore.getState().data.transactions;
    expect(txs).toHaveLength(2);
    const outTx = txs.find((t) => t.type === 'transferOut')!;
    const inTx = txs.find((t) => t.type === 'transferIn')!;
    expect(outTx.linkedTransferId).toBe(inTx.id);
    expect(inTx.linkedTransferId).toBe(outTx.id);
    expect(outTx.amount).toBe(rupeesToPaise(3000));
    expect(inTx.amount).toBe(rupeesToPaise(3000));

    // Edit via the transferIn side — both sides must update
    const updated = useLedgerStore.getState().updateTransfer(inTx.id, {
      fromAccountId: 'acc-main',
      toAccountId: 'acc-savings',
      amount: rupeesToPaise(4500),
      date: '2026-12-11',
      description: 'Updated save',
      paymentMethod: 'UPI',
    });
    expect(updated).toBe(true);

    txs = useLedgerStore.getState().data.transactions;
    expect(txs).toHaveLength(2);
    expect(txs.every((t) => t.amount === rupeesToPaise(4500))).toBe(true);
    expect(txs.every((t) => t.date === '2026-12-11')).toBe(true);
    expect(txs.every((t) => t.description === 'Updated save')).toBe(true);

    // Delete via one side — both sides must be deleted
    const deleted = useLedgerStore.getState().deleteTransaction(outTx.id);
    expect(deleted).toBe(true);
    expect(useLedgerStore.getState().data.transactions).toHaveLength(0);
  });

  it('rejecting a proposal changes nothing; approving updates allocations and creates zero transactions', () => {
    const store = useLedgerStore.getState();
    store.saveBudget({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      method: 'fixed',
      allocations: [
        {
          categoryId: 'cat-family',
          amount: rupeesToPaise(5000),
          percent: 50,
          locked: false,
          priority: 2,
          minimum: rupeesToPaise(5000),
          weekly: false,
        },
        {
          categoryId: 'cat-entertainment',
          amount: rupeesToPaise(5000),
          percent: 50,
          locked: false,
          priority: 1,
          minimum: 0,
          weekly: true,
        },
      ],
    });

    const budgetId = useLedgerStore.getState().data.budgets[0].id;

    // 1. Create and reject
    useLedgerStore.getState().createProposal({
      budgetId,
      reason: 'Reject test',
      items: [
        {
          categoryId: 'cat-family',
          oldAmount: rupeesToPaise(5000),
          newAmount: rupeesToPaise(7000),
          difference: rupeesToPaise(2000),
        },
        {
          categoryId: 'cat-entertainment',
          oldAmount: rupeesToPaise(5000),
          newAmount: rupeesToPaise(3000),
          difference: rupeesToPaise(-2000),
        },
      ],
    });

    const rejectedId = useLedgerStore.getState().data.proposals[0].id;
    expect(useLedgerStore.getState().rejectProposal(rejectedId)).toBe(true);
    expect(useLedgerStore.getState().data.proposals[0].status).toBe('rejected');
    expect(
      useLedgerStore.getState().data.allocations.find((a) => a.categoryId === 'cat-family')?.amount
    ).toBe(rupeesToPaise(5000));
    expect(useLedgerStore.getState().data.transactions).toHaveLength(0);

    // 2. Create and approve
    useLedgerStore.getState().createProposal({
      budgetId,
      reason: 'Approve test',
      items: [
        {
          categoryId: 'cat-family',
          oldAmount: rupeesToPaise(5000),
          newAmount: rupeesToPaise(7000),
          difference: rupeesToPaise(2000),
        },
        {
          categoryId: 'cat-entertainment',
          oldAmount: rupeesToPaise(5000),
          newAmount: rupeesToPaise(3000),
          difference: rupeesToPaise(-2000),
        },
      ],
    });

    const approvedId = useLedgerStore.getState().data.proposals[1].id;
    expect(useLedgerStore.getState().approveProposal(approvedId)).toBe(true);
    expect(useLedgerStore.getState().data.proposals[1].status).toBe('approved');
    expect(
      useLedgerStore.getState().data.allocations.find((a) => a.categoryId === 'cat-family')?.amount
    ).toBe(rupeesToPaise(7000));
    expect(
      useLedgerStore.getState().data.allocations.find((a) => a.categoryId === 'cat-entertainment')?.amount
    ).toBe(rupeesToPaise(3000));
    expect(useLedgerStore.getState().data.transactions).toHaveLength(0);
  });
});
