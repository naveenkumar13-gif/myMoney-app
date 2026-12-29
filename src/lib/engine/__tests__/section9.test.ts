import { describe, expect, it } from 'vitest';
import { createInitialLedgerData } from '@/lib/defaults';
import { generateAdjustmentProposal } from '@/lib/engine/adjustment';
import { calculateWeeklyLimitsForCategory } from '@/lib/engine/budget';
import {
  buildCategoryBreakdown,
  buildDashboardAlerts,
  buildMonthlyChartSeries,
  isBackupReminderDue,
} from '@/lib/engine/dashboard';
import { calculateBalances } from '@/lib/engine/ledger';
import { summarizeBudgetPeriod } from '@/lib/engine/periods';
import { rupeesToPaise } from '@/lib/money';
import { exportBackupJson, parseAndValidateBackup } from '@/lib/storage/backup';
import { LocalStorageRepository } from '@/lib/storage/localStorageRepository';
import { useLedgerStore } from '@/store/ledgerStore';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('Section 9 Version 1 acceptance checks', () => {
  it('1. Records income and expenses and computes correct balances', () => {
    const data = createInitialLedgerData();
    data.settings.trackingStartDate = '2026-11-01';
    data.accounts[0].openingBalance = rupeesToPaise(4000);
    data.transactions = [
      {
        id: 't1',
        accountId: 'acc-main',
        categoryId: 'cat-salary',
        type: 'income',
        amount: rupeesToPaise(20000),
        date: '2026-11-01',
        description: 'Salary',
        paymentMethod: 'Bank',
        source: 'Employer',
      },
      {
        id: 't2',
        accountId: 'acc-main',
        categoryId: 'cat-rent',
        type: 'expense',
        amount: rupeesToPaise(5000),
        date: '2026-11-02',
        description: 'Rent',
        paymentMethod: 'UPI',
        source: '',
      },
    ];

    const bal = calculateBalances(
      data.accounts,
      data.transactions,
      data.settings.trackingStartDate
    );
    expect(bal.totalBalance).toBe(rupeesToPaise(19000));
    expect(bal.spendableBalance).toBe(rupeesToPaise(19000));
  });

  it('2. Creates/changes a budget and calculates weekly limits', () => {
    const data = createInitialLedgerData();
    const groceries = data.categories.find((c) => c.id === 'cat-groceries');
    const weeks = calculateWeeklyLimitsForCategory(
      rupeesToPaise(3000),
      groceries,
      'cat-groceries',
      [],
      data.accounts,
      '2026-11-01',
      '2026-11-30',
      '2026-11-01'
    );
    expect(weeks[0].limit).toBe(rupeesToPaise(700));
  });

  it('3. Carries previous month closing balance forward to next month', () => {
    const data = createInitialLedgerData();
    data.settings.trackingStartDate = '2026-11-01';
    data.transactions = [
      {
        id: 't1',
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
        id: 't2',
        accountId: 'acc-main',
        categoryId: 'cat-rent',
        type: 'expense',
        amount: rupeesToPaise(16000),
        date: '2026-11-10',
        description: 'Nov spend',
        paymentMethod: 'UPI',
        source: '',
      },
    ];

    const dec = summarizeBudgetPeriod(
      '2026-12-01',
      '2026-12-31',
      data.accounts,
      data.transactions,
      data.settings.salaryAmount,
      data.settings.trackingStartDate
    );
    expect(dec.openingBalance).toBe(rupeesToPaise(4000));
    expect(dec.availableWithCarryForward).toBe(rupeesToPaise(24000));
  });

  it('4. Produces a proposal for an unexpected expense that can be approved or rejected', () => {
    const initial = createInitialLedgerData();
    const mem = createMemoryStorage();
    const repo = new LocalStorageRepository('s9-test', mem);
    useLedgerStore.setState({
      data: initial,
      isHydrated: true,
      storageError: null,
      repository: repo,
    });

    useLedgerStore.getState().saveBudget({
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

    const state = useLedgerStore.getState();
    const budget = state.data.budgets[0];
    const allocs = state.data.allocations.filter((a) => a.budgetId === budget.id);
    const prop = generateAdjustmentProposal({
      allocations: allocs,
      targetCategoryId: 'cat-family',
      increaseAmount: rupeesToPaise(2000),
    });

    useLedgerStore.getState().createProposal({
      budgetId: budget.id,
      reason: 'Unexpected family need',
      items: prop.items,
    });

    const propId = useLedgerStore.getState().data.proposals[0].id;
    expect(useLedgerStore.getState().approveProposal(propId)).toBe(true);
    expect(
      useLedgerStore.getState().data.allocations.find((a) => a.categoryId === 'cat-family')?.amount
    ).toBe(rupeesToPaise(7000));
  });

  it('5. Dashboard reports and alerts match transactions', () => {
    const data = createInitialLedgerData();
    data.settings.trackingStartDate = '2026-11-01';
    data.transactions = [
      {
        id: 't1',
        accountId: 'acc-main',
        categoryId: 'cat-salary',
        type: 'income',
        amount: rupeesToPaise(20000),
        date: '2026-11-01',
        description: 'Salary',
        paymentMethod: 'Bank',
        source: 'Employer',
      },
      {
        id: 't2',
        accountId: 'acc-main',
        categoryId: 'cat-groceries',
        type: 'expense',
        amount: rupeesToPaise(2500),
        date: '2026-11-04',
        description: 'Groceries',
        paymentMethod: 'UPI',
        source: '',
      },
    ];

    const series = buildMonthlyChartSeries(
      '2026-11-01',
      '2026-11-30',
      1,
      data.accounts,
      data.transactions,
      data.settings.salaryAmount
    );
    expect(series[0].income).toBe(20000);
    expect(series[0].expenses).toBe(2500);

    const breakdown = buildCategoryBreakdown(
      data.categories,
      data.transactions,
      '2026-11-01',
      '2026-11-30',
      '2026-11-01'
    );
    expect(breakdown).toHaveLength(1);
    expect(breakdown[0].paise).toBe(rupeesToPaise(2500));

    const alerts = buildDashboardAlerts({
      spendableBalance: rupeesToPaise(1500),
      activeBudget: undefined,
      allocations: [],
      categories: data.categories,
      transactions: data.transactions,
      accounts: data.accounts,
      proposals: [],
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
    });
    expect(alerts.some((a) => a.kind === 'low_balance')).toBe(true);
  });

  it('6. Survives reload via localStorage and supports JSON backup export/restore + 7-day reminder', () => {
    const mem = createMemoryStorage();
    const repo = new LocalStorageRepository('s9-reload', mem);
    const data = createInitialLedgerData();
    data.accounts[0].openingBalance = rupeesToPaise(4000);

    expect(repo.save(data)).toEqual({ ok: true, data: undefined });
    const reloaded = repo.load();
    expect(reloaded).toEqual({ ok: true, data });

    const json = exportBackupJson(data);
    const restored = parseAndValidateBackup(json);
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.data.accounts[0].openingBalance).toBe(rupeesToPaise(4000));
    }

    const now = Date.parse('2026-12-29T00:00:00.000Z');
    expect(isBackupReminderDue(undefined, now)).toBe(true);
    expect(isBackupReminderDue('2026-12-25T00:00:00.000Z', now)).toBe(false);
    expect(isBackupReminderDue('2026-12-21T00:00:00.000Z', now)).toBe(true);
  });
});
