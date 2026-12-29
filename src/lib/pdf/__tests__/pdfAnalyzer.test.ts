import path from 'path';
import { pathToFileURL } from 'url';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '@/lib/defaults';
import {
  analyzePdfLines,
  MAX_PDF_SIZE_BYTES,
  validatePdfFileMeta,
} from '@/lib/engine/pdfAnalyzer';
import { buildSamplePdfBytes } from '@/lib/engine/samplePdf';
import { rupeesToPaise } from '@/lib/money';
import { readPdfLines } from '@/lib/pdf/pdfReader';

describe('PDF Analyzer (pdf.js + heuristic extraction)', () => {
  beforeAll(async () => {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
      path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs')
    ).href;
  });
  it('validates file type, non-empty size, and 10 MB limit', () => {
    expect(
      validatePdfFileMeta({ name: 'plan.pdf', type: 'application/pdf', size: 1024 }).ok
    ).toBe(true);
    expect(
      validatePdfFileMeta({ name: 'image.png', type: 'image/png', size: 1024 }).ok
    ).toBe(false);
    expect(
      validatePdfFileMeta({
        name: 'huge.pdf',
        type: 'application/pdf',
        size: MAX_PDF_SIZE_BYTES + 1,
      }).ok
    ).toBe(false);
  });

  it('rejects PDFs with more than 20 pages', async () => {
    const pages = Array.from({ length: 21 }, (_, i) => [`Page ${i + 1} Rent 5000`]);
    const bytes = buildSamplePdfBytes(pages);
    const res = await readPdfLines(bytes);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe('TOO_MANY_PAGES');
    }
  });

  it('detects scanned or empty-text PDFs with a clear message', async () => {
    const bytes = buildSamplePdfBytes([[]]);
    const res = await readPdfLines(bytes);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe('SCANNED_OR_EMPTY');
      expect(res.error.toLowerCase()).toContain('scanned');
    }
  });

  it('reads and extracts a clean generated monthly plan PDF', async () => {
    const bytes = buildSamplePdfBytes([
      [
        'MyMoney Monthly Plan',
        'Previous balance: Rs. 4,000',
        'Salary income 2026-12-01: Rs. 20,000',
        'Rent commitment: Rs. 5,000',
        'Food and groceries: Rs. 3,000',
        'Family commitment: Rs. 6,000',
        'Savings target: Rs. 3,000',
        'Total commitments: Rs. 14,000',
      ],
    ]);

    const readRes = await readPdfLines(bytes);
    expect(readRes.ok).toBe(true);
    if (!readRes.ok) return;

    const analysis = analyzePdfLines(readRes.lines, DEFAULT_CATEGORIES);
    expect(analysis.warnings).toHaveLength(0);
    expect(analysis.items).toHaveLength(6);

    const prevBal = analysis.items.find((i) => i.kind === 'previous_balance');
    expect(prevBal?.amount).toBe(rupeesToPaise(4000));

    const salary = analysis.items.find((i) => i.kind === 'income');
    expect(salary?.amount).toBe(rupeesToPaise(20000));
    expect(salary?.date).toBe('2026-12-01');
    expect(salary?.categoryId).toBe('cat-salary');

    const savings = analysis.items.find((i) => i.kind === 'savings_target');
    expect(savings?.amount).toBe(rupeesToPaise(3000));
    expect(savings?.categoryId).toBe('cat-savings');
  });

  it('flags missing, uncertain, duplicate, and inconsistent values in an unclear generated PDF', async () => {
    const bytes = buildSamplePdfBytes([
      [
        'Monthly Statement Draft',
        'Salary: TBD',
        'Rent 5,000 or 5,500?',
        'Groceries: Rs. 3,000',
        'Groceries: Rs. 3,000',
        'Misc item 1,200',
        'Total expenses: Rs. 12,000',
      ],
    ]);

    const readRes = await readPdfLines(bytes);
    expect(readRes.ok).toBe(true);
    if (!readRes.ok) return;

    const analysis = analyzePdfLines(readRes.lines, DEFAULT_CATEGORIES);

    const salary = analysis.items.find((i) => i.sourceLine.includes('Salary'));
    expect(salary?.amount).toBeNull();
    expect(salary?.confidence).toBe('uncertain');
    expect(salary?.flags).toContain('Missing amount');

    const rent = analysis.items.find((i) => i.sourceLine.includes('Rent'));
    expect(rent?.confidence).toBe('uncertain');
    expect(rent?.flags.some((f) => f.includes('Multiple amounts'))).toBe(true);

    const duplicates = analysis.items.filter((i) => i.flags.includes('Duplicate entry'));
    expect(duplicates).toHaveLength(1);

    const misc = analysis.items.find((i) => i.sourceLine.includes('Misc item'));
    expect(misc?.flags).toContain('Uncertain category');

    expect(analysis.warnings.some((w) => w.includes('does not match'))).toBe(true);
  });
});
