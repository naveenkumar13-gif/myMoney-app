import type { Account, Paise, Transaction } from '@/types/models';
import { addDays, getBudgetPeriodForDate, type BudgetPeriod } from '@/lib/engine/budget';

export interface PeriodSummary extends BudgetPeriod {
  openingBalance: Paise;
  spendableOpeningBalance: Paise;
  savingsOpeningBalance: Paise;
  income: Paise;
  expenses: Paise;
  savingsTransfersIn: Paise;
  closingBalance: Paise;
  spendableClosingBalance: Paise;
  savingsClosingBalance: Paise;
  actualSalaryReceived: Paise;
  hasReceivedSalary: boolean;
  effectiveSalary: Paise;
  availableWithCarryForward: Paise;
}

/**
 * Generates an ordered list of budget periods from startDate through endDate (inclusive).
 */
export function listBudgetPeriods(
  startDate: string,
  endDate: string,
  salaryDay: number
): BudgetPeriod[] {
  if (!startDate || !endDate || startDate > endDate) return [];

  const periods: BudgetPeriod[] = [];
  let current = getBudgetPeriodForDate(startDate, salaryDay);
  periods.push(current);

  // Guard against infinite loops (max 240 months = 20 years)
  for (let i = 0; i < 240 && current.periodEnd < endDate; i++) {
    const nextStart = addDays(current.periodEnd, 1);
    current = getBudgetPeriodForDate(nextStart, salaryDay);
    periods.push(current);
  }

  return periods;
}

/**
 * Returns the effective salary for a budget period:
 * if actual Salary income transactions were recorded in [periodStart, periodEnd],
 * uses the actual received total; otherwise falls back to plannedSalary.
 */
export function getPeriodEffectiveSalary(
  periodStart: string,
  periodEnd: string,
  plannedSalary: Paise,
  transactions: Transaction[],
  trackingStartDate?: string
): { actualSalaryReceived: Paise; hasReceivedSalary: boolean; effectiveSalary: Paise } {
  let actualSalaryReceived = 0;
  let hasReceivedSalary = false;

  for (const tx of transactions) {
    if (tx.type !== 'income') continue;
    if (tx.categoryId !== 'cat-salary') continue;
    if (tx.date < periodStart || tx.date > periodEnd) continue;
    if (trackingStartDate && tx.date < trackingStartDate) continue;

    actualSalaryReceived += tx.amount;
    hasReceivedSalary = true;
  }

  return {
    actualSalaryReceived,
    hasReceivedSalary,
    effectiveSalary: hasReceivedSalary ? actualSalaryReceived : plannedSalary,
  };
}

/**
 * Computes opening, income, expenses, closing, and carry-forward balances for a budget period
 * directly from account opening balances and transactions.
 * Editing any past transaction automatically updates all later periods.
 */
export function summarizeBudgetPeriod(
  periodStart: string,
  periodEnd: string,
  accounts: Account[],
  transactions: Transaction[],
  plannedSalary: Paise,
  trackingStartDate?: string
): PeriodSummary {
  const savingsAccountIds = new Set(
    accounts.filter((a) => a.type === 'savings').map((a) => a.id)
  );

  let spendableOpeningBalance = 0;
  let savingsOpeningBalance = 0;

  for (const acc of accounts) {
    if (acc.type === 'savings') {
      savingsOpeningBalance += acc.openingBalance;
    } else {
      spendableOpeningBalance += acc.openingBalance;
    }
  }

  let income = 0;
  let expenses = 0;
  let savingsTransfersIn = 0;
  let spendableNetInPeriod = 0;
  let savingsNetInPeriod = 0;

  for (const tx of transactions) {
    if (trackingStartDate && tx.date < trackingStartDate) continue;
    const isSavingsAcc = savingsAccountIds.has(tx.accountId);

    if (tx.date < periodStart) {
      // Transactions before this period roll into this period's opening balance
      const delta =
        tx.type === 'income' || tx.type === 'transferIn' ? tx.amount : -tx.amount;
      if (isSavingsAcc) {
        savingsOpeningBalance += delta;
      } else {
        spendableOpeningBalance += delta;
      }
      continue;
    }

    if (tx.date > periodEnd) continue;

    if (tx.type === 'income') {
      income += tx.amount;
    } else if (tx.type === 'expense') {
      expenses += tx.amount;
    } else if (tx.type === 'transferIn' && isSavingsAcc) {
      savingsTransfersIn += tx.amount;
    }

    const delta =
      tx.type === 'income' || tx.type === 'transferIn' ? tx.amount : -tx.amount;
    if (isSavingsAcc) {
      savingsNetInPeriod += delta;
    } else {
      spendableNetInPeriod += delta;
    }
  }

  const openingBalance = spendableOpeningBalance + savingsOpeningBalance;
  const spendableClosingBalance = spendableOpeningBalance + spendableNetInPeriod;
  const savingsClosingBalance = savingsOpeningBalance + savingsNetInPeriod;
  const closingBalance = spendableClosingBalance + savingsClosingBalance;

  const { actualSalaryReceived, hasReceivedSalary, effectiveSalary } =
    getPeriodEffectiveSalary(
      periodStart,
      periodEnd,
      plannedSalary,
      transactions,
      trackingStartDate
    );

  // If salary is already recorded inside this period's income, don't double count it;
  // otherwise availableWithCarryForward = spendableOpeningBalance + plannedSalary.
  const availableWithCarryForward = hasReceivedSalary
    ? spendableOpeningBalance + income
    : spendableOpeningBalance + plannedSalary;

  return {
    periodStart,
    periodEnd,
    openingBalance,
    spendableOpeningBalance,
    savingsOpeningBalance,
    income,
    expenses,
    savingsTransfersIn,
    closingBalance,
    spendableClosingBalance,
    savingsClosingBalance,
    actualSalaryReceived,
    hasReceivedSalary,
    effectiveSalary,
    availableWithCarryForward,
  };
}
