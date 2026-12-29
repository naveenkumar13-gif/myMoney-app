/**
 * Generates a minimal, valid, uncompressed PDF binary containing the given lines of text
 * across one or more pages. Used for testing pdf.js extraction and generating sample PDFs.
 */
export function buildSamplePdfBytes(pages: string[][]): Uint8Array {
  const objects: string[] = [];

  // 1: Catalog, 2: Pages, 3: Font
  const pageObjStart = 4;
  const pageKids: string[] = [];

  const pagePairs = pages.map((lines, idx) => {
    const pageObjId = pageObjStart + idx * 2;
    const contentObjId = pageObjId + 1;
    pageKids.push(`${pageObjId} 0 R`);

    const textOps = lines
      .map((line, lineIdx) => {
        const safe = line
          .replace(/\\/g, '\\\\')
          .replace(/\(/g, '\\(')
          .replace(/\)/g, '\\)');
        const y = 760 - lineIdx * 18;
        return `BT /F1 11 Tf 48 ${y} Td (${safe}) Tj ET`;
      })
      .join('\n');

    return {
      pageObjId,
      contentObjId,
      pageBody: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjId} 0 R >>`,
      contentBody: `<< /Length ${textOps.length} >>\nstream\n${textOps}\nendstream`,
    };
  });

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageKids.join(' ')}] /Count ${pageKids.length} >>\nendobj\n`
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  );

  for (const pair of pagePairs) {
    objects.push(`${pair.pageObjId} 0 obj\n${pair.pageBody}\nendobj\n`);
    objects.push(`${pair.contentObjId} 0 obj\n${pair.contentBody}\nendobj\n`);
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}
