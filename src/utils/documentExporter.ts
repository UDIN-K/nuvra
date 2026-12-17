import { extractSvgDimensions, sanitizeSvgMarkup } from './artifactPreview';
import { flashcardsToMarkdown, parseFlashcardsContent } from './flashcards';
import { parseMarkdownBlocks } from './messageParser';
import {
  extractTablesFromMarkdown,
  htmlToPlainMarkdown,
  normalizePdfText,
  parseInlineRuns,
  rowsToCsv,
  sanitizeFilename,
  splitMarkdownIntoSlides,
  stripInlineMarkdown,
  unwrapDocumentMarkdown,
  type ExportFormat,
} from './documentHelpers';

export interface ExportPayload {
  title: string;
  markdown: string;
  subtitle?: string;
  rawContent?: string;
  rawLanguage?: string;
}

const EMERALD_HEX = '059669';
const EMERALD_DARK_HEX = '064E3B';
const EMERALD_RGB: [number, number, number] = [5, 150, 105];
const CHARCOAL_RGB: [number, number, number] = [17, 24, 39];
const MUTED_RGB: [number, number, number] = [100, 116, 139];

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function resolveStructuredMarkdown(payload: ExportPayload): {
  markdown: string;
  svgSource?: string;
  rawLang?: string;
} {
  const lang = payload.rawLanguage?.toLowerCase();
  if (lang === 'svg' && payload.rawContent) {
    return {
      markdown: payload.markdown,
      svgSource: payload.rawContent,
      rawLang: 'svg',
    };
  }
  if ((lang === 'html' || lang === 'htm') && payload.rawContent) {
    const converted = htmlToPlainMarkdown(payload.rawContent);
    return {
      markdown: converted || payload.markdown,
      rawLang: 'html',
    };
  }
  if (lang === 'flashcards' && payload.rawContent) {
    return {
      markdown: payload.rawContent,
      rawLang: 'flashcards',
    };
  }
  if ((lang === 'csv' || lang === 'json') && payload.rawContent) {
    return {
      markdown: payload.rawContent,
      rawLang: lang,
    };
  }

  const unwrapped = unwrapDocumentMarkdown(payload.markdown);
  if (unwrapped.detectedType === 'svg') {
    return { markdown: payload.markdown, svgSource: unwrapped.markdown, rawLang: 'svg' };
  }
  if (unwrapped.detectedType === 'html') {
    return { markdown: htmlToPlainMarkdown(unwrapped.markdown), rawLang: 'html' };
  }
  if (unwrapped.detectedType === 'csv') {
    return { markdown: unwrapped.markdown, rawLang: 'csv' };
  }
  if (unwrapped.detectedType === 'flashcards') {
    return { markdown: unwrapped.markdown, rawLang: 'flashcards' };
  }
  return { markdown: unwrapped.markdown, rawLang: lang };
}

/**
 * Generates and downloads a PDF, DOCX, XLSX, CSV, PPTX, or Markdown file
 * completely client-side with lazy-loaded libraries (100% static-hosting compatible).
 */
export async function exportDocument(
  format: ExportFormat,
  payload: ExportPayload
): Promise<void> {
  const baseName = sanitizeFilename(payload.title || 'nuvra-document');

  switch (format) {
    case 'md': {
      const mdOutput =
        payload.rawLanguage?.toLowerCase() === 'flashcards' && payload.rawContent
          ? flashcardsToMarkdown(parseFlashcardsContent(payload.rawContent, payload.title))
          : payload.markdown;
      const blob = new Blob([mdOutput], { type: 'text/markdown;charset=utf-8' });
      downloadBlob(blob, `${baseName}.md`);
      return;
    }
    case 'csv': {
      exportToCsv(payload, baseName);
      return;
    }
    case 'xlsx': {
      await exportToXlsx(payload, baseName);
      return;
    }
    case 'docx': {
      await exportToDocx(payload, baseName);
      return;
    }
    case 'pptx': {
      await exportToPptx(payload, baseName);
      return;
    }
    case 'pdf': {
      await exportToPdf(payload, baseName);
      return;
    }
  }
}

function exportToCsv(payload: ExportPayload, baseName: string): void {
  const resolved = resolveStructuredMarkdown(payload);
  const tables = extractTablesFromMarkdown(resolved.markdown, resolved.rawLang);

  let rows: string[][] = [];
  if (tables.length === 1) {
    rows = [tables[0].headers, ...tables[0].rows];
  } else if (tables.length > 1) {
    tables.forEach((tbl, idx) => {
      if (idx > 0) rows.push([]);
      rows.push([tbl.name]);
      rows.push(tbl.headers, ...tbl.rows);
    });
  } else {
    const blocks = parseMarkdownBlocks(resolved.markdown);
    rows = [
      ['Section', 'Content'],
      ...blocks
        .filter((b) => b.type !== 'hr')
        .map((b) => {
          if (b.type === 'heading') return ['Heading', stripInlineMarkdown(b.text)];
          if (b.type === 'paragraph' || b.type === 'blockquote') {
            return [b.type === 'blockquote' ? 'Quote' : 'Text', stripInlineMarkdown(b.text)];
          }
          if (b.type === 'ul' || b.type === 'ol') {
            return ['List', b.items.map(stripInlineMarkdown).join('; ')];
          }
          if (b.type === 'code') return [`Code (${b.language})`, b.code];
          return ['Item', ''];
        }),
    ];
  }

  // Prepend UTF-8 BOM so Microsoft Excel detects Unicode properly
  const csv = `\uFEFF${rowsToCsv(rows)}`;
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${baseName}.csv`);
}

function neutralizeFormulaString(raw: string): string {
  return /^[=+\-\t\r@]/.test(raw) ? `'${raw}` : raw;
}

function toSafeExcelCell(raw: string, isHeader: boolean) {
  const trimmed = raw.trim();
  if (isHeader) {
    return {
      value: neutralizeFormulaString(raw),
      type: String,
      fontWeight: 'bold' as const,
      color: '#FFFFFF',
      backgroundColor: `#${EMERALD_HEX}`,
      wrap: true,
    };
  }
  // Keep numeric values numeric for spreadsheets, avoiding octal/ID strings like 00123
  if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      return { value: num, type: Number };
    }
  }
  // Never emit executable formulas from model output
  return {
    value: neutralizeFormulaString(raw),
    type: String,
    wrap: true,
  };
}

async function exportToXlsx(payload: ExportPayload, baseName: string): Promise<void> {
  const writeXlsxFile = (await import('write-excel-file/browser')).default;
  const resolved = resolveStructuredMarkdown(payload);
  let tables = extractTablesFromMarkdown(resolved.markdown, resolved.rawLang);

  if (tables.length === 0) {
    const blocks = parseMarkdownBlocks(resolved.markdown);
    tables = [
      {
        name: 'Document',
        headers: ['Type', 'Content'],
        rows: blocks
          .filter((b) => b.type !== 'hr')
          .map((b) => {
            if (b.type === 'heading') return [`H${b.level}`, stripInlineMarkdown(b.text)];
            if (b.type === 'ul' || b.type === 'ol') {
              return ['List', b.items.map(stripInlineMarkdown).join('\n')];
            }
            if (b.type === 'code') return [b.language || 'code', b.code];
            if (b.type === 'paragraph' || b.type === 'blockquote') {
              return [b.type, stripInlineMarkdown(b.text)];
            }
            return ['Row', ''];
          }),
      },
    ];
  }

  const sheets = tables.map((tbl) => {
    const colCount = Math.max(
      tbl.headers.length,
      ...tbl.rows.map((r) => r.length),
      1
    );
    const pad = (row: string[]) =>
      Array.from({ length: colCount }, (_, i) => row[i] ?? '');
    const headerRow = pad(tbl.headers);
    const bodyRows = tbl.rows.map(pad);

    const columns = Array.from({ length: colCount }, (_, colIdx) => {
      const maxLen = Math.max(
        headerRow[colIdx].length,
        ...bodyRows.slice(0, 100).map((r) => Math.min(r[colIdx].length, 60)),
        10
      );
      return { width: Math.min(Math.max(maxLen + 4, 14), 52) };
    });

    const data = [
      headerRow.map((cell) => toSafeExcelCell(cell, true)),
      ...bodyRows.map((row) => row.map((cell) => toSafeExcelCell(cell, false))),
    ];

    return {
      sheet: tbl.name,
      columns,
      data,
    };
  });

  const blob = await writeXlsxFile(sheets, {
    fontFamily: 'Calibri',
    fontSize: 11,
  }).toBlob();
  downloadBlob(blob, `${baseName}.xlsx`);
}

async function exportToDocx(payload: ExportPayload, baseName: string): Promise<void> {
  const {
    AlignmentType,
    BorderStyle,
    Document,
    HeadingLevel,
    Packer,
    Paragraph,
    ShadingType,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import('docx');

  const resolved = resolveStructuredMarkdown(payload);
  const docxMarkdown =
    resolved.rawLang === 'flashcards'
      ? flashcardsToMarkdown(parseFlashcardsContent(resolved.markdown, payload.title))
      : resolved.markdown;
  const blocks =
    resolved.rawLang === 'csv'
      ? [
          ...extractTablesFromMarkdown(resolved.markdown, 'csv').map((t) => ({
            type: 'table' as const,
            headers: t.headers,
            rows: t.rows,
          })),
        ]
      : parseMarkdownBlocks(docxMarkdown);

  const makeRuns = (text: string, sizeHalfPt = 21, color = '1F2937') =>
    parseInlineRuns(text).map(
      (run) =>
        new TextRun({
          text: run.text,
          bold: run.bold,
          italics: run.italic,
          font: run.code ? 'Consolas' : 'Calibri',
          size: run.code ? Math.max(sizeHalfPt - 2, 16) : sizeHalfPt,
          color: run.code ? EMERALD_DARK_HEX : color,
          shading: run.code
            ? { type: ShadingType.CLEAR, fill: 'ECFDF5', color: 'auto' }
            : undefined,
        })
    );

  const children: Array<InstanceType<typeof Paragraph> | InstanceType<typeof Table>> = [];

  const firstIsH1 = blocks[0]?.type === 'heading' && blocks[0].level === 1;
  if (!firstIsH1 && payload.title) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.TITLE,
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: payload.title,
            bold: true,
            size: 40,
            color: '111827',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  if (payload.subtitle) {
    children.push(
      new Paragraph({
        spacing: { after: 220 },
        children: [
          new TextRun({
            text: payload.subtitle,
            size: 18,
            color: '64748B',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  const headingMap = {
    1: { level: HeadingLevel.HEADING_1, size: 32, before: 260, after: 100 },
    2: { level: HeadingLevel.HEADING_2, size: 26, before: 220, after: 80 },
    3: { level: HeadingLevel.HEADING_3, size: 23, before: 180, after: 60 },
    4: { level: HeadingLevel.HEADING_4, size: 21, before: 140, after: 40 },
  } as const;

  for (const block of blocks) {
    if (block.type === 'heading') {
      const cfg = headingMap[block.level];
      children.push(
        new Paragraph({
          heading: cfg.level,
          spacing: { before: cfg.before, after: cfg.after },
          children: [
            new TextRun({
              text: stripInlineMarkdown(block.text),
              bold: true,
              size: cfg.size,
              color: '111827',
              font: 'Calibri',
            }),
          ],
        })
      );
    } else if (block.type === 'paragraph') {
      children.push(
        new Paragraph({
          spacing: { after: 130, line: 310 },
          children: makeRuns(block.text),
        })
      );
    } else if (block.type === 'blockquote') {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 140, line: 300 },
          indent: { left: 320, right: 200 },
          border: {
            left: { style: BorderStyle.SINGLE, size: 18, color: EMERALD_HEX, space: 10 },
          },
          shading: { type: ShadingType.CLEAR, fill: 'F4F4F5', color: 'auto' },
          children: makeRuns(block.text, 20, '3F3F46'),
        })
      );
    } else if (block.type === 'hr') {
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 120 },
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D4D4D8' },
          },
          children: [],
        })
      );
    } else if (block.type === 'ul') {
      for (const item of block.items) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 60, line: 300 },
            children: makeRuns(item),
          })
        );
      }
    } else if (block.type === 'ol') {
      block.items.forEach((item, idx) => {
        children.push(
          new Paragraph({
            indent: { left: 360, hanging: 240 },
            spacing: { after: 60, line: 300 },
            children: [
              new TextRun({ text: `${idx + 1}. `, bold: true, size: 21, color: '111827' }),
              ...makeRuns(item),
            ],
          })
        );
      });
    } else if (block.type === 'code') {
      const codeLines = block.code.split('\n');
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 140, line: 260 },
          shading: { type: ShadingType.CLEAR, fill: 'F4F4F5', color: 'auto' },
          border: {
            top: { style: BorderStyle.SINGLE, size: 4, color: 'E4E4E7' },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E4E4E7' },
            left: { style: BorderStyle.SINGLE, size: 12, color: 'A1A1AA' },
            right: { style: BorderStyle.SINGLE, size: 4, color: 'E4E4E7' },
          },
          indent: { left: 160, right: 160 },
          children: codeLines.flatMap((line, i) => [
            new TextRun({
              text: line || ' ',
              font: 'Consolas',
              size: 17,
              color: '18181B',
            }),
            ...(i < codeLines.length - 1 ? [new TextRun({ break: 1 })] : []),
          ]),
        })
      );
    } else if (block.type === 'table' && block.headers.length > 0) {
      const colCount = Math.max(
        block.headers.length,
        ...block.rows.map((r) => r.length),
        1
      );
      const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: 'D4D4D8' };
      const borders = {
        top: cellBorder,
        bottom: cellBorder,
        left: cellBorder,
        right: cellBorder,
      };
      const headerRow = new TableRow({
        tableHeader: true,
        children: Array.from({ length: colCount }, (_, i) => {
          return new TableCell({
            borders,
            shading: { type: ShadingType.CLEAR, fill: EMERALD_HEX, color: 'auto' },
            margins: { top: 100, bottom: 100, left: 120, right: 120 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: stripInlineMarkdown(block.headers[i] ?? ''),
                    bold: true,
                    color: 'FFFFFF',
                    size: 19,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          });
        }),
      });

      const bodyRows = block.rows.map(
        (row, rIdx) =>
          new TableRow({
            children: Array.from({ length: colCount }, (_, i) => {
              return new TableCell({
                borders,
                shading:
                  rIdx % 2 === 1
                    ? { type: ShadingType.CLEAR, fill: 'F9FAFB', color: 'auto' }
                    : undefined,
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: [
                  new Paragraph({
                    children: makeRuns(row[i] ?? '', 18, '1F2937'),
                  }),
                ],
              });
            }),
          })
      );

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [headerRow, ...bodyRows],
        })
      );
      children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
    }
  }

  const doc = new Document({
    creator: 'Nuvra Studio',
    title: payload.title,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `${baseName}.docx`);
}

async function exportToPptx(payload: ExportPayload, baseName: string): Promise<void> {
  const PptxGenJS = (await import('pptxgenjs')).default;
  const resolved = resolveStructuredMarkdown(payload);
  const pptxMarkdown =
    resolved.rawLang === 'flashcards'
      ? flashcardsToMarkdown(parseFlashcardsContent(resolved.markdown, payload.title))
      : resolved.markdown;
  const slides = splitMarkdownIntoSlides(
    pptxMarkdown,
    payload.title || 'Presentation',
    payload.subtitle || 'Generated with Nuvra Studio'
  );

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9'; // 10 x 5.625 in
  pptx.author = 'Nuvra Studio';
  pptx.title = payload.title || 'Presentation';

  const total = slides.length;

  slides.forEach((slideData, idx) => {
    const slide = pptx.addSlide();

    if (slideData.isCover) {
      slide.background = { color: '111315' };
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.8,
        y: 1.45,
        w: 1.0,
        h: 0.08,
        fill: { color: '10B981' },
        line: { type: 'none' },
      });
      slide.addText(slideData.title.slice(0, 140), {
        x: 0.8,
        y: 1.75,
        w: 8.4,
        h: 1.6,
        fontSize: 36,
        bold: true,
        color: 'F9FAFB',
        fontFace: 'Calibri',
        valign: 'top',
      });
      if (slideData.subtitle) {
        slide.addText(slideData.subtitle.slice(0, 220), {
          x: 0.8,
          y: 3.45,
          w: 8.0,
          h: 0.8,
          fontSize: 16,
          color: 'A1A1AA',
          fontFace: 'Calibri',
          valign: 'top',
        });
      }
      slide.addText('Nuvra Studio', {
        x: 0.8,
        y: 5.0,
        w: 4.0,
        h: 0.3,
        fontSize: 10,
        color: '6EE7B7',
        fontFace: 'Calibri',
      });
      return;
    }

    // Content slide
    slide.background = { color: 'FFFFFF' };
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 10,
      h: 0.08,
      fill: { color: EMERALD_HEX },
      line: { type: 'none' },
    });

    slide.addText(slideData.title.slice(0, 110), {
      x: 0.65,
      y: 0.35,
      w: 8.7,
      h: 0.65,
      fontSize: 24,
      bold: true,
      color: '111827',
      fontFace: 'Calibri',
      valign: 'middle',
    });

    let cursorY = 1.1;

    if (slideData.subtitle) {
      slide.addText(slideData.subtitle.slice(0, 160), {
        x: 0.65,
        y: cursorY,
        w: 8.7,
        h: 0.38,
        fontSize: 13,
        color: EMERALD_HEX,
        bold: true,
        fontFace: 'Calibri',
      });
      cursorY += 0.44;
    }

    if (slideData.paragraphs.length > 0) {
      const joined = slideData.paragraphs.slice(0, 3).join('\n\n').slice(0, 650);
      const height = Math.min(Math.max(0.55, Math.ceil(joined.length / 95) * 0.3), 1.5);
      slide.addText(joined, {
        x: 0.65,
        y: cursorY,
        w: 8.7,
        h: height,
        fontSize: 14,
        color: '374151',
        fontFace: 'Calibri',
        valign: 'top',
      });
      cursorY += height + 0.15;
    }

    if (slideData.bullets.length > 0 && cursorY < 4.7) {
      const remainingH = Math.max(0.8, 4.95 - cursorY);
      const items = slideData.bullets.slice(0, 8).map((b) => ({
        text: b.slice(0, 220),
        options: {
          bullet: { code: '2022', color: EMERALD_HEX },
          paraSpaceAfter: 8,
          fontSize: slideData.bullets.length > 5 ? 13 : 15,
          color: '1F2937',
          fontFace: 'Calibri',
        },
      }));
      slide.addText(items, {
        x: 0.65,
        y: cursorY,
        w: 8.7,
        h: slideData.table ? Math.min(remainingH, 1.8) : remainingH,
        valign: 'top',
      });
      cursorY += slideData.table ? 1.9 : remainingH;
    }

    if (slideData.table && cursorY < 4.6) {
      const maxRows = Math.min(slideData.table.rows.length, 8);
      const colCount = Math.max(slideData.table.headers.length, 1);
      const tableRows = [
        slideData.table.headers.map((h) => ({
          text: h.slice(0, 60),
          options: {
            bold: true,
            color: 'FFFFFF',
            fill: { color: EMERALD_HEX },
            fontSize: 11,
            fontFace: 'Calibri',
          },
        })),
        ...slideData.table.rows.slice(0, maxRows).map((r, rIdx) =>
          Array.from({ length: colCount }, (_, cIdx) => ({
            text: (r[cIdx] ?? '').slice(0, 90),
            options: {
              color: '1F2937',
              fill: { color: rIdx % 2 === 1 ? 'F4F4F5' : 'FFFFFF' },
              fontSize: 10.5,
              fontFace: 'Calibri',
            },
          }))
        ),
      ];
      slide.addTable(tableRows, {
        x: 0.65,
        y: cursorY,
        w: 8.7,
        border: { pt: 0.5, color: 'D4D4D8' },
        margin: [4, 6, 4, 6],
      });
    } else if (slideData.code && !slideData.table && cursorY < 4.6) {
      const snippet = slideData.code.content.split('\n').slice(0, 14).join('\n').slice(0, 1100);
      slide.addText(snippet, {
        x: 0.65,
        y: cursorY,
        w: 8.7,
        h: Math.max(1.2, 4.9 - cursorY),
        fontFace: 'Consolas',
        fontSize: 10.5,
        color: 'E4E4E7',
        fill: { color: '18181B' },
        margin: [10, 12, 10, 12],
        valign: 'top',
      });
    }

    // Footer
    slide.addText(`${idx + 1} / ${total}`, {
      x: 8.4,
      y: 5.18,
      w: 0.95,
      h: 0.25,
      fontSize: 9.5,
      color: '9CA3AF',
      align: 'right',
      fontFace: 'Calibri',
    });
  });

  const output = (await pptx.write({ outputType: 'blob' })) as Blob;
  downloadBlob(output, `${baseName}.pptx`);
}

export async function rasterizeSvgToPng(
  svgSource: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  try {
    const safeSvg = sanitizeSvgMarkup(svgSource);
    if (!safeSvg) return null;

    const { width, height } = extractSvgDimensions(safeSvg);
    const blob = new Blob([safeSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('SVG load failed'));
        image.src = url;
      });
      const scale = Math.min(2, Math.max(1, 1600 / Math.max(width, height, 1)));
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(Math.max(Math.round(width * scale), 64), 2400);
      canvas.height = Math.min(Math.max(Math.round(height * scale), 64), 2400);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return { dataUrl: canvas.toDataURL('image/png'), width, height };
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

export async function exportSvgToPng(svgSource: string, title: string): Promise<void> {
  const raster = await rasterizeSvgToPng(svgSource);
  if (!raster) {
    throw new Error('Could not convert SVG to PNG image.');
  }
  const base64 = raster.dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  downloadBlob(
    new Blob([bytes], { type: 'image/png' }),
    `${sanitizeFilename(title || 'vector-graphic')}.png`
  );
}

async function exportToPdf(payload: ExportPayload, baseName: string): Promise<void> {
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableMod.default;
  const resolved = resolveStructuredMarkdown(payload);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const marginTop = 18;
  const marginBottom = 18;
  const contentWidth = pageWidth - marginX * 2;
  let y = marginTop;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - marginBottom) {
      doc.addPage();
      y = marginTop;
    }
  };

  // Top emerald accent bar on page 1
  doc.setFillColor(...EMERALD_RGB);
  doc.rect(0, 0, pageWidth, 2.2, 'F');

  // If SVG artifact, embed rasterized vector graphic cleanly
  if (resolved.svgSource) {
    const raster = await rasterizeSvgToPng(resolved.svgSource);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(...CHARCOAL_RGB);
    doc.text(normalizePdfText(payload.title || 'Vector Graphic'), marginX, y);
    y += 8;

    if (raster) {
      const ratio = raster.height / raster.width;
      const drawW = contentWidth;
      const drawH = Math.min(drawW * ratio, pageHeight - marginTop - marginBottom - 20);
      const finalW = drawH / ratio;
      doc.addImage(raster.dataUrl, 'PNG', marginX + (contentWidth - finalW) / 2, y, finalW, drawH);
      downloadBlob(doc.output('blob'), `${baseName}.pdf`);
      return;
    }
  }

  const effectiveMarkdown =
    resolved.rawLang === 'flashcards'
      ? flashcardsToMarkdown(parseFlashcardsContent(resolved.markdown, payload.title))
      : resolved.markdown;

  const blocks =
    resolved.rawLang === 'csv'
      ? extractTablesFromMarkdown(resolved.markdown, 'csv').map((t) => ({
          type: 'table' as const,
          headers: t.headers,
          rows: t.rows,
        }))
      : parseMarkdownBlocks(effectiveMarkdown);

  const firstIsH1 = blocks[0]?.type === 'heading' && blocks[0].level === 1;
  if (!firstIsH1 && payload.title) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.setTextColor(...CHARCOAL_RGB);
    const titleLines = doc.splitTextToSize(normalizePdfText(payload.title), contentWidth) as string[];
    doc.text(titleLines, marginX, y);
    y += titleLines.length * 7.5 + 1.5;
  }

  if (payload.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...MUTED_RGB);
    const subLines = doc.splitTextToSize(normalizePdfText(payload.subtitle), contentWidth) as string[];
    doc.text(subLines, marginX, y);
    y += subLines.length * 4.5 + 3;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 5;
  }

  const writeWrapped = (
    rawText: string,
    opts: {
      size?: number;
      font?: 'helvetica' | 'courier';
      style?: 'normal' | 'bold' | 'italic';
      color?: [number, number, number];
      indent?: number;
      lineHeight?: number;
      spaceAfter?: number;
    } = {}
  ) => {
    const size = opts.size ?? 10.5;
    const indent = opts.indent ?? 0;
    const lineHeight = opts.lineHeight ?? size * 0.47;
    doc.setFont(opts.font ?? 'helvetica', opts.style ?? 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...(opts.color ?? [31, 41, 55]));

    const paragraphs = normalizePdfText(rawText).split('\n');
    for (const para of paragraphs) {
      if (!para.trim()) {
        y += lineHeight * 0.6;
        continue;
      }
      const lines = doc.splitTextToSize(para, contentWidth - indent) as string[];
      for (const line of lines) {
        ensureSpace(lineHeight + 1);
        doc.text(line, marginX + indent, y);
        y += lineHeight;
      }
    }
    y += opts.spaceAfter ?? 2.8;
  };

  for (const block of blocks) {
    if (block.type === 'heading') {
      const sizeMap = { 1: 16.5, 2: 13.5, 3: 11.8, 4: 10.8 } as const;
      const beforeMap = { 1: 5, 2: 4, 3: 3, 4: 2 } as const;
      y += y === marginTop ? 0 : beforeMap[block.level];
      ensureSpace(12);
      writeWrapped(stripInlineMarkdown(block.text), {
        size: sizeMap[block.level],
        style: 'bold',
        color: CHARCOAL_RGB,
        spaceAfter: 2.4,
      });
    } else if (block.type === 'paragraph') {
      writeWrapped(stripInlineMarkdown(block.text), { size: 10.2, spaceAfter: 3 });
    } else if (block.type === 'blockquote') {
      const text = normalizePdfText(stripInlineMarkdown(block.text));
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9.8);
      const lines = doc.splitTextToSize(text, contentWidth - 8) as string[];
      const boxH = lines.length * 4.8 + 4;
      ensureSpace(boxH + 3);
      doc.setFillColor(244, 244, 245);
      doc.rect(marginX, y - 3.5, contentWidth, boxH, 'F');
      doc.setFillColor(...EMERALD_RGB);
      doc.rect(marginX, y - 3.5, 1.2, boxH, 'F');
      doc.setTextColor(63, 63, 70);
      for (const line of lines) {
        doc.text(line, marginX + 4.5, y + 0.5);
        y += 4.8;
      }
      y += 4;
    } else if (block.type === 'hr') {
      ensureSpace(6);
      doc.setDrawColor(212, 212, 216);
      doc.setLineWidth(0.3);
      doc.line(marginX, y, pageWidth - marginX, y);
      y += 5;
    } else if (block.type === 'ul') {
      for (const item of block.items) {
        const clean = normalizePdfText(stripInlineMarkdown(item));
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10.2);
        const lines = doc.splitTextToSize(clean, contentWidth - 6) as string[];
        ensureSpace(lines.length * 4.8 + 1.5);
        doc.setFillColor(...EMERALD_RGB);
        doc.circle(marginX + 2, y - 1.2, 0.7, 'F');
        doc.setTextColor(31, 41, 55);
        lines.forEach((line) => {
          ensureSpace(5);
          doc.text(line, marginX + 5.5, y);
          y += 4.8;
        });
        y += 0.8;
      }
      y += 2;
    } else if (block.type === 'ol') {
      block.items.forEach((item, idx) => {
        const clean = normalizePdfText(stripInlineMarkdown(item));
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10.2);
        const lines = doc.splitTextToSize(clean, contentWidth - 7) as string[];
        ensureSpace(lines.length * 4.8 + 1.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...CHARCOAL_RGB);
        doc.text(`${idx + 1}.`, marginX + 0.5, y);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(31, 41, 55);
        lines.forEach((line) => {
          ensureSpace(5);
          doc.text(line, marginX + 6.5, y);
          y += 4.8;
        });
        y += 0.8;
      });
      y += 2;
    } else if (block.type === 'code') {
      doc.setFont('courier', 'normal');
      doc.setFontSize(8.5);
      const rawLines = normalizePdfText(block.code).split('\n');
      const wrapped: string[] = [];
      for (const rl of rawLines) {
        const split = doc.splitTextToSize(rl || ' ', contentWidth - 6) as string[];
        wrapped.push(...split);
      }
      const lineH = 3.9;
      for (let i = 0; i < wrapped.length; i += 1) {
        ensureSpace(lineH + 2);
        doc.setFillColor(244, 244, 245);
        doc.rect(marginX, y - 3, contentWidth, lineH + 0.5, 'F');
        doc.setTextColor(24, 24, 27);
        doc.text(wrapped[i], marginX + 3, y);
        y += lineH;
      }
      y += 4;
    } else if (block.type === 'table' && block.headers.length > 0) {
      ensureSpace(22);
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX, top: marginTop, bottom: marginBottom },
        head: [block.headers.map((h) => normalizePdfText(stripInlineMarkdown(h)))],
        body: block.rows.map((r) =>
          block.headers.map((_, i) => normalizePdfText(stripInlineMarkdown(r[i] ?? '')))
        ),
        styles: {
          font: 'helvetica',
          fontSize: 8.8,
          cellPadding: 2.4,
          textColor: [31, 41, 55],
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: EMERALD_RGB,
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
      });
      const lastY = (doc as unknown as { lastAutoTable?: { finalY?: number } })
        .lastAutoTable?.finalY;
      y = (typeof lastY === 'number' ? lastY : y + 20) + 5;
    }
  }

  // Footer with page numbers
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Nuvra Studio', marginX, pageHeight - 9);
    doc.text(`Page ${p} of ${pageCount}`, pageWidth - marginX, pageHeight - 9, {
      align: 'right',
    });
  }

  const blob = doc.output('blob');
  downloadBlob(blob, `${baseName}.pdf`);
}
