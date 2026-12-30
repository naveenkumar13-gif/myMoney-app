import type {
  Account,
  Allocation,
  Budget,
  Category,
  FamilyCommitment,
  FamilyPayment,
  Paise,
  Proposal,
  Transaction,
} from '@/types/models';
import {
  calculateWeeklyLimitsForCategory,
  evaluateBudgetAllocations,
  type WeeklyLimitSnapshot,
} from '@/lib/engine/budget';
import {
  calculateFamilySummary,
  calculatePeriodFinancialOverview,
} from '@/lib/engine/family';
import { paiseToRupees, rupeesToPaise } from '@/lib/money';
import { listBudgetPeriods, summarizeBudgetPeriod } from '@/lib/engine/periods';

export interface MonthlyChartPoint {
  label: string;
  periodStart: string;
  income: number; // rupees for Recharts
  expenses: number; // rupees for Recharts
  savings: number; // rupees for Recharts
}

export interface MonthlyMoneyFlowPoint {
  label: string;
  periodStart: string;
  income: number;
  personalExpenses: number;
  familySupport: number;
  incomePaise: Paise;
  personalExpensesPaise: Paise;
  familySupportPaise: Paise;
}

export interface PersonalExpenseCategoryItem {
  categoryId: string;
  name: string;
  paise: Paise;
  percent: number;
}

export interface CategoryBreakdownPoint {
  categoryId: string;
  name: string;
  amount: number; // rupees
  paise: Paise;
}

export interface BudgetUsePoint {
  name: string;
  allocated: number; // rupees
  spent: number; // rupees
}

export interface WeeklyWidgetItem {
  categoryId: string;
  categoryName: string;
  currentWeek: WeeklyLimitSnapshot;
  daysLeftInWeek: number;
}

export interface DashboardAlert {
  id: string;
  kind: 'near_limit' | 'unexpected_expense' | 'low_balance' | 'pending_proposal';
  severity: 'warning' | 'danger' | 'info';
  title: string;
  detail: string;
  href: string;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function isBackupReminderDue(
  lastBackupExportAt: string | undefined,
  nowMs: number
): boolean {
  if (!lastBackupExportAt) return true;
  const parsed = Date.parse(lastBackupExportAt);
  if (Number.isNaN(parsed)) return true;
  return nowMs - parsed >= SEVEN_DAYS_MS;
}

export function buildMonthlyChartSeries(
  trackingStartDate: string,
  endDate: string,
  salaryDay: number,
  accounts: Account[],
  transactions: Transaction[],
  plannedSalary: Paise
): MonthlyChartPoint[] {
  const periods = listBudgetPeriods(trackingStartDate, endDate, salaryDay);
  return periods.map((p) => {
    const s = summarizeBudgetPeriod(
      p.periodStart,
      p.periodEnd,
      accounts,
      transactions,
      plannedSalary,
      trackingStartDate
    );
    return {
      label: p.periodStart.slice(0, 7),
      periodStart: p.periodStart,
      income: paiseToRupees(s.income),
      expenses: paiseToRupees(s.expenses),
      savings: paiseToRupees(s.savingsClosingBalance),
    };
  });
}

export function buildCategoryBreakdown(
  categories: Category[],
  transactions: Transaction[],
  periodStart: string,
  periodEnd: string,
  trackingStartDate?: string
): CategoryBreakdownPoint[] {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const totals = new Map<string, Paise>();

  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    if (tx.date < periodStart || tx.date > periodEnd) continue;
    if (trackingStartDate && tx.date < trackingStartDate) continue;
    totals.set(tx.categoryId, (totals.get(tx.categoryId) ?? 0) + tx.amount);
  }

  return Array.from(totals.entries())
    .map(([categoryId, paise]) => ({
      categoryId,
      name: catById.get(categoryId)?.name ?? categoryId,
      amount: paiseToRupees(paise),
      paise,
    }))
    .sort((a, b) => b.paise - a.paise);
}

export function buildMonthlyMoneyFlowSeries(params: {
  trackingStartDate: string;
  endDate: string;
  salaryDay: number;
  accounts: Account[];
  transactions: Transaction[];
  familyCommitments: FamilyCommitment[];
  familyPayments: FamilyPayment[];
  plannedSalary: Paise;
}): MonthlyMoneyFlowPoint[] {
  const {
    trackingStartDate,
    endDate,
    salaryDay,
    accounts,
    transactions,
    familyCommitments,
    familyPayments,
    plannedSalary,
  } = params;

  const periods = listBudgetPeriods(trackingStartDate, endDate, salaryDay);
  return periods.map((p) => {
    const s = summarizeBudgetPeriod(
      p.periodStart,
      p.periodEnd,
      accounts,
      transactions,
      plannedSalary,
      trackingStartDate
    );
    const commitment = familyCommitments.find(
      (c) => c.periodStart === p.periodStart && c.periodEnd === p.periodEnd
    );
    const family = calculateFamilySummary(
      commitment,
      familyPayments,
      transactions,
      p.periodStart,
      p.periodEnd,
      trackingStartDate
    );
    const overview = calculatePeriodFinancialOverview({
      availableFunds: s.availableWithCarryForward,
      familySummary: family,
      transactions,
      periodStart: p.periodStart,
      periodEnd: p.periodEnd,
      trackingStartDate,
    });

    return {
      label: p.periodStart.slice(0, 7),
      periodStart: p.periodStart,
      income: paiseToRupees(s.income),
      personalExpenses: paiseToRupees(overview.personalExpenses),
      familySupport: paiseToRupees(overview.familyPaid),
      incomePaise: s.income,
      personalExpensesPaise: overview.personalExpenses,
      familySupportPaise: overview.familyPaid,
    };
  });
}

export function buildPersonalExpenseBreakdown(params: {
  categories: Category[];
  transactions: Transaction[];
  familyCommitments: FamilyCommitment[];
  familyPayments: FamilyPayment[];
  periodStart: string;
  periodEnd: string;
  trackingStartDate?: string;
}): { items: PersonalExpenseCategoryItem[]; totalPersonalPaise: Paise } {
  const {
    categories,
    transactions,
    familyCommitments,
    familyPayments,
    periodStart,
    periodEnd,
    trackingStartDate,
  } = params;

  const commitment = familyCommitments.find(
    (c) => c.periodStart === periodStart && c.periodEnd === periodEnd
  );
  const family = calculateFamilySummary(
    commitment,
    familyPayments,
    transactions,
    periodStart,
    periodEnd,
    trackingStartDate
  );
  const familyTxIds = new Set(family.paymentTransactions.map((t) => t.id));
  const catById = new Map(categories.map((c) => [c.id, c]));
  const totals = new Map<string, Paise>();
  let totalPersonalPaise = 0;

  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    if (tx.date < periodStart || tx.date > periodEnd) continue;
    if (trackingStartDate && tx.date < trackingStartDate) continue;
    if (familyTxIds.has(tx.id) || tx.categoryId === 'cat-family') continue;

    totals.set(tx.categoryId, (totals.get(tx.categoryId) ?? 0) + tx.amount);
    totalPersonalPaise += tx.amount;
  }

  const items: PersonalExpenseCategoryItem[] = Array.from(totals.entries())
    .map(([categoryId, paise]) => ({
      categoryId,
      name: catById.get(categoryId)?.name ?? categoryId,
      paise,
      percent:
        totalPersonalPaise > 0
          ? Math.round((paise / totalPersonalPaise) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.paise - a.paise);

  return { items, totalPersonalPaise };
}

export function buildBudgetUseSeries(
  allocations: Allocation[],
  categories: Category[],
  transactions: Transaction[],
  accounts: Account[],
  periodStart: string,
  periodEnd: string,
  trackingStartDate?: string
): BudgetUsePoint[] {
  const evalRes = evaluateBudgetAllocations(
    allocations.filter((a) => a.amount > 0),
    categories,
    transactions,
    accounts,
    periodStart,
    periodEnd,
    trackingStartDate
  );

  return evalRes.items.map((item) => ({
    name: item.category?.name ?? item.allocation.categoryId,
    allocated: paiseToRupees(item.allocated),
    spent: paiseToRupees(item.spent),
  }));
}

export function buildWeeklyWidgetItems(
  allocations: Allocation[],
  categories: Category[],
  transactions: Transaction[],
  accounts: Account[],
  periodStart: string,
  periodEnd: string,
  referenceDate: string,
  trackingStartDate?: string
): WeeklyWidgetItem[] {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const weeklyAllocs = allocations.filter((a) => a.weekly && a.amount > 0);
  const clampedRef =
    referenceDate < periodStart
      ? periodStart
      : referenceDate > periodEnd
        ? periodEnd
        : referenceDate;

  const items: WeeklyWidgetItem[] = [];
  for (const alloc of weeklyAllocs) {
    const category = catById.get(alloc.categoryId);
    const weeks = calculateWeeklyLimitsForCategory(
      alloc.amount,
      category,
      alloc.categoryId,
      transactions,
      accounts,
      periodStart,
      periodEnd,
      trackingStartDate
    );
    const currentWeek =
      weeks.find((w) => clampedRef >= w.startDate && clampedRef <= w.endDate) ??
      weeks[0];
    if (!currentWeek) continue;

    const endMs = Date.parse(`${currentWeek.endDate}T00:00:00Z`);
    const refMs = Date.parse(`${clampedRef}T00:00:00Z`);
    const daysLeftInWeek = Math.max(
      1,
      Math.floor((endMs - refMs) / 86_400_000) + 1
    );

    items.push({
      categoryId: alloc.categoryId,
      categoryName: category?.name ?? alloc.categoryId,
      currentWeek,
      daysLeftInWeek,
    });
  }

  return items;
}

export function buildDashboardAlerts(params: {
  spendableBalance: Paise;
  activeBudget: Budget | undefined;
  allocations: Allocation[];
  categories: Category[];
  transactions: Transaction[];
  accounts: Account[];
  proposals: Proposal[];
  periodStart: string;
  periodEnd: string;
  trackingStartDate?: string;
  lowBalanceThreshold?: Paise;
}): DashboardAlert[] {
  const {
    spendableBalance,
    activeBudget,
    allocations,
    categories,
    transactions,
    accounts,
    proposals,
    periodStart,
    periodEnd,
    trackingStartDate,
    lowBalanceThreshold = rupeesToPaise(2000),
  } = params;

  const alerts: DashboardAlert[] = [];

  if (spendableBalance < 0) {
    alerts.push({
      id: 'alert-negative-balance',
      kind: 'low_balance',
      severity: 'danger',
      title: 'Negative spendable balance',
      detail: `Your spendable balance is negative (${paiseToRupees(spendableBalance).toLocaleString('en-IN')}).`,
      href: '/transactions',
    });
  } else if (spendableBalance < lowBalanceThreshold) {
    alerts.push({
      id: 'alert-low-balance',
      kind: 'low_balance',
      severity: 'warning',
      title: 'Low spendable balance',
      detail: `Spendable balance is below ₹2,000.`,
      href: '/transactions',
    });
  }

  const pendingProposals = proposals.filter((p) => p.status === 'pending');
  if (pendingProposals.length > 0) {
    alerts.push({
      id: 'alert-pending-proposals',
      kind: 'pending_proposal',
      severity: 'info',
      title: `${pendingProposals.length} pending budget proposal${pendingProposals.length > 1 ? 's' : ''}`,
      detail: 'Review and approve or reject in Adjustments.',
      href: '/adjustments',
    });
  }

  if (activeBudget) {
    const budgetAllocs = allocations.filter((a) => a.budgetId === activeBudget.id);
    const evalRes = evaluateBudgetAllocations(
      budgetAllocs,
      categories,
      transactions,
      accounts,
      periodStart,
      periodEnd,
      trackingStartDate
    );

    for (const item of evalRes.items) {
      if (item.status === 'Exceeded') {
        alerts.push({
          id: `alert-exceeded-${item.allocation.categoryId}`,
          kind: 'unexpected_expense',
          severity: 'danger',
          title: `${item.category?.name ?? item.allocation.categoryId} exceeded`,
          detail: `${item.percentUsed}% of budget used.`,
          href: '/adjustments',
        });
      } else if (item.status === 'Approaching limit') {
        alerts.push({
          id: `alert-near-${item.allocation.categoryId}`,
          kind: 'near_limit',
          severity: 'warning',
          title: `${item.category?.name ?? item.allocation.categoryId} near limit`,
          detail: `${item.percentUsed}% of budget used.`,
          href: '/budget',
        });
      }
    }

    // Unbudgeted expenses in this period
    const budgetedIds = new Set(budgetAllocs.map((a) => a.categoryId));
    const breakdown = buildCategoryBreakdown(
      categories,
      transactions,
      periodStart,
      periodEnd,
      trackingStartDate
    );
    for (const b of breakdown) {
      if (!budgetedIds.has(b.categoryId) && b.paise > 0) {
        alerts.push({
          id: `alert-unbudgeted-${b.categoryId}`,
          kind: 'unexpected_expense',
          severity: 'warning',
          title: `Unbudgeted expense: ${b.name}`,
          detail: `Spent ₹${b.amount.toLocaleString('en-IN')} with no budget allocation.`,
          href: '/adjustments',
        });
      }
    }
  }

  return alerts;
}
