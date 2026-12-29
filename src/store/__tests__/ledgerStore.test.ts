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
});
