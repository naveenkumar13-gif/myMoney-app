'use client';

import { create } from 'zustand';
import type {
  Account,
  AccountType,
  Category,
  CategoryType,
  ChangeLog,
  LedgerData,
  Paise,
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

interface LedgerState {
  data: LedgerData;
  isHydrated: boolean;
  storageError: string | null;
  repository: LedgerRepository;
  hydrate: () => void;
  clearStorageError: () => void;
  addAccount: (name: string, type: AccountType, openingBalance: Paise) => boolean;
  updateAccount: (
    accountId: string,
    updates: { name: string; type: AccountType; openingBalance: Paise }
  ) => boolean;
  addCategory: (name: string, type: CategoryType) => boolean;
  toggleCategoryActive: (categoryId: string) => boolean;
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
