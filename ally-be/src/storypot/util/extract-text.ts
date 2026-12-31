import type { StorypotFileType } from './file-check';

/**
 * Plain text out of an uploaded script or document. Word and PDF only give up their words here:
 * no formatting, no images, nothing is run.
 */

// pdfjs-dist ships ESM only and this build is CommonJS: a plain `import()` is rewritten to
// `require()`, which cannot load it. `new Function` keeps it a real dynamic import.
const importEsm = new Function('specifier', 'return import(specifier);') as (
  specifier: string,
) => Promise<any>;

const MAX_PDF_PAGES = 60;

async function pdfText(buffer: Buffer): Promise<string> {
  const pdfjs = await importEsm('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  const doc = await task.promise;
  try {
    const pages: string[] = [];
    const count = Math.min(doc.numPages, MAX_PDF_PAGES);
    for (let i = 1; i <= count; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let line = '';
      const lines: string[] = [];
      for (const item of content.items as {
        str?: string;
        hasEOL?: boolean;
      }[]) {
        line += item.str ?? '';
        if (item.hasEOL) {
          lines.push(line);
          line = '';
        }
      }
      if (line) lines.push(line);
      pages.push(lines.join('\n'));
    }
    return pages.join('\n\n');
  } finally {
    await task.destroy();
  }
}

async function docxText(buffer: Buffer): Promise<string> {
  const mammoth = await import('mammoth');
  const result = await mammoth.extractRawText({ buffer });
  return result.value;
}

function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractText(
  buffer: Buffer,
  type: StorypotFileType,
): Promise<string> {
  if (type === 'text') return tidy(buffer.toString('utf8'));
  if (type === 'docx') return tidy(await docxText(buffer));
  if (type === 'pdf') return tidy(await pdfText(buffer));
  return '';
}
