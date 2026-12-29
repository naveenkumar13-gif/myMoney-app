import type { Allocation, Paise, ProposalItem } from '@/types/models';

export interface AdjustmentResult {
  items: ProposalItem[];
  targetCategoryId: string;
  requestedIncrease: Paise;
  absorbedFromCategories: Paise;
  carryForwardUsed: Paise;
  shortfall: Paise;
  totalBefore: Paise;
  totalAfter: Paise;
}

/**
 * Generates a budget adjustment proposal when a category commitment increases:
 * 1. Never reduces locked categories.
 * 2. Increases the target category by increaseAmount.
 * 3. Reduces other unlocked categories in ascending priority order, not below their minimums.
 * 4. Keeps carry-forward money separate unless useCarryForward is true.
 * 5. Reports any remaining shortfall if it still does not fit.
 */
export function generateAdjustmentProposal(params: {
  allocations: Allocation[];
  targetCategoryId: string;
  increaseAmount: Paise;
  useCarryForward?: boolean;
  availableCarryForward?: Paise;
}): AdjustmentResult {
  const {
    allocations,
    targetCategoryId,
    increaseAmount,
    useCarryForward = false,
    availableCarryForward = 0,
  } = params;

  if (increaseAmount <= 0) {
    const total = allocations.reduce((s, a) => s + a.amount, 0);
    return {
      items: [],
      targetCategoryId,
      requestedIncrease: 0,
      absorbedFromCategories: 0,
      carryForwardUsed: 0,
      shortfall: 0,
      totalBefore: total,
      totalAfter: total,
    };
  }

  const totalBefore = allocations.reduce((s, a) => s + a.amount, 0);
  const newAmounts = new Map<string, Paise>(
    allocations.map((a) => [a.categoryId, a.amount])
  );

  const targetAlloc = allocations.find((a) => a.categoryId === targetCategoryId);
  const currentTargetAmount = targetAlloc?.amount ?? 0;
  newAmounts.set(targetCategoryId, currentTargetAmount + increaseAmount);

  let remainingNeeded = increaseAmount;
  let absorbedFromCategories = 0;

  // Sort reducible categories by ascending priority (1 = reduce first)
  const candidates = allocations
    .filter((a) => a.categoryId !== targetCategoryId && !a.locked)
    .sort((a, b) => a.priority - b.priority);

  for (const cat of candidates) {
    if (remainingNeeded <= 0) break;
    const reducible = Math.max(0, cat.amount - cat.minimum);
    if (reducible <= 0) continue;

    const cut = Math.min(reducible, remainingNeeded);
    newAmounts.set(cat.categoryId, cat.amount - cut);
    remainingNeeded -= cut;
    absorbedFromCategories += cut;
  }

  let carryForwardUsed = 0;
  if (remainingNeeded > 0 && useCarryForward && availableCarryForward > 0) {
    carryForwardUsed = Math.min(remainingNeeded, availableCarryForward);
    remainingNeeded -= carryForwardUsed;
  }

  const shortfall = remainingNeeded;

  const items: ProposalItem[] = allocations.map((a) => {
    const oldAmount = a.amount;
    const newAmount = newAmounts.get(a.categoryId) ?? oldAmount;
    return {
      categoryId: a.categoryId,
      oldAmount,
      newAmount,
      difference: newAmount - oldAmount,
    };
  });

  // Include target category if it wasn't in allocations yet
  if (!targetAlloc) {
    items.push({
      categoryId: targetCategoryId,
      oldAmount: 0,
      newAmount: increaseAmount,
      difference: increaseAmount,
    });
  }

  const totalAfter = items.reduce((s, item) => s + item.newAmount, 0);

  return {
    items,
    targetCategoryId,
    requestedIncrease: increaseAmount,
    absorbedFromCategories,
    carryForwardUsed,
    shortfall,
    totalBefore,
    totalAfter,
  };
}
