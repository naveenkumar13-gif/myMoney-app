import { describe, expect, it } from 'vitest';
import { createInitialLedgerData } from '@/lib/defaults';
import { LocalStorageRepository } from '@/lib/storage/localStorageRepository';

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('LocalStorageRepository', () => {
  it('returns null when storage is empty', () => {
    const repo = new LocalStorageRepository('test-key', createMemoryStorage());
    expect(repo.load()).toEqual({ ok: true, data: null });
  });

  it('saves and loads valid LedgerData', () => {
    const mem = createMemoryStorage();
    const repo = new LocalStorageRepository('test-key', mem);
    const initial = createInitialLedgerData();

    expect(repo.save(initial)).toEqual({ ok: true, data: undefined });
    expect(repo.load()).toEqual({ ok: true, data: initial });
  });

  it('returns PARSE_ERROR and never overwrites corrupted JSON', () => {
    const corrupted = '{corrupted json';
    const mem = createMemoryStorage({ 'test-key': corrupted });
    const repo = new LocalStorageRepository('test-key', mem);

    const res = repo.load();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('PARSE_ERROR');
    }
    expect(mem.getItem('test-key')).toBe(corrupted);
  });

  it('returns VALIDATION_ERROR and never overwrites invalid schema data', () => {
    const invalid = JSON.stringify({ schemaVersion: 1, broken: true });
    const mem = createMemoryStorage({ 'test-key': invalid });
    const repo = new LocalStorageRepository('test-key', mem);

    const res = repo.load();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('VALIDATION_ERROR');
    }
    expect(mem.getItem('test-key')).toBe(invalid);
  });

  it('surfaces QUOTA_EXCEEDED when storage throws QuotaExceededError', () => {
    const mem = createMemoryStorage();
    mem.setItem = () => {
      const err = new Error('Storage full');
      err.name = 'QuotaExceededError';
      throw err;
    };
    const repo = new LocalStorageRepository('test-key', mem);
    const res = repo.save(createInitialLedgerData());

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('QUOTA_EXCEEDED');
    }
  });
});
