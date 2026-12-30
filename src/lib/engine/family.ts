import type {
  Allocation,
  FamilyCommitment,
  FamilyPayment,
  Paise,
  ProposalItem,
  Transaction,
} from '@/types/models';

export interface FamilySummary {
  commitment: FamilyCommitment | undefined;
  plannedAmount: Paise;
  paidAmount: Paise;
  remainingCommitment: Paise;
  paymentTransactions: Transaction[];
  isReleased: boolean;
}

export interface PeriodFinancialOverview {
  availableFunds: Paise;
  plannedFamilyCommitment: Paise;
  familyPaid: Paise;
  remainingFamilyCommitment: Paise;
  personalBudgetCapacity: Paise;
  personalExpenses: Paise;
  totalActualExpenses: Paise;
}

export interface CapacityRebalanceResult {
  items: ProposalItem[];
  totalBefore: Paise;
  totalAfter: Paise;
  shortfall: Paise;
  reason: string;
}

/**
 * Computes planned, paid, and remaining family commitment for a period.
 * Uses a Set of transaction IDs so the same payment is never counted twice.
 */
export function calculateFamilySummary(
  commitment: FamilyCommitment | undefined,
  familyPayments: FamilyPayment[],
  transactions: Transaction[],
  periodStart: string,
  periodEnd: string,
  trackingStartDate?: string
): FamilySummary {
  const isReleased = commitment?.status === 'released';
  const plannedAmount = isReleased ? 0 : (commitment?.plannedAmount ?? 0);

  const linkedTxIds = new Set(
    commitment
      ? familyPayments
          .filter((p) => p.commitmentId === commitment.id)
          .map((p) => p.transactionId)
      : []
  );

  const seenTxIds = new Set<string>();
  const paymentTransactions: Transaction[] = [];
  let paidAmount = 0;

  for (const tx of transactions) {
    if (trackingStartDate && tx.date < trackingStartDate) continue;
    if (tx.type !== 'expense') continue;

    const isLinked = linkedTxIds.has(tx.id);
    const isPeriodFamilyExpense =
      tx.categoryId === 'cat-family' &&
      tx.date >= periodStart &&
      tx.date <= periodEnd;

    if ((isLinked || isPeriodFamilyExpense) && !seenTxIds.has(tx.id)) {
      seenTxIds.add(tx.id);
      paymentTransactions.push(tx);
      paidAmount += tx.amount;
    }
  }

  paymentTransactions.sort((a, b) => b.date.localeCompare(a.date));

  return {
    commitment,
    plannedAmount,
    paidAmount,
    remainingCommitment: Math.max(0, plannedAmount - paidAmount),
    paymentTransactions,
    isReleased,
  };
}

/**
 * Computes the Revised PRD v2.0 period overview:
 * - Personal Budget Capacity = Available Funds - Planned Family Commitment
 * - Distinguishes family payments from personal expenses while including both in total actual expenses.
 */
export function calculatePeriodFinancialOverview(params: {
  availableFunds: Paise;
  familySummary: FamilySummary;
  transactions: Transaction[];
  periodStart: string;
  periodEnd: string;
  trackingStartDate?: string;
}): PeriodFinancialOverview {
  const {
    availableFunds,
    familySummary,
    transactions,
    periodStart,
    periodEnd,
    trackingStartDate,
  } = params;

  const familyTxIds = new Set(familySummary.paymentTransactions.map((t) => t.id));
  let personalExpenses = 0;

  for (const tx of transactions) {
    if (trackingStartDate && tx.date < trackingStartDate) continue;
    if (tx.type !== 'expense') continue;
    if (tx.date < periodStart || tx.date > periodEnd) continue;
    if (familyTxIds.has(tx.id)) continue;
    personalExpenses += tx.amount;
  }

  const personalBudgetCapacity = availableFunds - familySummary.plannedAmount;
  const totalActualExpenses = familySummary.paidAmount + personalExpenses;

  return {
    availableFunds,
    plannedFamilyCommitment: familySummary.plannedAmount,
    familyPaid: familySummary.paidAmount,
    remainingFamilyCommitment: familySummary.remainingCommitment,
    personalBudgetCapacity,
    personalExpenses,
    totalActualExpenses,
  };
}

/**
 * Generates a budget allocation rebalancing proposal when Personal Budget Capacity changes
 * (for example, when Planned Family Commitment increases or income changes).
 * Preserves locked categories and category minimums, reducing flexible categories by priority.
 */
export function rebalanceAllocationsForCapacity(params: {
  allocations: Allocation[];
  newCapacity: Paise;
  reason?: string;
}): CapacityRebalanceResult {
  const { allocations, newCapacity, reason } = params;
  const totalBefore = allocations.reduce((s, a) => s + a.amount, 0);

  if (newCapacity >= totalBefore || allocations.length === 0) {
    return {
      items: allocations.map((a) => ({
        categoryId: a.categoryId,
        oldAmount: a.amount,
        newAmount: a.amount,
        difference: 0,
      })),
      totalBefore,
      totalAfter: totalBefore,
      shortfall: 0,
      reason: reason ?? 'Personal budget capacity covers current allocations.',
    };
  }

  let reductionNeeded = totalBefore - newCapacity;
  const newAmounts = new Map<string, Paise>(
    allocations.map((a) => [a.categoryId, a.amount])
  );

  const candidates = allocations
    .filter((a) => !a.locked)
    .sort((a, b) => a.priority - b.priority);

  for (const cat of candidates) {
    if (reductionNeeded <= 0) break;
    const reducible = Math.max(0, cat.amount - cat.minimum);
    if (reducible <= 0) continue;

    const cut = Math.min(reducible, reductionNeeded);
    newAmounts.set(cat.categoryId, cat.amount - cut);
    reductionNeeded -= cut;
  }

  const items: ProposalItem[] = allocations.map((a) => {
    const newAmount = newAmounts.get(a.categoryId) ?? a.amount;
    return {
      categoryId: a.categoryId,
      oldAmount: a.amount,
      newAmount,
      difference: newAmount - a.amount,
    };
  });

  const totalAfter = items.reduce((s, i) => s + i.newAmount, 0);

  return {
    items,
    totalBefore,
    totalAfter,
    shortfall: reductionNeeded,
    reason:
      reason ??
      `Personal budget capacity changed to ${(newCapacity / 100).toLocaleString('en-IN')}.`,
  };
}
