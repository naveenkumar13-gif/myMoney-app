import type {
  Account,
  Allocation,
  Category,
  Paise,
  Transaction,
} from '@/types/models';

export type AllocationStatus = 'Within budget' | 'Approaching limit' | 'Exceeded';

export interface BudgetPeriod {
  periodStart: string;
  periodEnd: string;
}

export interface BudgetWeek {
  weekIndex: number;
  startDate: string;
  endDate: string;
  daysInWeek: number;
  daysLeftInMonth: number;
}

export interface WeeklyLimitSnapshot extends BudgetWeek {
  remainingAtWeekStart: Paise;
  limit: Paise;
  spent: Paise;
  remaining: Paise;
}

export interface AllocationEvaluation {
  allocation: Allocation;
  category: Category | undefined;
  allocated: Paise;
  spent: Paise;
  remaining: Paise;
  percentUsed: number;
  status: AllocationStatus;
}

function parseIsoParts(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { year: y, month: m, day: d };
}

function formatIsoParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function daysInMonth(year: number, month1to12: number): number {
  return new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
}

export function clampSalaryDay(year: number, month1to12: number, salaryDay: number): number {
  return Math.min(Math.max(1, salaryDay), daysInMonth(year, month1to12));
}

export function addDays(isoDate: string, deltaDays: number): string {
  const { year, month, day } = parseIsoParts(isoDate);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatIsoParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function diffDaysInclusive(startIso: string, endIso: string): number {
  const s = parseIsoParts(startIso);
  const e = parseIsoParts(endIso);
  const msPerDay = 86_400_000;
  const sUtc = Date.UTC(s.year, s.month - 1, s.day);
  const eUtc = Date.UTC(e.year, e.month - 1, e.day);
  return Math.floor((eUtc - sUtc) / msPerDay) + 1;
}

/**
 * Computes the budget month [periodStart, periodEnd] containing referenceDate.
 * Runs from salaryDay to the day before the next salaryDay (clamped to month end).
 */
export function getBudgetPeriodForDate(
  referenceDate: string,
  salaryDay: number
): BudgetPeriod {
  const { year, month } = parseIsoParts(referenceDate);
  const currentSalaryDay = clampSalaryDay(year, month, salaryDay);
  const currentSalaryIso = formatIsoParts(year, month, currentSalaryDay);

  if (referenceDate >= currentSalaryIso) {
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    const nextSalaryDay = clampSalaryDay(nextYear, nextMonth, salaryDay);
    const nextSalaryIso = formatIsoParts(nextYear, nextMonth, nextSalaryDay);
    return {
      periodStart: currentSalaryIso,
      periodEnd: addDays(nextSalaryIso, -1),
    };
  }

  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const prevSalaryDay = clampSalaryDay(prevYear, prevMonth, salaryDay);
  const prevSalaryIso = formatIsoParts(prevYear, prevMonth, prevSalaryDay);
  return {
    periodStart: prevSalaryIso,
    periodEnd: addDays(currentSalaryIso, -1),
  };
}

/**
 * Allocates totalPaise across items by percentage using the Largest Remainder Method
 * so integer paise never get lost or created.
 */
export function allocateByPercentage(
  totalPaise: Paise,
  items: Array<{ categoryId: string; percent: number; priority?: number }>
): Record<string, Paise> {
  const result: Record<string, Paise> = {};
  if (items.length === 0) return result;

  const totalPercent = items.reduce((sum, item) => sum + item.percent, 0);
  const targetTotal = Math.round((totalPaise * totalPercent) / 100);

  const entries = items.map((item, index) => {
    const exact = (totalPaise * item.percent) / 100;
    const floored = Math.floor(exact);
    return {
      categoryId: item.categoryId,
      floored,
      remainder: exact - floored,
      priority: item.priority ?? index,
      index,
    };
  });

  let currentSum = entries.reduce((sum, e) => sum + e.floored, 0);
  let paiseToDistribute = targetTotal - currentSum;

  const sortedForRemainder = [...entries].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.index - b.index;
  });

  for (const entry of entries) {
    result[entry.categoryId] = entry.floored;
  }

  let idx = 0;
  while (paiseToDistribute > 0 && sortedForRemainder.length > 0) {
    const target = sortedForRemainder[idx % sortedForRemainder.length];
    result[target.categoryId] += 1;
    paiseToDistribute -= 1;
    currentSum += 1;
    idx += 1;
  }

  return result;
}

/**
 * Calculates spent/progress for a category within [startDate, endDate].
 * Transfers into savings accounts count as progress on the Savings budget.
 */
export function calculateCategorySpent(
  category: Category | undefined,
  categoryId: string,
  transactions: Transaction[],
  accounts: Account[],
  startDate: string,
  endDate: string,
  trackingStartDate?: string
): Paise {
  const savingsAccountIds = new Set(
    accounts.filter((a) => a.type === 'savings').map((a) => a.id)
  );

  let total = 0;
  for (const tx of transactions) {
    if (tx.date < startDate || tx.date > endDate) continue;
    if (trackingStartDate && tx.date < trackingStartDate) continue;

    if (category?.type === 'savings') {
      if (tx.type === 'transferIn' && savingsAccountIds.has(tx.accountId)) {
        total += tx.amount;
      }
    } else if (tx.type === 'expense' && tx.categoryId === categoryId) {
      total += tx.amount;
    }
  }
  return total;
}

export function getBudgetStatus(allocated: Paise, spent: Paise): AllocationStatus {
  if (spent > allocated) return 'Exceeded';
  if (allocated > 0 && spent * 100 >= allocated * 80) return 'Approaching limit';
  return 'Within budget';
}

export function evaluateBudgetAllocations(
  allocations: Allocation[],
  categories: Category[],
  transactions: Transaction[],
  accounts: Account[],
  periodStart: string,
  periodEnd: string,
  trackingStartDate?: string
): {
  items: AllocationEvaluation[];
  totalAllocated: Paise;
  totalSpent: Paise;
  totalRemaining: Paise;
} {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  let totalAllocated = 0;
  let totalSpent = 0;

  const items: AllocationEvaluation[] = allocations.map((allocation) => {
    const category = categoryById.get(allocation.categoryId);
    const spent = calculateCategorySpent(
      category,
      allocation.categoryId,
      transactions,
      accounts,
      periodStart,
      periodEnd,
      trackingStartDate
    );
    const remaining = allocation.amount - spent;
    const percentUsed =
      allocation.amount > 0
        ? Math.round((spent / allocation.amount) * 1000) / 10
        : spent > 0
          ? 100
          : 0;

    totalAllocated += allocation.amount;
    totalSpent += spent;

    return {
      allocation,
      category,
      allocated: allocation.amount,
      spent,
      remaining,
      percentUsed,
      status: getBudgetStatus(allocation.amount, spent),
    };
  });

  return {
    items,
    totalAllocated,
    totalSpent,
    totalRemaining: totalAllocated - totalSpent,
  };
}

/**
 * Splits a budget month into 7-day blocks starting at periodStart.
 */
export function getBudgetWeeks(periodStart: string, periodEnd: string): BudgetWeek[] {
  const weeks: BudgetWeek[] = [];
  let cursor = periodStart;
  let weekIndex = 1;

  while (cursor <= periodEnd) {
    const candidateEnd = addDays(cursor, 6);
    const endDate = candidateEnd <= periodEnd ? candidateEnd : periodEnd;
    const daysInWeek = diffDaysInclusive(cursor, endDate);
    const daysLeftInMonth = diffDaysInclusive(cursor, periodEnd);

    weeks.push({
      weekIndex,
      startDate: cursor,
      endDate,
      daysInWeek,
      daysLeftInMonth,
    });

    cursor = addDays(endDate, 1);
    weekIndex += 1;
  }

  return weeks;
}

/**
 * Computes weekly limits for a category using:
 * limit = remaining category amount * days in this week / days left in the month
 * evaluated at the start of each 7-day block.
 */
export function calculateWeeklyLimitsForCategory(
  allocated: Paise,
  category: Category | undefined,
  categoryId: string,
  transactions: Transaction[],
  accounts: Account[],
  periodStart: string,
  periodEnd: string,
  trackingStartDate?: string
): WeeklyLimitSnapshot[] {
  const weeks = getBudgetWeeks(periodStart, periodEnd);

  return weeks.map((week) => {
    const spentBeforeWeek =
      week.startDate > periodStart
        ? calculateCategorySpent(
            category,
            categoryId,
            transactions,
            accounts,
            periodStart,
            addDays(week.startDate, -1),
            trackingStartDate
          )
        : 0;

    const remainingAtWeekStart = allocated - spentBeforeWeek;
    const limit = Math.round(
      (remainingAtWeekStart * week.daysInWeek) / week.daysLeftInMonth
    );
    const spent = calculateCategorySpent(
      category,
      categoryId,
      transactions,
      accounts,
      week.startDate,
      week.endDate,
      trackingStartDate
    );

    return {
      ...week,
      remainingAtWeekStart,
      limit,
      spent,
      remaining: limit - spent,
    };
  });
}

export function validateBudgetTotal(
  allocations: Array<{ amount: Paise }>,
  availableFunds: Paise
): { valid: boolean; totalAllocated: Paise; availableFunds: Paise; excess: Paise } {
  const totalAllocated = allocations.reduce((sum, a) => sum + a.amount, 0);
  const excess = Math.max(0, totalAllocated - availableFunds);
  return {
    valid: totalAllocated <= availableFunds,
    totalAllocated,
    availableFunds,
    excess,
  };
}
