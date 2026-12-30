import {
  SCHEMA_VERSION,
  type Account,
  type Category,
  type LedgerData,
  type Settings,
  type TemplateItem,
} from '@/types/models';
import { rupeesToPaise } from '@/lib/money';

export const DEFAULT_ACCOUNTS: Account[] = [
  {
    id: 'acc-main',
    name: 'Main',
    type: 'spending',
    openingBalance: 0,
  },
  {
    id: 'acc-savings',
    name: 'Savings',
    type: 'savings',
    openingBalance: 0,
  },
];

export const DEFAULT_CATEGORIES: Category[] = [
  // Expense categories (Section 4.1 + Buffer)
  { id: 'cat-rent', name: 'Rent', type: 'expense', isDefault: true, isActive: true },
  { id: 'cat-groceries', name: 'Food and groceries', type: 'expense', isDefault: true, isActive: true },
  { id: 'cat-transport', name: 'Transportation', type: 'expense', isDefault: true, isActive: true },
  { id: 'cat-mobile', name: 'Mobile and internet', type: 'expense', isDefault: true, isActive: true },
  { id: 'cat-family', name: 'Family', type: 'expense', isDefault: true, isActive: true },
  { id: 'cat-entertainment', name: 'Entertainment', type: 'expense', isDefault: true, isActive: true },
  { id: 'cat-shopping', name: 'Shopping', type: 'expense', isDefault: true, isActive: true },
  { id: 'cat-healthcare', name: 'Healthcare', type: 'expense', isDefault: true, isActive: true },
  { id: 'cat-education', name: 'Education', type: 'expense', isDefault: true, isActive: true },
  { id: 'cat-buffer', name: 'Buffer', type: 'expense', isDefault: true, isActive: true },
  { id: 'cat-other', name: 'Other', type: 'expense', isDefault: true, isActive: true },
  // Savings category (transfers into savings accounts count toward this)
  { id: 'cat-savings', name: 'Savings', type: 'savings', isDefault: true, isActive: true },
  // Income categories
  { id: 'cat-salary', name: 'Salary', type: 'income', isDefault: true, isActive: true },
  { id: 'cat-other-income', name: 'Other income', type: 'income', isDefault: true, isActive: true },
];

/**
 * Default template for a ₹20,000 salary (Section 4.2 & 4.4 priority order).
 * Reduction priority order: Entertainment (1), Food and groceries (2),
 * Transportation (3), Savings (4), Buffer (5), Family (6), Rent (7, locked).
 */
export const DEFAULT_TEMPLATE: TemplateItem[] = [
  {
    categoryId: 'cat-rent',
    percent: 25,
    amount: rupeesToPaise(5000),
    locked: true,
    priority: 7,
    minimum: rupeesToPaise(5000),
    weekly: false,
  },
  {
    categoryId: 'cat-groceries',
    percent: 15,
    amount: rupeesToPaise(3000),
    locked: false,
    priority: 2,
    minimum: rupeesToPaise(2000),
    weekly: true,
  },
  {
    categoryId: 'cat-family',
    percent: 20,
    amount: rupeesToPaise(4000),
    locked: false,
    priority: 6,
    minimum: rupeesToPaise(4000),
    weekly: false,
  },
  {
    categoryId: 'cat-savings',
    percent: 15,
    amount: rupeesToPaise(3000),
    locked: false,
    priority: 4,
    minimum: rupeesToPaise(1000),
    weekly: false,
  },
  {
    categoryId: 'cat-transport',
    percent: 10,
    amount: rupeesToPaise(2000),
    locked: false,
    priority: 3,
    minimum: rupeesToPaise(1000),
    weekly: true,
  },
  {
    categoryId: 'cat-entertainment',
    percent: 5,
    amount: rupeesToPaise(1000),
    locked: false,
    priority: 1,
    minimum: 0,
    weekly: true,
  },
  {
    categoryId: 'cat-buffer',
    percent: 10,
    amount: rupeesToPaise(2000),
    locked: false,
    priority: 5,
    minimum: rupeesToPaise(1000),
    weekly: false,
  },
];

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const DEFAULT_SETTINGS: Settings = {
  salaryAmount: rupeesToPaise(20000),
  salaryDay: 1,
  trackingStartDate: getTodayIsoDate(),
  currency: 'INR',
  defaultTemplate: DEFAULT_TEMPLATE.map((item) => ({ ...item })),
};

export function createInitialLedgerData(): LedgerData {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: {
      ...DEFAULT_SETTINGS,
      trackingStartDate: getTodayIsoDate(),
      defaultTemplate: DEFAULT_SETTINGS.defaultTemplate.map((item) => ({ ...item })),
    },
    accounts: DEFAULT_ACCOUNTS.map((acc) => ({ ...acc })),
    categories: DEFAULT_CATEGORIES.map((cat) => ({ ...cat })),
    transactions: [],
    budgets: [],
    allocations: [],
    proposals: [],
    familyCommitments: [],
    familyPayments: [],
    changeLogs: [],
  };
}
