import { beforeEach, describe, expect, it } from 'vitest';
import { createInitialLedgerData } from '@/lib/defaults';
import {
  calculateFamilySummary,
  calculatePeriodFinancialOverview,
  rebalanceAllocationsForCapacity,
} from '@/lib/engine/family';
import { calculateBalances } from '@/lib/engine/ledger';
import { summarizeBudgetPeriod } from '@/lib/engine/periods';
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

describe('Revised PRD Section 12 Acceptance Criteria (Scenarios A–E)', () => {
  beforeEach(() => {
    const initial = createInitialLedgerData();
    initial.settings.trackingStartDate = '2026-12-01';
    initial.settings.salaryDay = 1;
    initial.settings.salaryAmount = rupeesToPaise(20000);
    useLedgerStore.setState({
      data: initial,
      isHydrated: true,
      storageError: null,
      repository: createMemoryRepo(initial),
    });
  });

  it('Scenario A: Monthly income 20,000 + planned family 10,000 -> personal capacity 10,000, actual balance stays 20,000', () => {
    useLedgerStore.getState().addTransaction({
      accountId: 'acc-main',
      categoryId: 'cat-salary',
      type: 'income',
      amount: rupeesToPaise(20000),
      date: '2026-12-01',
      description: 'Salary',
      paymentMethod: 'Bank',
      source: 'Employer',
    });

    const res = useLedgerStore.getState().saveFamilyCommitment({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      plannedAmount: rupeesToPaise(10000),
      notes: 'Monthly support',
    });
    expect(res.ok).toBe(true);

    const state = useLedgerStore.getState().data;
    const balances = calculateBalances(
      state.accounts,
      state.transactions,
      state.settings.trackingStartDate
    );
    const period = summarizeBudgetPeriod(
      '2026-12-01',
      '2026-12-31',
      state.accounts,
      state.transactions,
      state.settings.salaryAmount,
      state.settings.trackingStartDate
    );
    const family = calculateFamilySummary(
      state.familyCommitments[0],
      state.familyPayments,
      state.transactions,
      '2026-12-01',
      '2026-12-31',
      state.settings.trackingStartDate
    );
    const overview = calculatePeriodFinancialOverview({
      availableFunds: period.availableWithCarryForward,
      familySummary: family,
      transactions: state.transactions,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      trackingStartDate: state.settings.trackingStartDate,
    });

    expect(balances.totalBalance).toBe(rupeesToPaise(20000));
    expect(overview.availableFunds).toBe(rupeesToPaise(20000));
    expect(overview.personalBudgetCapacity).toBe(rupeesToPaise(10000));
  });

  it('Scenario B & C: Partial family payment 5,000 + personal expenses 4,000 -> closing 11,000, personal remaining 6,000, family remaining 5,000', () => {
    useLedgerStore.getState().addTransaction({
      accountId: 'acc-main',
      categoryId: 'cat-salary',
      type: 'income',
      amount: rupeesToPaise(20000),
      date: '2026-12-01',
      description: 'Salary',
      paymentMethod: 'Bank',
      source: 'Employer',
    });
    useLedgerStore.getState().saveFamilyCommitment({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      plannedAmount: rupeesToPaise(10000),
      notes: '',
    });

    const commitmentId = useLedgerStore.getState().data.familyCommitments[0].id;
    useLedgerStore.getState().recordFamilyPayment({
      commitmentId,
      accountId: 'acc-main',
      amount: rupeesToPaise(5000),
      date: '2026-12-05',
      description: 'First payment',
      paymentMethod: 'UPI',
    });

    // Scenario B check
    let state = useLedgerStore.getState().data;
    let family = calculateFamilySummary(
      state.familyCommitments[0],
      state.familyPayments,
      state.transactions,
      '2026-12-01',
      '2026-12-31',
      state.settings.trackingStartDate
    );
    const bal = calculateBalances(
      state.accounts,
      state.transactions,
      state.settings.trackingStartDate
    );
    expect(family.paidAmount).toBe(rupeesToPaise(5000));
    expect(family.remainingCommitment).toBe(rupeesToPaise(5000));
    expect(bal.totalBalance).toBe(rupeesToPaise(15000));

    // Scenario C: personal expenses 4,000
    useLedgerStore.getState().addTransaction({
      accountId: 'acc-main',
      categoryId: 'cat-groceries',
      type: 'expense',
      amount: rupeesToPaise(4000),
      date: '2026-12-10',
      description: 'Personal expenses',
      paymentMethod: 'UPI',
      source: '',
    });

    state = useLedgerStore.getState().data;
    family = calculateFamilySummary(
      state.familyCommitments[0],
      state.familyPayments,
      state.transactions,
      '2026-12-01',
      '2026-12-31',
      state.settings.trackingStartDate
    );
    const period = summarizeBudgetPeriod(
      '2026-12-01',
      '2026-12-31',
      state.accounts,
      state.transactions,
      state.settings.salaryAmount,
      state.settings.trackingStartDate
    );
    const overview = calculatePeriodFinancialOverview({
      availableFunds: period.availableWithCarryForward,
      familySummary: family,
      transactions: state.transactions,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      trackingStartDate: state.settings.trackingStartDate,
    });

    expect(period.closingBalance).toBe(rupeesToPaise(11000));
    expect(overview.personalBudgetCapacity - overview.personalExpenses).toBe(
      rupeesToPaise(6000)
    );
    expect(overview.remainingFamilyCommitment).toBe(rupeesToPaise(5000));
  });

  it('Scenario D & E: Increasing commitment to 12,000 generates rebalancing proposal (requires approval) and unpaid commitment carries without reducing actual closing balance', () => {
    useLedgerStore.getState().addTransaction({
      accountId: 'acc-main',
      categoryId: 'cat-salary',
      type: 'income',
      amount: rupeesToPaise(20000),
      date: '2026-12-01',
      description: 'Salary',
      paymentMethod: 'Bank',
      source: 'Employer',
    });
    useLedgerStore.getState().saveFamilyCommitment({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      plannedAmount: rupeesToPaise(10000),
      notes: '',
    });
    useLedgerStore.getState().saveBudget({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      method: 'fixed',
      allocations: [
        {
          categoryId: 'cat-rent',
          amount: rupeesToPaise(4000),
          percent: 40,
          locked: true,
          priority: 5,
          minimum: rupeesToPaise(4000),
          weekly: false,
        },
        {
          categoryId: 'cat-groceries',
          amount: rupeesToPaise(3000),
          percent: 30,
          locked: false,
          priority: 2,
          minimum: rupeesToPaise(2000),
          weekly: true,
        },
        {
          categoryId: 'cat-entertainment',
          amount: rupeesToPaise(3000),
          percent: 30,
          locked: false,
          priority: 1,
          minimum: 0,
          weekly: true,
        },
      ],
    });

    // Increase family commitment to 12,000 -> personal capacity drops to 8,000
    const updated = useLedgerStore.getState().saveFamilyCommitment({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      plannedAmount: rupeesToPaise(12000),
      notes: 'Increased',
    });
    expect(updated.ok).toBe(true);
    expect(updated.proposalCreated).toBe(true);

    let state = useLedgerStore.getState().data;
    expect(state.proposals).toHaveLength(1);
    expect(state.proposals[0].status).toBe('pending');
    // Active budget not silently overwritten yet
    expect(
      state.allocations.find((a) => a.categoryId === 'cat-entertainment')?.amount
    ).toBe(rupeesToPaise(3000));
    // Actual balance unchanged
    expect(
      calculateBalances(
        state.accounts,
        state.transactions,
        state.settings.trackingStartDate
      ).totalBalance
    ).toBe(rupeesToPaise(20000));

    // Approve proposal -> Entertainment reduced from 3,000 to 1,000, Rent locked at 4,000
    expect(useLedgerStore.getState().approveProposal(state.proposals[0].id)).toBe(true);
    state = useLedgerStore.getState().data;
    expect(
      state.allocations.find((a) => a.categoryId === 'cat-entertainment')?.amount
    ).toBe(rupeesToPaise(1000));
    expect(
      state.allocations.find((a) => a.categoryId === 'cat-rent')?.amount
    ).toBe(rupeesToPaise(4000));

    // Scenario E: Next month (Jan 2027) carries forward actual closing balance (20,000), not reduced by unpaid commitment
    const jan = summarizeBudgetPeriod(
      '2027-01-01',
      '2027-01-31',
      state.accounts,
      state.transactions,
      state.settings.salaryAmount,
      state.settings.trackingStartDate
    );
    expect(jan.openingBalance).toBe(rupeesToPaise(20000));

    // Direct engine check
    const rebalanced = rebalanceAllocationsForCapacity({
      allocations: state.allocations,
      newCapacity: rupeesToPaise(8000),
    });
    expect(rebalanced.totalAfter).toBe(rupeesToPaise(8000));
  });
});
