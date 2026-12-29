import type { LedgerData } from '@/types/models';
import { validateLedgerData } from '@/lib/storage/backup';
import type { LedgerRepository, StorageResult } from '@/lib/storage/repository';

export const LEDGER_STORAGE_KEY = 'mymoney:ledger:v1';

export class LocalStorageRepository implements LedgerRepository {
  private readonly key: string;
  private readonly storageOverride?: Storage;

  constructor(key = LEDGER_STORAGE_KEY, storageOverride?: Storage) {
    this.key = key;
    this.storageOverride = storageOverride;
  }

  private getStorage(): Storage | null {
    if (this.storageOverride) {
      return this.storageOverride;
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    return null;
  }

  load(): StorageResult<LedgerData | null> {
    const storage = this.getStorage();
    if (!storage) {
      return {
        ok: false,
        code: 'STORAGE_ERROR',
        error: 'localStorage is not available in this environment.',
      };
    }

    let raw: string | null;
    try {
      raw = storage.getItem(this.key);
    } catch (err) {
      return {
        ok: false,
        code: 'STORAGE_ERROR',
        error: err instanceof Error ? err.message : 'Failed to read from localStorage.',
      };
    }

    if (raw === null) {
      return { ok: true, data: null };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // Never overwrite unreadable data with empty data.
      return {
        ok: false,
        code: 'PARSE_ERROR',
        error: 'Saved data in localStorage is corrupted (invalid JSON). Export or clear manually before continuing.',
      };
    }

    const validation = validateLedgerData(parsed);
    if (!validation.ok) {
      // Never overwrite invalid data with empty data.
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        error: `Saved data failed validation: ${validation.errors[0]}`,
      };
    }

    return { ok: true, data: validation.data };
  }

  save(data: LedgerData): StorageResult<void> {
    const storage = this.getStorage();
    if (!storage) {
      return {
        ok: false,
        code: 'STORAGE_ERROR',
        error: 'localStorage is not available in this environment.',
      };
    }

    const validation = validateLedgerData(data);
    if (!validation.ok) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        error: `Refusing to save invalid data: ${validation.errors[0]}`,
      };
    }

    try {
      storage.setItem(this.key, JSON.stringify(validation.data));
      return { ok: true, data: undefined };
    } catch (err) {
      const isQuota =
        err instanceof Error &&
        (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
      return {
        ok: false,
        code: isQuota ? 'QUOTA_EXCEEDED' : 'STORAGE_ERROR',
        error: err instanceof Error ? err.message : 'Failed to save to localStorage.',
      };
    }
  }

  clear(): StorageResult<void> {
    const storage = this.getStorage();
    if (!storage) {
      return {
        ok: false,
        code: 'STORAGE_ERROR',
        error: 'localStorage is not available in this environment.',
      };
    }

    try {
      storage.removeItem(this.key);
      return { ok: true, data: undefined };
    } catch (err) {
      return {
        ok: false,
        code: 'STORAGE_ERROR',
        error: err instanceof Error ? err.message : 'Failed to clear localStorage.',
      };
    }
  }
}

export const defaultRepository = new LocalStorageRepository();
