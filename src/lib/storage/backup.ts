import { SCHEMA_VERSION, type LedgerData } from '@/types/models';
import { getTodayIsoDate } from '@/lib/defaults';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface BackupEnvelope {
  app: 'MyMoney';
  exportedAt: string;
  schemaVersion: number;
  data: LedgerData;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && Number.isSafeInteger(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isBool(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

export function validateLedgerData(
  raw: unknown
): { ok: true; data: LedgerData } | { ok: false; errors: string[] } {
  const errors: string[] = [];

  if (!isObject(raw)) {
    return { ok: false, errors: ['Root data must be a JSON object.'] };
  }

  if (!isInt(raw.schemaVersion) || raw.schemaVersion < 1 || raw.schemaVersion > SCHEMA_VERSION) {
    errors.push(`Unsupported or missing schemaVersion (expected 1..${SCHEMA_VERSION}).`);
  }

  // Settings
  if (!isObject(raw.settings)) {
    errors.push('Missing or invalid settings object.');
  } else {
    if (!isInt(raw.settings.salaryAmount) || raw.settings.salaryAmount < 0) {
      errors.push('settings.salaryAmount must be a non-negative integer (paise).');
    }
    if (!isInt(raw.settings.salaryDay) || raw.settings.salaryDay < 1 || raw.settings.salaryDay > 31) {
      errors.push('settings.salaryDay must be an integer between 1 and 31.');
    }
    if (
      isInt(raw.schemaVersion) &&
      raw.schemaVersion >= 2 &&
      (!isString(raw.settings.trackingStartDate) || !ISO_DATE_RE.test(raw.settings.trackingStartDate))
    ) {
      errors.push('settings.trackingStartDate must be YYYY-MM-DD.');
    }
    if (raw.settings.currency !== 'INR') {
      errors.push('settings.currency must be "INR".');
    }
    if (!Array.isArray(raw.settings.defaultTemplate)) {
      errors.push('settings.defaultTemplate must be an array.');
    } else {
      raw.settings.defaultTemplate.forEach((item, idx) => {
        if (!isObject(item)) {
          errors.push(`defaultTemplate[${idx}] must be an object.`);
          return;
        }
        if (!isString(item.categoryId) || !item.categoryId) {
          errors.push(`defaultTemplate[${idx}].categoryId is required.`);
        }
        if (!isNumber(item.percent) || item.percent < 0 || item.percent > 100) {
          errors.push(`defaultTemplate[${idx}].percent must be between 0 and 100.`);
        }
        if (!isInt(item.amount) || item.amount < 0) {
          errors.push(`defaultTemplate[${idx}].amount must be a non-negative integer (paise).`);
        }
        if (!isBool(item.locked)) {
          errors.push(`defaultTemplate[${idx}].locked must be a boolean.`);
        }
        if (!isInt(item.priority) || item.priority < 0) {
          errors.push(`defaultTemplate[${idx}].priority must be a non-negative integer.`);
        }
        if (!isInt(item.minimum) || item.minimum < 0) {
          errors.push(`defaultTemplate[${idx}].minimum must be a non-negative integer (paise).`);
        }
        if (!isBool(item.weekly)) {
          errors.push(`defaultTemplate[${idx}].weekly must be a boolean.`);
        }
      });
    }
  }

  // Accounts
  if (!Array.isArray(raw.accounts)) {
    errors.push('accounts must be an array.');
  } else {
    raw.accounts.forEach((acc, idx) => {
      if (!isObject(acc)) {
        errors.push(`accounts[${idx}] must be an object.`);
        return;
      }
      if (!isString(acc.id) || !acc.id) errors.push(`accounts[${idx}].id is required.`);
      if (!isString(acc.name) || !acc.name.trim()) errors.push(`accounts[${idx}].name is required.`);
      if (acc.type !== 'spending' && acc.type !== 'savings') {
        errors.push(`accounts[${idx}].type must be "spending" or "savings".`);
      }
      if (!isInt(acc.openingBalance)) {
        errors.push(`accounts[${idx}].openingBalance must be an integer (paise).`);
      }
    });
  }

  // Categories
  if (!Array.isArray(raw.categories)) {
    errors.push('categories must be an array.');
  } else {
    raw.categories.forEach((cat, idx) => {
      if (!isObject(cat)) {
        errors.push(`categories[${idx}] must be an object.`);
        return;
      }
      if (!isString(cat.id) || !cat.id) errors.push(`categories[${idx}].id is required.`);
      if (!isString(cat.name) || !cat.name.trim()) errors.push(`categories[${idx}].name is required.`);
      if (cat.type !== 'income' && cat.type !== 'expense' && cat.type !== 'savings') {
        errors.push(`categories[${idx}].type must be "income", "expense", or "savings".`);
      }
      if (!isBool(cat.isDefault)) errors.push(`categories[${idx}].isDefault must be a boolean.`);
      if (!isBool(cat.isActive)) errors.push(`categories[${idx}].isActive must be a boolean.`);
    });
  }

  // Transactions
  if (!Array.isArray(raw.transactions)) {
    errors.push('transactions must be an array.');
  } else {
    raw.transactions.forEach((tx, idx) => {
      if (!isObject(tx)) {
        errors.push(`transactions[${idx}] must be an object.`);
        return;
      }
      if (!isString(tx.id) || !tx.id) errors.push(`transactions[${idx}].id is required.`);
      if (!isString(tx.accountId) || !tx.accountId) errors.push(`transactions[${idx}].accountId is required.`);
      if (!isString(tx.categoryId) || !tx.categoryId) errors.push(`transactions[${idx}].categoryId is required.`);
      if (
        tx.type !== 'income' &&
        tx.type !== 'expense' &&
        tx.type !== 'transferIn' &&
        tx.type !== 'transferOut'
      ) {
        errors.push(`transactions[${idx}].type is invalid.`);
      }
      if (!isInt(tx.amount) || tx.amount < 0) {
        errors.push(`transactions[${idx}].amount must be a non-negative integer (paise).`);
      }
      if (!isString(tx.date) || !/^\d{4}-\d{2}-\d{2}$/.test(tx.date)) {
        errors.push(`transactions[${idx}].date must be YYYY-MM-DD.`);
      }
    });
  }

  // Remaining collections must be arrays
  const arrayKeys = ['budgets', 'allocations', 'proposals', 'changeLogs'] as const;
  for (const key of arrayKeys) {
    if (!Array.isArray(raw[key])) {
      errors.push(`${key} must be an array.`);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, data: migrateLedgerData(raw as unknown as LedgerData) };
}

export function migrateLedgerData(data: LedgerData): LedgerData {
  let next: LedgerData = data;

  if (next.schemaVersion === 1) {
    const trackingStartDate =
      typeof next.settings.trackingStartDate === 'string' &&
      ISO_DATE_RE.test(next.settings.trackingStartDate)
        ? next.settings.trackingStartDate
        : getTodayIsoDate();

    next = {
      ...next,
      schemaVersion: 2,
      settings: {
        ...next.settings,
        trackingStartDate,
      },
    };
  }

  if (next.schemaVersion === 2) {
    next = {
      ...next,
      schemaVersion: SCHEMA_VERSION,
      familyCommitments: Array.isArray(next.familyCommitments) ? next.familyCommitments : [],
      familyPayments: Array.isArray(next.familyPayments) ? next.familyPayments : [],
    };
  }

  return next;
}

export function exportBackupJson(data: LedgerData, now = new Date()): string {
  const envelope: BackupEnvelope = {
    app: 'MyMoney',
    exportedAt: now.toISOString(),
    schemaVersion: data.schemaVersion,
    data,
  };
  return JSON.stringify(envelope, null, 2);
}

export function parseAndValidateBackup(
  jsonText: string
): { ok: true; data: LedgerData; exportedAt?: string } | { ok: false; errors: string[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, errors: ['File is not valid JSON.'] };
  }

  if (isObject(parsed) && parsed.app === 'MyMoney' && 'data' in parsed) {
    const result = validateLedgerData(parsed.data);
    if (!result.ok) {
      return result;
    }
    return {
      ok: true,
      data: result.data,
      exportedAt: isString(parsed.exportedAt) ? parsed.exportedAt : undefined,
    };
  }

  const directResult = validateLedgerData(parsed);
  if (!directResult.ok) {
    return directResult;
  }
  return { ok: true, data: directResult.data };
}
