import { describe, expect, it } from 'vitest';
import { createInitialLedgerData } from '@/lib/defaults';
import {
  exportBackupJson,
  parseAndValidateBackup,
  validateLedgerData,
} from '@/lib/storage/backup';

describe('backup export, import, and validation', () => {
  it('exports and re-imports valid ledger data', () => {
    const initial = createInitialLedgerData();
    const json = exportBackupJson(initial, new Date('2026-12-29T00:00:00.000Z'));
    const parsed = parseAndValidateBackup(json);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.exportedAt).toBe('2026-12-29T00:00:00.000Z');
      expect(parsed.data).toEqual(initial);
    }
  });

  it('accepts raw LedgerData JSON without envelope', () => {
    const initial = createInitialLedgerData();
    const parsed = parseAndValidateBackup(JSON.stringify(initial));
    expect(parsed.ok).toBe(true);
  });

  it('rejects malformed JSON', () => {
    const parsed = parseAndValidateBackup('{not valid json');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.errors[0]).toContain('not valid JSON');
    }
  });

  it('rejects unsupported schemaVersion and non-integer paise', () => {
    const initial = createInitialLedgerData();
    const bad = {
      ...initial,
      schemaVersion: 99,
      accounts: [{ id: 'acc-1', name: 'Main', type: 'spending', openingBalance: 12.34 }],
    };
    const result = validateLedgerData(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('schemaVersion'))).toBe(true);
      expect(result.errors.some((e) => e.includes('openingBalance'))).toBe(true);
    }
  });

  it('migrates v1 data safely to v3 with trackingStartDate and family collections', () => {
    const v3 = createInitialLedgerData();
    const { trackingStartDate: _omit, ...v1Settings } = v3.settings;
    void _omit;
    const v1Payload = {
      ...v3,
      schemaVersion: 1,
      settings: v1Settings,
    };

    const result = validateLedgerData(v1Payload);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.schemaVersion).toBe(3);
      expect(result.data.settings.trackingStartDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(result.data.familyCommitments).toEqual([]);
      expect(result.data.familyPayments).toEqual([]);
    }
  });
});
