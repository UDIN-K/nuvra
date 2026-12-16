/**
 * Client-side OCR helper powered by lazy-loaded `tesseract.js`.
 * Keeps the main bundle free of OCR code until the user attaches a scanned PDF
 * or triggers OCR on an image attachment.
 */

export const DEFAULT_OCR_MAX_PAGES = 8;
export const MAX_OCR_CANVAS_DIM = 1800;
export const MIN_PDF_CHARS_PER_PAGE = 15;
const DEFAULT_OCR_LANG = 'eng+ind';

export interface OcrOptions {
  lang?: string;
  label?: string;
  maxPages?: number;
  onProgress?: (status: string) => void;
}

interface TesseractLoggerMessage {
  status?: string;
  progress?: number;
}

interface PdfPageLike {
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  render: (params: Record<string, unknown>) => { promise: Promise<unknown> };
}

interface PdfDocumentLike {
  getPage: (pageNumber: number) => Promise<PdfPageLike>;
}

export interface PdfOcrResult {
  text: string;
  ocrPages: number;
  omittedPages: number;
}

function normalizeOcrText(raw: string): string {
  return (raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function formatLoggerStatus(
  msg: TesseractLoggerMessage,
  activeLabelRef: { current: string }
): string | null {
  const status = msg.status || '';
  const pct =
    typeof msg.progress === 'number' && Number.isFinite(msg.progress)
      ? Math.min(100, Math.max(0, Math.round(msg.progress * 100)))
      : null;

  if (status === 'loading tesseract core' || status === 'initializing tesseract') {
    return 'Starting OCR engine…';
  }
  if (status === 'loading language traineddata' || status === 'initializing api') {
    return pct !== null ? `Loading OCR language data (${pct}%)…` : 'Loading OCR language data…';
  }
  if (status === 'recognizing text') {
    const prefix = activeLabelRef.current || 'Recognizing text';
    return pct !== null ? `${prefix} (${pct}%)…` : `${prefix}…`;
  }
  return null;
}

async function createOcrWorker(
  lang: string,
  activeLabelRef: { current: string },
  onProgress?: (status: string) => void
) {
  const { createWorker } = await import('tesseract.js');
  let lastReported = '';

  const logger = (msg: TesseractLoggerMessage) => {
    if (!onProgress) return;
    const formatted = formatLoggerStatus(msg, activeLabelRef);
    if (formatted && formatted !== lastReported) {
      lastReported = formatted;
      onProgress(formatted);
    }
  };

  try {
    return await createWorker(lang, 1, { logger });
  } catch (err) {
    if (lang !== 'eng') {
      onProgress?.('Retrying OCR with English language data…');
      return await createWorker('eng', 1, { logger });
    }
    throw err;
  }
}

/**
 * Extracts text from an image (data URL, Blob, File, or canvas) locally in the browser.
 */
export async function recognizeImageText(
  source: string | Blob | File | HTMLCanvasElement,
  options: OcrOptions = {}
): Promise<string> {
  const lang = options.lang || DEFAULT_OCR_LANG;
  const activeLabelRef = { current: options.label || 'Recognizing text' };
  options.onProgress?.('Starting OCR engine…');

  const worker = await createOcrWorker(lang, activeLabelRef, options.onProgress);
  try {
    const result = await worker.recognize(source);
    return normalizeOcrText(result?.data?.text || '');
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}

/**
 * Renders up to `maxPages` pages of an already-opened PDF.js document to bounded
 * offscreen canvases and runs OCR on each page with a single reused worker.
 */
export async function ocrPdfDocument(
  pdf: PdfDocumentLike,
  totalPages: number,
  options: OcrOptions = {}
): Promise<PdfOcrResult> {
  if (typeof document === 'undefined') {
    return { text: '', ocrPages: 0, omittedPages: totalPages };
  }

  const maxPages = Math.max(1, Math.min(options.maxPages ?? DEFAULT_OCR_MAX_PAGES, 12));
  const limit = Math.min(totalPages, maxPages);
  const lang = options.lang || DEFAULT_OCR_LANG;
  const activeLabelRef = { current: `Running OCR (page 1/${limit})` };

  options.onProgress?.('Scanned PDF detected — starting OCR…');
  const worker = await createOcrWorker(lang, activeLabelRef, options.onProgress);
  const sections: string[] = [];

  try {
    for (let pageNum = 1; pageNum <= limit; pageNum += 1) {
      activeLabelRef.current = `Running OCR (page ${pageNum}/${limit})`;
      options.onProgress?.(`Rendering page ${pageNum}/${limit}…`);

      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const longestSide = Math.max(baseViewport.width, baseViewport.height, 1);
      const scale = Math.min(2, MAX_OCR_CANVAS_DIM / longestSide);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        }).promise;

        const recognized = await worker.recognize(canvas);
        const cleaned = normalizeOcrText(recognized?.data?.text || '');
        if (cleaned) {
          sections.push(`--- Page ${pageNum} (OCR) ---\n${cleaned}`);
        }
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }

    const omittedPages = Math.max(0, totalPages - limit);
    if (omittedPages > 0 && sections.length > 0) {
      sections.push(`*(${omittedPages} remaining scanned pages omitted — OCR limit is ${limit} pages per PDF)*`);
    }

    return {
      text: sections.join('\n\n'),
      ocrPages: limit,
      omittedPages,
    };
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}
