import type { Account, Paise, Transaction, TransactionType } from '@/types/models';

export interface LedgerBalances {
  accountBalances: Record<string, Paise>;
  totalOpeningBalance: Paise;
  totalIncome: Paise;
  totalExpenses: Paise;
  totalBalance: Paise;
  savingsBalance: Paise;
  spendableBalance: Paise;
}

export interface PeriodTotals {
  income: Paise;
  expenses: Paise;
  net: Paise;
  savingsTransferredIn: Paise;
}

export interface TransactionFilters {
  startDate?: string;
  endDate?: string;
  categoryId?: string;
  accountId?: string;
  type?: TransactionType | 'transfer' | 'all';
  search?: string;
}

/**
 * Calculates the current balance of a single account from its opening balance and transactions.
 * Transactions dated before trackingStartDate are ignored so they don't alter opening balances.
 */
export function calculateAccountBalance(
  account: Account,
  transactions: Transaction[],
  trackingStartDate?: string
): Paise {
  let balance = account.openingBalance;
  for (const tx of transactions) {
    if (tx.accountId !== account.id) continue;
    if (trackingStartDate && tx.date < trackingStartDate) continue;
    switch (tx.type) {
      case 'income':
      case 'transferIn':
        balance += tx.amount;
        break;
      case 'expense':
      case 'transferOut':
        balance -= tx.amount;
        break;
    }
  }
  return balance;
}

/**
 * Calculates total balance, savings balance, and spendable balance across all accounts.
 * Transfers are never counted as income or expense.
 * Transactions dated before trackingStartDate are excluded from balance calculations.
 */
export function calculateBalances(
  accounts: Account[],
  transactions: Transaction[],
  trackingStartDate?: string
): LedgerBalances {
  const accountBalances: Record<string, Paise> = {};
  let totalOpeningBalance = 0;
  let savingsBalance = 0;

  for (const acc of accounts) {
    totalOpeningBalance += acc.openingBalance;
    const bal = calculateAccountBalance(acc, transactions, trackingStartDate);
    accountBalances[acc.id] = bal;
    if (acc.type === 'savings') {
      savingsBalance += bal;
    }
  }

  let totalIncome = 0;
  let totalExpenses = 0;
  for (const tx of transactions) {
    if (trackingStartDate && tx.date < trackingStartDate) continue;
    if (tx.type === 'income') {
      totalIncome += tx.amount;
    } else if (tx.type === 'expense') {
      totalExpenses += tx.amount;
    }
  }

  const totalBalance = totalOpeningBalance + totalIncome - totalExpenses;
  const spendableBalance = totalBalance - savingsBalance;

  return {
    accountBalances,
    totalOpeningBalance,
    totalIncome,
    totalExpenses,
    totalBalance,
    savingsBalance,
    spendableBalance,
  };
}

/**
 * Calculates income, expenses, net, and savings transfers for an optional date range (inclusive).
 */
export function calculatePeriodTotals(
  transactions: Transaction[],
  accounts: Account[],
  startDate?: string,
  endDate?: string
): PeriodTotals {
  const savingsAccountIds = new Set(
    accounts.filter((a) => a.type === 'savings').map((a) => a.id)
  );

  let income = 0;
  let expenses = 0;
  let savingsTransferredIn = 0;

  for (const tx of transactions) {
    if (startDate && tx.date < startDate) continue;
    if (endDate && tx.date > endDate) continue;

    if (tx.type === 'income') {
      income += tx.amount;
    } else if (tx.type === 'expense') {
      expenses += tx.amount;
    } else if (tx.type === 'transferIn' && savingsAccountIds.has(tx.accountId)) {
      savingsTransferredIn += tx.amount;
    }
  }

  return {
    income,
    expenses,
    net: income - expenses,
    savingsTransferredIn,
  };
}

/**
 * Returns true if a transaction date is earlier than the tracking start date.
 */
export function isBeforeTrackingStartDate(
  date: string,
  trackingStartDate: string
): boolean {
  if (!date || !trackingStartDate) return false;
  return date < trackingStartDate;
}

/**
 * Filters and sorts transactions (newest date first).
 */
export function filterTransactions(
  transactions: Transaction[],
  filters: TransactionFilters
): Transaction[] {
  const query = filters.search?.trim().toLowerCase() ?? '';

  return transactions
    .filter((tx) => {
      if (filters.startDate && tx.date < filters.startDate) return false;
      if (filters.endDate && tx.date > filters.endDate) return false;
      if (filters.categoryId && tx.categoryId !== filters.categoryId) return false;
      if (filters.accountId && tx.accountId !== filters.accountId) return false;

      if (filters.type && filters.type !== 'all') {
        if (filters.type === 'transfer') {
          if (tx.type !== 'transferIn' && tx.type !== 'transferOut') return false;
        } else if (tx.type !== filters.type) {
          return false;
        }
      }

      if (query) {
        const hay = `${tx.description} ${tx.source} ${tx.paymentMethod}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }

      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}
