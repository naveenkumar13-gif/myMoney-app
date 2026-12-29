import type { LedgerData } from '@/types/models';

export type StorageErrorCode =
  | 'PARSE_ERROR'
  | 'VALIDATION_ERROR'
  | 'QUOTA_EXCEEDED'
  | 'STORAGE_ERROR';

export type StorageResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: StorageErrorCode };

export interface LedgerRepository {
  load(): StorageResult<LedgerData | null>;
  save(data: LedgerData): StorageResult<void>;
  clear(): StorageResult<void>;
}
