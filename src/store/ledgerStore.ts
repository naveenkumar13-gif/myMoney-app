'use client';

import { create } from 'zustand';
import type {
  Account,
  AccountType,
  Allocation,
  Budget,
  BudgetMethod,
  Category,
  CategoryType,
  ChangeLog,
  LedgerData,
  Paise,
  Proposal,
  ProposalItem,
  TemplateItem,
  Transaction,
} from '@/types/models';
import { createInitialLedgerData } from '@/lib/defaults';
import { defaultRepository } from '@/lib/storage/localStorageRepository';
import type { LedgerRepository } from '@/lib/storage/repository';

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeChangeLog(
  entity: string,
  entityId: string,
  action: ChangeLog['action'],
  before: unknown,
  after: unknown
): ChangeLog {
  return {
    id: makeId('log'),
    entity,
    entityId,
    action,
    before,
    after,
    date: new Date().toISOString(),
  };
}

export interface TransactionInput {
  accountId: string;
  categoryId: string;
  type: 'income' | 'expense';
  amount: Paise;
  date: string;
  description: string;
  paymentMethod: string;
  source: string;
}

export interface TransferInput {
  fromAccountId: string;
  toAccountId: string;
  amount: Paise;
  date: string;
  description: string;
  paymentMethod: string;
  categoryId?: string;
}

interface LedgerState {
  data: LedgerData;
  isHydrated: boolean;
  storageError: string | null;
  repository: LedgerRepository;
  hydrate: () => void;
  clearStorageError: () => void;
  updateTrackingStartDate: (date: string) => boolean;
  markBackupExported: (isoTimestamp?: string) => boolean;
  updateSalarySettings: (input: { salaryAmount: Paise; salaryDay: number }) => boolean;
  updateDefaultTemplate: (template: TemplateItem[]) => boolean;
  saveBudget: (input: {
    periodStart: string;
    periodEnd: string;
    method: BudgetMethod;
    allocations: Array<Omit<Allocation, 'budgetId'>>;
  }) => boolean;
  createProposal: (input: {
    budgetId: string;
    reason: string;
    items: ProposalItem[];
  }) => boolean;
  updateProposalItems: (proposalId: string, items: ProposalItem[]) => boolean;
  approveProposal: (proposalId: string) => boolean;
  rejectProposal: (proposalId: string) => boolean;
  addAccount: (name: string, type: AccountType, openingBalance: Paise) => boolean;
  updateAccount: (
    accountId: string,
    updates: { name: string; type: AccountType; openingBalance: Paise }
  ) => boolean;
  addCategory: (name: string, type: CategoryType) => boolean;
  toggleCategoryActive: (categoryId: string) => boolean;
  addTransaction: (input: TransactionInput) => boolean;
  updateTransaction: (txId: string, updates: TransactionInput) => boolean;
  addTransfer: (input: TransferInput) => boolean;
  updateTransfer: (txId: string, input: TransferInput) => boolean;
  deleteTransaction: (txId: string) => boolean;
  importBackupData: (incoming: LedgerData) => boolean;
}

export const useLedgerStore = create<LedgerState>((set, get) => ({
  data: createInitialLedgerData(),
  isHydrated: false,
  storageError: null,
  repository: defaultRepository,

  hydrate: () => {
    const { repository, isHydrated } = get();
    if (isHydrated) return;

    const result = repository.load();
    if (!result.ok) {
      // Do not overwrite unreadable data with empty/default data.
      set({ storageError: result.error, isHydrated: true });
      return;
    }

    if (result.data === null) {
      const initial = createInitialLedgerData();
      const saveResult = repository.save(initial);
      if (!saveResult.ok) {
        set({ storageError: saveResult.error, isHydrated: true });
        return;
      }
      set({ data: initial, isHydrated: true, storageError: null });
      return;
    }

    set({ data: result.data, isHydrated: true, storageError: null });
  },

  clearStorageError: () => set({ storageError: null }),

  updateTrackingStartDate: (date) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const { data, repository } = get();
    const before = data.settings.trackingStartDate;
    if (before === date) return true;

    const nextData: LedgerData = {
      ...data,
      settings: {
        ...data.settings,
        trackingStartDate: date,
      },
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Settings', 'trackingStartDate', 'update', before, date),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  markBackupExported: (isoTimestamp) => {
    const { data, repository } = get();
    const ts = isoTimestamp ?? new Date().toISOString();
    const nextData: LedgerData = {
      ...data,
      settings: {
        ...data.settings,
        lastBackupExportAt: ts,
      },
    };
    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  updateSalarySettings: ({ salaryAmount, salaryDay }) => {
    if (salaryAmount < 0 || !Number.isInteger(salaryAmount)) return false;
    if (salaryDay < 1 || salaryDay > 31 || !Number.isInteger(salaryDay)) return false;
    const { data, repository } = get();
    const before = {
      salaryAmount: data.settings.salaryAmount,
      salaryDay: data.settings.salaryDay,
    };
    const nextSettings = {
      ...data.settings,
      salaryAmount,
      salaryDay,
    };
    const nextData: LedgerData = {
      ...data,
      settings: nextSettings,
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Settings', 'salary', 'update', before, {
          salaryAmount,
          salaryDay,
        }),
      ],
    };
    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  updateDefaultTemplate: (template) => {
    const { data, repository } = get();
    const before = data.settings.defaultTemplate;
    const nextData: LedgerData = {
      ...data,
      settings: {
        ...data.settings,
        defaultTemplate: template.map((item) => ({ ...item })),
      },
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Settings', 'defaultTemplate', 'update', before, template),
      ],
    };
    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  saveBudget: ({ periodStart, periodEnd, method, allocations }) => {
    const { data, repository } = get();
    const existingBudget = data.budgets.find(
      (b) => b.periodStart === periodStart && b.periodEnd === periodEnd
    );

    const budgetId = existingBudget ? existingBudget.id : makeId('budget');
    const nextBudget: Budget = existingBudget
      ? { ...existingBudget, method }
      : {
          id: budgetId,
          periodStart,
          periodEnd,
          status: 'active',
          method,
        };

    const nextAllocationsForBudget: Allocation[] = allocations.map((a) => ({
      ...a,
      budgetId,
    }));

    const otherBudgets = data.budgets.filter((b) => b.id !== budgetId);
    const otherAllocations = data.allocations.filter((a) => a.budgetId !== budgetId);

    const nextData: LedgerData = {
      ...data,
      budgets: [...otherBudgets, nextBudget],
      allocations: [...otherAllocations, ...nextAllocationsForBudget],
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog(
          'Budget',
          budgetId,
          existingBudget ? 'update' : 'create',
          existingBudget ?? null,
          { budget: nextBudget, allocations: nextAllocationsForBudget }
        ),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  createProposal: ({ budgetId, reason, items }) => {
    const { data, repository } = get();
    const proposal: Proposal = {
      id: makeId('prop'),
      budgetId,
      reason: reason.trim(),
      items,
      status: 'pending',
    };
    const nextData: LedgerData = {
      ...data,
      proposals: [...data.proposals, proposal],
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Proposal', proposal.id, 'create', null, proposal),
      ],
    };
    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  updateProposalItems: (proposalId, items) => {
    const { data, repository } = get();
    const existing = data.proposals.find((p) => p.id === proposalId);
    if (!existing || existing.status !== 'pending') return false;

    const updated: Proposal = { ...existing, items };
    const nextData: LedgerData = {
      ...data,
      proposals: data.proposals.map((p) => (p.id === proposalId ? updated : p)),
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Proposal', proposalId, 'update', existing, updated),
      ],
    };
    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  approveProposal: (proposalId) => {
    const { data, repository } = get();
    const proposal = data.proposals.find((p) => p.id === proposalId);
    if (!proposal || proposal.status !== 'pending') return false;

    const itemByCat = new Map(proposal.items.map((item) => [item.categoryId, item]));
    const existingBudgetAllocs = data.allocations.filter(
      (a) => a.budgetId === proposal.budgetId
    );
    const existingCatIds = new Set(existingBudgetAllocs.map((a) => a.categoryId));

    const updatedBudgetAllocs: Allocation[] = existingBudgetAllocs.map((alloc) => {
      const item = itemByCat.get(alloc.categoryId);
      if (!item) return alloc;
      return { ...alloc, amount: item.newAmount };
    });

    // Add any new category introduced by the proposal
    for (const item of proposal.items) {
      if (!existingCatIds.has(item.categoryId) && item.newAmount > 0) {
        updatedBudgetAllocs.push({
          budgetId: proposal.budgetId,
          categoryId: item.categoryId,
          amount: item.newAmount,
          percent: 0,
          locked: false,
          priority: 10,
          minimum: 0,
          weekly: false,
        });
      }
    }

    const otherAllocs = data.allocations.filter(
      (a) => a.budgetId !== proposal.budgetId
    );
    const approvedProposal: Proposal = {
      ...proposal,
      status: 'approved',
      approvedAt: new Date().toISOString(),
    };

    // Approval never creates transactions.
    const nextData: LedgerData = {
      ...data,
      allocations: [...otherAllocs, ...updatedBudgetAllocs],
      proposals: data.proposals.map((p) =>
        p.id === proposalId ? approvedProposal : p
      ),
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog(
          'Proposal',
          proposalId,
          'approve',
          { proposal, allocations: existingBudgetAllocs },
          { proposal: approvedProposal, allocations: updatedBudgetAllocs }
        ),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  rejectProposal: (proposalId) => {
    const { data, repository } = get();
    const proposal = data.proposals.find((p) => p.id === proposalId);
    if (!proposal || proposal.status !== 'pending') return false;

    const rejectedProposal: Proposal = {
      ...proposal,
      status: 'rejected',
    };

    const nextData: LedgerData = {
      ...data,
      proposals: data.proposals.map((p) =>
        p.id === proposalId ? rejectedProposal : p
      ),
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Proposal', proposalId, 'reject', proposal, rejectedProposal),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  addAccount: (name, type, openingBalance) => {
    const { data, repository } = get();
    const trimmed = name.trim();
    if (!trimmed) return false;

    const newAccount: Account = {
      id: makeId('acc'),
      name: trimmed,
      type,
      openingBalance,
    };

    const nextData: LedgerData = {
      ...data,
      accounts: [...data.accounts, newAccount],
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Account', newAccount.id, 'create', null, newAccount),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  updateAccount: (accountId, updates) => {
    const { data, repository } = get();
    const existing = data.accounts.find((a) => a.id === accountId);
    if (!existing) return false;
    const trimmed = updates.name.trim();
    if (!trimmed) return false;

    const updated: Account = {
      ...existing,
      name: trimmed,
      type: updates.type,
      openingBalance: updates.openingBalance,
    };

    const nextData: LedgerData = {
      ...data,
      accounts: data.accounts.map((a) => (a.id === accountId ? updated : a)),
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Account', accountId, 'update', existing, updated),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  addCategory: (name, type) => {
    const { data, repository } = get();
    const trimmed = name.trim();
    if (!trimmed) return false;

    const newCategory: Category = {
      id: makeId('cat'),
      name: trimmed,
      type,
      isDefault: false,
      isActive: true,
    };

    const nextData: LedgerData = {
      ...data,
      categories: [...data.categories, newCategory],
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Category', newCategory.id, 'create', null, newCategory),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  toggleCategoryActive: (categoryId) => {
    const { data, repository } = get();
    const existing = data.categories.find((c) => c.id === categoryId);
    if (!existing) return false;

    const updated: Category = {
      ...existing,
      isActive: !existing.isActive,
    };

    const nextData: LedgerData = {
      ...data,
      categories: data.categories.map((c) => (c.id === categoryId ? updated : c)),
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Category', categoryId, 'update', existing, updated),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  addTransaction: (input) => {
    if (input.amount <= 0) return false;
    const { data, repository } = get();
    const tx: Transaction = {
      id: makeId('tx'),
      accountId: input.accountId,
      categoryId: input.categoryId,
      type: input.type,
      amount: input.amount,
      date: input.date,
      description: input.description.trim(),
      paymentMethod: input.paymentMethod.trim(),
      source: input.source.trim(),
    };

    const nextData: LedgerData = {
      ...data,
      transactions: [...data.transactions, tx],
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Transaction', tx.id, 'create', null, tx),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  updateTransaction: (txId, updates) => {
    if (updates.amount <= 0) return false;
    const { data, repository } = get();
    const existing = data.transactions.find((t) => t.id === txId);
    if (!existing) return false;

    const updated: Transaction = {
      ...existing,
      accountId: updates.accountId,
      categoryId: updates.categoryId,
      type: updates.type,
      amount: updates.amount,
      date: updates.date,
      description: updates.description.trim(),
      paymentMethod: updates.paymentMethod.trim(),
      source: updates.source.trim(),
    };

    const nextData: LedgerData = {
      ...data,
      transactions: data.transactions.map((t) => (t.id === txId ? updated : t)),
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Transaction', txId, 'update', existing, updated),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  addTransfer: (input) => {
    if (input.amount <= 0 || input.fromAccountId === input.toAccountId) return false;
    const { data, repository } = get();

    const outId = makeId('tx');
    const inId = makeId('tx');
    const categoryId = input.categoryId || 'cat-savings';

    const outTx: Transaction = {
      id: outId,
      accountId: input.fromAccountId,
      categoryId,
      type: 'transferOut',
      amount: input.amount,
      date: input.date,
      description: input.description.trim(),
      paymentMethod: input.paymentMethod.trim(),
      source: '',
      linkedTransferId: inId,
    };

    const inTx: Transaction = {
      id: inId,
      accountId: input.toAccountId,
      categoryId,
      type: 'transferIn',
      amount: input.amount,
      date: input.date,
      description: input.description.trim(),
      paymentMethod: input.paymentMethod.trim(),
      source: '',
      linkedTransferId: outId,
    };

    const nextData: LedgerData = {
      ...data,
      transactions: [...data.transactions, outTx, inTx],
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Transfer', outId, 'create', null, { outTx, inTx }),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  updateTransfer: (txId, input) => {
    if (input.amount <= 0 || input.fromAccountId === input.toAccountId) return false;
    const { data, repository } = get();
    const existing = data.transactions.find((t) => t.id === txId);
    if (!existing || !existing.linkedTransferId) return false;

    const partner = data.transactions.find((t) => t.id === existing.linkedTransferId);
    if (!partner) return false;

    const outTx = existing.type === 'transferOut' ? existing : partner;
    const inTx = existing.type === 'transferIn' ? existing : partner;
    const categoryId = input.categoryId || outTx.categoryId || 'cat-savings';

    const nextOut: Transaction = {
      ...outTx,
      accountId: input.fromAccountId,
      categoryId,
      amount: input.amount,
      date: input.date,
      description: input.description.trim(),
      paymentMethod: input.paymentMethod.trim(),
    };

    const nextIn: Transaction = {
      ...inTx,
      accountId: input.toAccountId,
      categoryId,
      amount: input.amount,
      date: input.date,
      description: input.description.trim(),
      paymentMethod: input.paymentMethod.trim(),
    };

    const nextData: LedgerData = {
      ...data,
      transactions: data.transactions.map((t) => {
        if (t.id === nextOut.id) return nextOut;
        if (t.id === nextIn.id) return nextIn;
        return t;
      }),
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog('Transfer', outTx.id, 'update', { outTx, inTx }, { outTx: nextOut, inTx: nextIn }),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  deleteTransaction: (txId) => {
    const { data, repository } = get();
    const existing = data.transactions.find((t) => t.id === txId);
    if (!existing) return false;

    const idsToDelete = new Set<string>([txId]);
    let deletedPayload: unknown = existing;

    if (existing.linkedTransferId) {
      idsToDelete.add(existing.linkedTransferId);
      const partner = data.transactions.find((t) => t.id === existing.linkedTransferId);
      deletedPayload = { primary: existing, partner: partner ?? null };
    }

    const nextData: LedgerData = {
      ...data,
      transactions: data.transactions.filter((t) => !idsToDelete.has(t.id)),
      changeLogs: [
        ...data.changeLogs,
        makeChangeLog(
          existing.linkedTransferId ? 'Transfer' : 'Transaction',
          txId,
          'delete',
          deletedPayload,
          null
        ),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },

  importBackupData: (incoming) => {
    const { data, repository } = get();
    const nextData: LedgerData = {
      ...incoming,
      changeLogs: [
        ...incoming.changeLogs,
        makeChangeLog(
          'LedgerData',
          'backup-import',
          'import',
          {
            accounts: data.accounts.length,
            transactions: data.transactions.length,
            budgets: data.budgets.length,
          },
          {
            accounts: incoming.accounts.length,
            transactions: incoming.transactions.length,
            budgets: incoming.budgets.length,
          }
        ),
      ],
    };

    const saveResult = repository.save(nextData);
    if (!saveResult.ok) {
      set({ storageError: saveResult.error });
      return false;
    }
    set({ data: nextData, storageError: null });
    return true;
  },
}));
