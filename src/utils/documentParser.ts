import {
  isSupportedDocumentFile,
  matrixToMarkdownTable,
  MAX_DOCUMENT_FILE_BYTES,
  MAX_UPLOAD_LABEL,
  truncateExtractedText,
  type DocumentFormat,
} from './documentHelpers';

const MAX_PDF_PAGES = 100;
const MAX_XLSX_SHEETS = 20;
const MAX_XML_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB zip-bomb guard per XML entry

export interface ExtractDocumentOptions {
  enableOcr?: boolean;
  ocrLang?: string;
  onProgress?: (status: string) => void;
}

export interface ExtractedDocumentResult {
  content: string;
  meta: string;
  format: DocumentFormat;
  truncated: boolean;
  usedOcr?: boolean;
}

/**
 * Extracts readable text/tables from PDF, DOCX, XLSX, and PPTX files
 * entirely inside the browser via lazy-loaded libraries (no backend required).
 * Automatically falls back to client-side OCR for scanned/image-only PDFs.
 */
export async function extractDocumentAttachment(
  file: File,
  options: ExtractDocumentOptions = {}
): Promise<ExtractedDocumentResult> {
  const format = isSupportedDocumentFile(file.name, file.type);
  if (!format) {
    throw new Error(`Unsupported document format: ${file.name}`);
  }
  if (file.size > MAX_DOCUMENT_FILE_BYTES) {
    throw new Error(`${file.name} exceeds the ${MAX_UPLOAD_LABEL} file size limit.`);
  }

  let rawText = '';
  let meta = format.toUpperCase();
  let usedOcr = false;

  if (format === 'pdf') {
    const res = await extractPdfText(file, options);
    rawText = res.text;
    usedOcr = res.usedOcr;
    if (res.usedOcr) {
      meta =
        res.ocrPages && res.ocrPages < res.pages
          ? `PDF · OCR ${res.ocrPages}/${res.pages}p`
          : `PDF · OCR · ${res.pages}p`;
    } else {
      meta = `PDF · ${res.pages}p`;
    }
  } else if (format === 'docx') {
    const res = await extractDocxText(file);
    rawText = res.text;
    meta = res.words > 0 ? `DOCX · ${res.words}w` : 'DOCX';
  } else if (format === 'xlsx') {
    const res = await extractXlsxText(file);
    rawText = res.text;
    meta = `XLSX · ${res.sheets}s`;
  } else if (format === 'pptx') {
    const res = await extractPptxText(file);
    rawText = res.text;
    meta = `PPTX · ${res.slides}s`;
  }

  const { text, truncated } = truncateExtractedText(rawText);
  if (!text) {
    if (format === 'pdf') {
      throw new Error(
        options.enableOcr === false
          ? `No selectable text found in ${file.name} (it may be a scanned image-only PDF).`
          : `No readable text found in ${file.name} (scanned OCR also found no text).`
      );
    }
    throw new Error(`No readable text found inside ${file.name}.`);
  }

  return {
    content: text,
    meta: truncated ? `${meta} (trimmed)` : meta,
    format,
    truncated,
    usedOcr,
  };
}

async function extractPdfText(
  file: File,
  options: ExtractDocumentOptions
): Promise<{ text: string; pages: number; usedOcr: boolean; ocrPages?: number }> {
  const [pdfjs, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  if (pdfjs.GlobalWorkerOptions.workerSrc !== workerMod.default) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
  }

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });

  try {
    const pdf = await loadingTask.promise;
    const totalPages = pdf.numPages;
    const limit = Math.min(totalPages, MAX_PDF_PAGES);
    const pageSections: string[] = [];

    let selectableChars = 0;

    for (let pageNum = 1; pageNum <= limit; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const parts: string[] = [];
      for (const item of textContent.items) {
        if ('str' in item && typeof item.str === 'string') {
          parts.push(item.str);
          if ('hasEOL' in item && item.hasEOL) {
            parts.push('\n');
          } else {
            parts.push(' ');
          }
        }
      }
      const pageText = parts
        .join('')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();

      if (pageText) {
        selectableChars += pageText.replace(/\s+/g, '').length;
        pageSections.push(`--- Page ${pageNum} ---\n${pageText}`);
      }
    }

    const avgCharsPerPage = limit > 0 ? selectableChars / limit : 0;
    const looksScanned = limit > 0 && avgCharsPerPage < 15;

    if (looksScanned && options.enableOcr !== false && typeof document !== 'undefined') {
      try {
        const { ocrPdfDocument } = await import('./ocrHelper');
        const ocrResult = await ocrPdfDocument(pdf as never, totalPages, {
          lang: options.ocrLang || 'eng+ind',
          onProgress: options.onProgress,
        });
        if (ocrResult.text) {
          await pdf.cleanup();
          return {
            text: ocrResult.text,
            pages: totalPages,
            usedOcr: true,
            ocrPages: ocrResult.ocrPages,
          };
        }
      } catch (err) {
        if (selectableChars === 0) {
          const reason = err instanceof Error ? err.message : 'OCR failed';
          throw new Error(
            `Could not run OCR on scanned PDF ${file.name}. (${reason})`
          );
        }
      }
    }

    if (totalPages > MAX_PDF_PAGES) {
      pageSections.push(`*(${totalPages - MAX_PDF_PAGES} remaining pages omitted)*`);
    }

    await pdf.cleanup();
    return { text: pageSections.join('\n\n'), pages: totalPages, usedOcr: false };
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}

async function readZipEntrySafe(
  zip: { file: (name: string) => { async: (type: 'uint8array') => Promise<Uint8Array> } | null },
  entryName: string
): Promise<string> {
  const entry = zip.file(entryName);
  if (!entry) return '';
  const bytes = await entry.async('uint8array');
  if (bytes.byteLength > MAX_XML_UNCOMPRESSED_BYTES) {
    throw new Error(`Archive entry ${entryName} is too large to parse safely.`);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

async function extractDocxText(file: File): Promise<{ text: string; words: number }> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xmlText = await readZipEntrySafe(zip, 'word/document.xml');
  if (!xmlText) {
    throw new Error(`${file.name} does not look like a valid DOCX document.`);
  }

  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const body = doc.getElementsByTagName('w:body')[0] || doc.documentElement;
  const blocks: string[] = [];

  for (const child of Array.from(body.childNodes)) {
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    const localName = el.localName || el.nodeName.split(':').pop();

    if (localName === 'p') {
      const pText = extractWordParagraph(el);
      if (pText) blocks.push(pText);
    } else if (localName === 'tbl') {
      const rows = Array.from(el.getElementsByTagName('w:tr'));
      const matrix = rows
        .map((tr) =>
          Array.from(tr.children)
            .filter((c) => (c.localName || c.nodeName.split(':').pop()) === 'tc')
            .map((tc) =>
              Array.from(tc.getElementsByTagName('w:p'))
                .map(extractWordParagraph)
                .filter(Boolean)
                .join(' ')
            )
        )
        .filter((r) => r.some((cell) => cell.length > 0));
      if (matrix.length > 0) {
        blocks.push(matrixToMarkdownTable(matrix));
      }
    }
  }

  const text = blocks.join('\n\n').trim();
  const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
  return { text, words };
}

function extractWordParagraph(pEl: Element): string {
  const out: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const name = el.localName || el.nodeName.split(':').pop();
    if (name === 't') {
      out.push(el.textContent || '');
    } else if (name === 'tab') {
      out.push('\t');
    } else if (name === 'br' || name === 'cr') {
      out.push('\n');
    } else {
      for (const child of Array.from(el.childNodes)) {
        walk(child);
      }
    }
  };
  walk(pEl);
  return out.join('').trim();
}

async function extractPptxText(file: File): Promise<{ text: string; slides: number }> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());

  const slideNames = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const numB = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return numA - numB;
    });

  if (slideNames.length === 0) {
    throw new Error(`${file.name} does not contain readable PPTX slides.`);
  }

  const sections: string[] = [];
  for (let i = 0; i < slideNames.length; i += 1) {
    const xmlText = await readZipEntrySafe(zip, slideNames[i]);
    if (!xmlText) continue;
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    const paragraphs = Array.from(doc.getElementsByTagName('a:p'))
      .map((p) =>
        Array.from(p.getElementsByTagName('a:t'))
          .map((t) => t.textContent || '')
          .join('')
          .trim()
      )
      .filter(Boolean);

    if (paragraphs.length > 0) {
      sections.push(`--- Slide ${i + 1} ---\n${paragraphs.join('\n')}`);
    }
  }

  return { text: sections.join('\n\n').trim(), slides: slideNames.length };
}

async function extractXlsxText(file: File): Promise<{ text: string; sheets: number }> {
  const readXlsxFile = (await import('read-excel-file/browser')).default;
  const sheets = await readXlsxFile(file);
  if (!Array.isArray(sheets) || sheets.length === 0) {
    throw new Error(`${file.name} does not contain any readable sheets.`);
  }

  const limited = sheets.slice(0, MAX_XLSX_SHEETS);
  const sections: string[] = [];

  for (const sheet of limited) {
    const matrix = (sheet.data || [])
      .map((row) =>
        row.map((cell) => {
          if (cell === null || cell === undefined) return '';
          if (cell instanceof Date) return cell.toISOString().slice(0, 10);
          return String(cell);
        })
      )
      .filter((r) => r.some((c) => c.trim().length > 0));

    if (matrix.length === 0) continue;
    sections.push(`### Sheet: ${sheet.sheet}\n${matrixToMarkdownTable(matrix)}`);
  }

  if (sheets.length > MAX_XLSX_SHEETS) {
    sections.push(`*(${sheets.length - MAX_XLSX_SHEETS} remaining sheets omitted)*`);
  }

  return { text: sections.join('\n\n').trim(), sheets: sheets.length };
}
