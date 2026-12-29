import { describe, expect, it } from 'vitest';
import {
  assertIntegerPaise,
  formatINR,
  paiseToRupees,
  parseRupeesInput,
  rupeesToPaise,
} from '@/lib/money';

describe('money helpers (integer paise)', () => {
  it('converts rupees to integer paise accurately', () => {
    expect(rupeesToPaise(20000)).toBe(2000000);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(rupeesToPaise(-500.25)).toBe(-50025);
  });

  it('converts integer paise to rupees', () => {
    expect(paiseToRupees(2000000)).toBe(20000);
    expect(paiseToRupees(1999)).toBe(19.99);
    expect(() => paiseToRupees(12.5)).toThrow();
  });

  it('asserts integer paise', () => {
    expect(assertIntegerPaise(0)).toBe(0);
    expect(assertIntegerPaise(500000)).toBe(500000);
    expect(() => assertIntegerPaise(10.5)).toThrow();
    expect(() => assertIntegerPaise(Number.NaN)).toThrow();
    expect(() => assertIntegerPaise(Number.POSITIVE_INFINITY)).toThrow();
  });

  it('parses user rupee input strings into integer paise', () => {
    expect(parseRupeesInput('5000')).toEqual({ ok: true, paise: 500000 });
    expect(parseRupeesInput('₹1,25,000.50')).toEqual({ ok: true, paise: 12500050 });
    expect(parseRupeesInput(' -400.75 ')).toEqual({ ok: true, paise: -40075 });
    expect(parseRupeesInput('')).toEqual({ ok: false, error: 'Amount is required.' });
    expect(parseRupeesInput('12.345').ok).toBe(false);
    expect(parseRupeesInput('abc').ok).toBe(false);
  });

  it('formats paise as INR with Indian grouping', () => {
    expect(formatINR(500000)).toBe('₹5,000');
    expect(formatINR(12500000)).toBe('₹1,25,000');
    expect(formatINR(1999)).toBe('₹19.99');
    expect(formatINR(500000, { showDecimals: true })).toBe('₹5,000.00');
    expect(formatINR(-400000)).toBe('-₹4,000');
  });
});
