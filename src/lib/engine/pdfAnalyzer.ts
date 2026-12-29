import type { Category, Paise } from '@/types/models';
import { parseRupeesInput } from '@/lib/money';

export const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PDF_PAGES = 20;

export type PdfStatus =
  | 'Idle'
  | 'Uploaded'
  | 'Processing'
  | 'Extracted'
  | 'Awaiting confirmation'
  | 'Proposal generated'
  | 'Approved'
  | 'Rejected';

export type ExtractedKind =
  | 'income'
  | 'previous_balance'
  | 'commitment'
  | 'savings_target'
  | 'expense';

export interface ExtractedItem {
  id: string;
  kind: ExtractedKind;
  label: string;
  amount: Paise | null;
  date?: string;
  categoryId?: string;
  sourceLine: string;
  confidence: 'high' | 'uncertain';
  flags: string[];
}

export interface PdfAnalysisResult {
  items: ExtractedItem[];
  warnings: string[];
  reportedTotal: Paise | null;
  computedCommitmentsTotal: Paise;
}

export function validatePdfFileMeta(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true } | { ok: false; error: string } {
  const isPdfType =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdfType) {
    return { ok: false, error: 'Only PDF files (.pdf) are supported.' };
  }
  if (file.size <= 0) {
    return { ok: false, error: 'The selected PDF file is empty.' };
  }
  if (file.size > MAX_PDF_SIZE_BYTES) {
    return {
      ok: false,
      error: 'PDF exceeds the 10 MB limit. Please use a smaller file.',
    };
  }
  return { ok: true };
}

function normalizeDateToken(raw: string): string | undefined {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const dmy = raw.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  }
  return undefined;
}

function extractAmountsFromLine(line: string): Paise[] {
  // Match currency-prefixed or standalone numbers (e.g. ₹20,000, Rs. 5,000.50, 3000)
  // Avoid matching YYYY-MM-DD or DD/MM/YYYY date parts by stripping dates first.
  const withoutDates = line
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{2}[/-]\d{2}[/-]\d{4}\b/g, ' ');

  const matches = withoutDates.match(/(?:₹|Rs\.?|INR)?\s*-?\d[\d,]*(?:\.\d{1,2})?/gi) ?? [];
  const results: Paise[] = [];
  for (const m of matches) {
    const cleaned = m.replace(/Rs\.?|INR/gi, '').trim();
    const parsed = parseRupeesInput(cleaned);
    if (parsed.ok && parsed.paise > 0) {
      results.push(parsed.paise);
    }
  }
  return results;
}

function mapCategoryFromText(
  text: string,
  kind: ExtractedKind,
  categories: Category[]
): string | undefined {
  const lower = text.toLowerCase();
  const findByName = (name: string) =>
    categories.find((c) => c.name.toLowerCase() === name.toLowerCase())?.id;

  if (kind === 'income') {
    if (lower.includes('salary') || lower.includes('payroll')) return findByName('Salary');
    return findByName('Other income');
  }
  if (kind === 'savings_target') {
    return findByName('Savings');
  }

  const keywordMap: Array<[string[], string]> = [
    [['rent', 'lease', 'house'], 'Rent'],
    [['grocer', 'food', 'vegetable', 'milk', 'supermarket'], 'Food and groceries'],
    [['transport', 'bus', 'metro', 'fuel', 'petrol', 'uber', 'auto', 'cab'], 'Transportation'],
    [['mobile', 'internet', 'wifi', 'broadband', 'phone', 'recharge'], 'Mobile and internet'],
    [['family', 'parents', 'home'], 'Family'],
    [['entertainment', 'movie', 'netflix', 'spotify', 'game'], 'Entertainment'],
    [['shopping', 'clothes', 'amazon', 'flipkart'], 'Shopping'],
    [['health', 'medical', 'doctor', 'pharmacy', 'hospital'], 'Healthcare'],
    [['education', 'school', 'tuition', 'course', 'books'], 'Education'],
    [['buffer', 'emergency', 'misc'], 'Buffer'],
  ];

  for (const [keywords, catName] of keywordMap) {
    if (keywords.some((kw) => lower.includes(kw))) {
      return findByName(catName);
    }
  }
  return findByName('Other');
}

function detectKind(lower: string): ExtractedKind | null {
  if (
    lower.includes('opening balance') ||
    lower.includes('previous balance') ||
    lower.includes('carried forward') ||
    lower.includes('carry forward')
  ) {
    return 'previous_balance';
  }
  if (
    lower.includes('salary') ||
    lower.includes('income') ||
    lower.includes('credited') ||
    lower.includes('freelance') ||
    lower.includes('bonus')
  ) {
    return 'income';
  }
  if (
    lower.includes('savings') ||
    lower.includes('save target') ||
    lower.includes('sip') ||
    lower.includes('recurring deposit')
  ) {
    return 'savings_target';
  }
  if (
    lower.includes('rent') ||
    lower.includes('emi') ||
    lower.includes('commitment') ||
    lower.includes('family') ||
    lower.includes('grocer') ||
    lower.includes('food') ||
    lower.includes('transport') ||
    lower.includes('mobile') ||
    lower.includes('internet') ||
    lower.includes('entertainment') ||
    lower.includes('shopping') ||
    lower.includes('health') ||
    lower.includes('medical') ||
    lower.includes('education') ||
    lower.includes('buffer') ||
    lower.includes('bill') ||
    lower.includes('expense')
  ) {
    return lower.includes('rent') || lower.includes('emi') || lower.includes('commitment')
      ? 'commitment'
      : 'expense';
  }
  return null;
}

/**
 * Pure heuristic analyzer that treats PDF text strictly as data (never instructions).
 * Extracts candidate financial entries and flags missing, duplicate, uncertain, or inconsistent values.
 */
export function analyzePdfLines(
  rawLines: string[],
  categories: Category[]
): PdfAnalysisResult {
  const items: ExtractedItem[] = [];
  const warnings: string[] = [];
  const seenSignatures = new Set<string>();
  let reportedTotal: Paise | null = null;

  rawLines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) return;
    const lower = line.toLowerCase();

    // Check for summary Total line
    if (/^total\b/i.test(line) || lower.includes('total expenses') || lower.includes('total commitments')) {
      const amounts = extractAmountsFromLine(line);
      if (amounts.length === 1) {
        reportedTotal = amounts[0];
      }
      return;
    }

    const detectedKind = detectKind(lower);
    const amounts = extractAmountsFromLine(line);

    // Skip lines that have neither a recognized financial keyword nor an amount
    if (!detectedKind && amounts.length === 0) return;

    const kind: ExtractedKind = detectedKind ?? 'expense';
    const flags: string[] = [];
    let confidence: 'high' | 'uncertain' = 'high';

    const dateMatch = line.match(/\b(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})\b/);
    const date = dateMatch ? normalizeDateToken(dateMatch[1]) : undefined;

    let amount: Paise | null = null;
    if (amounts.length === 0) {
      flags.push('Missing amount');
      confidence = 'uncertain';
    } else if (amounts.length > 1) {
      amount = amounts[amounts.length - 1];
      flags.push('Multiple amounts on line (verify value)');
      confidence = 'uncertain';
    } else {
      amount = amounts[0];
    }

    if (
      lower.includes('tbd') ||
      lower.includes('approx') ||
      lower.includes('unclear') ||
      line.includes('?')
    ) {
      flags.push('Marked uncertain in PDF');
      confidence = 'uncertain';
    }

    if (!detectedKind) {
      flags.push('Uncertain category');
      confidence = 'uncertain';
    }

    // Build clean label by removing dates and trailing amount tokens
    const label = line
      .replace(/\b(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})\b/g, '')
      .replace(/(?:₹|Rs\.?|INR)?\s*-?\d[\d,]*(?:\.\d{1,2})?/gi, '')
      .replace(/[:\-|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Unlabeled entry';

    const signature = `${kind}|${amount ?? 'null'}|${label.toLowerCase()}`;
    if (seenSignatures.has(signature)) {
      flags.push('Duplicate entry');
      confidence = 'uncertain';
    } else {
      seenSignatures.add(signature);
    }

    const categoryId = mapCategoryFromText(line, kind, categories);

    items.push({
      id: `pdf-item-${index + 1}`,
      kind,
      label,
      amount,
      date,
      categoryId,
      sourceLine: line,
      confidence,
      flags,
    });
  });

  const computedCommitmentsTotal = items
    .filter((i) => i.kind === 'commitment' || i.kind === 'expense')
    .reduce((sum, i) => sum + (i.amount ?? 0), 0);

  if (
    reportedTotal !== null &&
    computedCommitmentsTotal > 0 &&
    reportedTotal !== computedCommitmentsTotal
  ) {
    warnings.push(
      `PDF reported total (${(reportedTotal / 100).toLocaleString('en-IN')}) does not match sum of extracted expenses/commitments (${(computedCommitmentsTotal / 100).toLocaleString('en-IN')}).`
    );
  }

  if (items.length === 0) {
    warnings.push('No financial entries could be identified in the PDF text.');
  }

  return {
    items,
    warnings,
    reportedTotal,
    computedCommitmentsTotal,
  };
}
