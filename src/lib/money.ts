import type { Paise } from '@/types/models';

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Ensures a numeric value is a finite integer representing paise.
 */
export function assertIntegerPaise(value: number, label = 'amount'): Paise {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new Error(`Expected ${label} to be an integer paise value, got ${value}`);
  }
  return value;
}

/**
 * Converts a rupee amount (e.g. 1250.5) to integer paise (125050).
 */
export function rupeesToPaise(rupees: number): Paise {
  if (!Number.isFinite(rupees)) {
    throw new Error(`Invalid rupee amount: ${rupees}`);
  }
  return Math.round(rupees * 100);
}

/**
 * Converts integer paise to rupees.
 */
export function paiseToRupees(paise: Paise): number {
  assertIntegerPaise(paise, 'paise');
  return paise / 100;
}

/**
 * Parses a user-entered rupee string (allowing commas, leading ₹, whitespace, and up to 2 decimals)
 * into integer paise.
 */
export function parseRupeesInput(
  raw: string
): { ok: true; paise: Paise } | { ok: false; error: string } {
  const cleaned = raw.trim().replace(/₹/g, '').replace(/,/g, '').replace(/\s+/g, '');
  if (!cleaned) {
    return { ok: false, error: 'Amount is required.' };
  }
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
    return { ok: false, error: 'Enter a valid amount with up to 2 decimal places.' };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    return { ok: false, error: 'Amount is out of range.' };
  }
  const paise = Math.round(num * 100);
  if (!Number.isSafeInteger(paise)) {
    return { ok: false, error: 'Amount exceeds safe integer range.' };
  }
  return { ok: true, paise };
}

/**
 * Formats integer paise as Indian Rupees (₹).
 * By default omits .00 when the paise remainder is zero unless showDecimals is true.
 */
export function formatINR(
  paise: Paise,
  options?: { showDecimals?: boolean }
): string {
  assertIntegerPaise(paise, 'paise');
  const rupees = paise / 100;
  const hasRemainder = paise % 100 !== 0;
  const useDecimals = options?.showDecimals ?? hasRemainder;
  return useDecimals
    ? inrDecimalFormatter.format(rupees)
    : inrWholeFormatter.format(rupees);
}
