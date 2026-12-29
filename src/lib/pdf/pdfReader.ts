import { MAX_PDF_PAGES } from '@/lib/engine/pdfAnalyzer';

export type PdfReadResult =
  | { ok: true; pageCount: number; lines: string[] }
  | {
      ok: false;
      reason: 'PASSWORD_PROTECTED' | 'TOO_MANY_PAGES' | 'SCANNED_OR_EMPTY' | 'UNREADABLE';
      error: string;
    };

interface TextItemLike {
  str?: string;
  transform?: number[];
}

function groupTextItemsIntoLines(items: TextItemLike[]): string[] {
  const rows: Array<{ y: number; parts: Array<{ x: number; text: string }> }> = [];

  for (const item of items) {
    const text = item.str ?? '';
    if (!text.trim()) continue;
    const x = item.transform?.[4] ?? 0;
    const y = Math.round(item.transform?.[5] ?? 0);

    let row = rows.find((r) => Math.abs(r.y - y) <= 3);
    if (!row) {
      row = { y, parts: [] };
      rows.push(row);
    }
    row.parts.push({ x, text });
  }

  rows.sort((a, b) => b.y - a.y);
  return rows.map((row) =>
    row.parts
      .sort((a, b) => a.x - b.x)
      .map((p) => p.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/**
 * Reads a text PDF purely in-memory using pdf.js.
 * Never uploads the file anywhere and never stores it.
 */
export async function readPdfLines(bytes: Uint8Array): Promise<PdfReadResult> {
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

    if (
      typeof window !== 'undefined' &&
      pdfjs.GlobalWorkerOptions &&
      !pdfjs.GlobalWorkerOptions.workerSrc
    ) {
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    }

    const loadingTask = pdfjs.getDocument({
      data: bytes,
      useWorkerFetch: false,
      verbosity: 0,
    });

    const doc = await loadingTask.promise;
    const pageCount = doc.numPages;

    if (pageCount > MAX_PDF_PAGES) {
      await loadingTask.destroy();
      return {
        ok: false,
        reason: 'TOO_MANY_PAGES',
        error: `PDF has ${pageCount} pages, which exceeds the ${MAX_PDF_PAGES}-page limit.`,
      };
    }

    const allLines: string[] = [];
    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const pageLines = groupTextItemsIntoLines(content.items as TextItemLike[]);
      allLines.push(...pageLines);
    }

    await loadingTask.destroy();

    const alphaNumCount = allLines.join('').replace(/[^a-zA-Z0-9]/g, '').length;
    if (alphaNumCount < 10) {
      return {
        ok: false,
        reason: 'SCANNED_OR_EMPTY',
        error:
          'This PDF appears to be scanned or has no readable text. Scanned PDFs (OCR) are not supported in version 1.',
      };
    }

    return {
      ok: true,
      pageCount,
      lines: allLines,
    };
  } catch (err) {
    const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
    const message = err instanceof Error ? err.message : String(err);

    if (
      name === 'PasswordException' ||
      message.toLowerCase().includes('password')
    ) {
      return {
        ok: false,
        reason: 'PASSWORD_PROTECTED',
        error:
          'This PDF is password-protected. Please remove the password and try again.',
      };
    }

    return {
      ok: false,
      reason: 'UNREADABLE',
      error: `Could not read this PDF: ${message}`,
    };
  }
}
