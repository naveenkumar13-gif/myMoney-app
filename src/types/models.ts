export const SCHEMA_VERSION = 3;

/** Money is always stored as integer paise (1 INR = 100 paise). */
export type Paise = number;

export type AccountType = 'spending' | 'savings';

export type CategoryType = 'income' | 'expense' | 'savings';

export type TransactionType = 'income' | 'expense' | 'transferIn' | 'transferOut';

export type BudgetStatus = 'draft' | 'active' | 'closed';

export type BudgetMethod = 'percentage' | 'fixed';

export type ProposalStatus = 'pending' | 'approved' | 'rejected';

export type ChangeAction = 'create' | 'update' | 'delete' | 'approve' | 'reject' | 'import';

export interface TemplateItem {
  categoryId: string;
  percent: number;
  amount: Paise;
  locked: boolean;
  priority: number;
  minimum: Paise;
  weekly: boolean;
}

export interface Settings {
  salaryAmount: Paise;
  salaryDay: number; // 1..31
  trackingStartDate: string; // YYYY-MM-DD
  currency: 'INR';
  defaultTemplate: TemplateItem[];
  lastBackupExportAt?: string; // ISO 8601 timestamp
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  openingBalance: Paise;
}

export interface Category {
  id: string;
  name: string;
  type: CategoryType;
  isDefault: boolean;
  isActive: boolean;
}

export interface Transaction {
  id: string;
  accountId: string;
  categoryId: string;
  type: TransactionType;
  amount: Paise;
  date: string; // YYYY-MM-DD
  description: string;
  paymentMethod: string;
  source: string;
  linkedTransferId?: string;
}

export interface Budget {
  id: string;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  status: BudgetStatus;
  method: BudgetMethod;
}

export interface Allocation {
  budgetId: string;
  categoryId: string;
  amount: Paise;
  percent: number;
  locked: boolean;
  priority: number;
  minimum: Paise;
  weekly: boolean;
}

export interface ProposalItem {
  categoryId: string;
  oldAmount: Paise;
  newAmount: Paise;
  difference: Paise;
}

export interface Proposal {
  id: string;
  budgetId: string;
  reason: string;
  items: ProposalItem[];
  status: ProposalStatus;
  approvedAt?: string;
}

export interface ChangeLog {
  id: string;
  entity: string;
  entityId: string;
  action: ChangeAction;
  before: unknown;
  after: unknown;
  date: string; // ISO 8601 timestamp
}

export type CommitmentStatus = 'active' | 'settled' | 'released';

export interface FamilyCommitment {
  id: string;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  plannedAmount: Paise;
  notes: string;
  status: CommitmentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface FamilyPayment {
  id: string;
  commitmentId: string;
  transactionId: string;
  amount: Paise;
  paidAt: string; // YYYY-MM-DD
}

export interface LedgerData {
  schemaVersion: number;
  settings: Settings;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  allocations: Allocation[];
  proposals: Proposal[];
  familyCommitments: FamilyCommitment[];
  familyPayments: FamilyPayment[];
  changeLogs: ChangeLog[];
}
