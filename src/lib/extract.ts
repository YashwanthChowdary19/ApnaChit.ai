import mammoth from 'mammoth';

export const MAX_KB_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_KB_EXTENSIONS = ['.pdf', '.docx', '.txt', '.md'] as const;

export const ALLOWED_KB_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
  'text/x-markdown',
] as const;

export interface ExtractedPage {
  page: number | null;
  text: string;
}

export interface ExtractedDocumentText {
  pages: ExtractedPage[];
  fullText: string;
  usedOcrFallback: boolean;
}

export function getExtension(fileName: string): string {
  const lower = fileName.trim().toLowerCase();
  const idx = lower.lastIndexOf('.');
  return idx >= 0 ? lower.slice(idx) : '';
}

export function inferCanonicalMimeType(file: File): string | null {
  const ext = getExtension(file.name);
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.docx') {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (ext === '.md') return 'text/markdown';
  if (ext === '.txt') return 'text/plain';

  if ((ALLOWED_KB_MIME_TYPES as readonly string[]).includes(file.type)) {
    return file.type;
  }
  return null;
}

export function validateKbFile(file: File): {
  valid: boolean;
  mimeType: string | null;
  error?: string;
} {
  const ext = getExtension(file.name);
  if (!(ALLOWED_KB_EXTENSIONS as readonly string[]).includes(ext)) {
    return {
      valid: false,
      mimeType: null,
      error: 'Only PDF, DOCX, TXT, and MD files are supported.',
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      mimeType: null,
      error: 'The selected file is empty.',
    };
  }

  if (file.size > MAX_KB_FILE_BYTES) {
    return {
      valid: false,
      mimeType: null,
      error: 'File exceeds the 10 MB maximum size limit.',
    };
  }

  const mimeType = inferCanonicalMimeType(file);
  if (!mimeType) {
    return {
      valid: false,
      mimeType: null,
      error: 'Unsupported file format. Please upload PDF, DOCX, TXT, or MD.',
    };
  }

  return { valid: true, mimeType };
}

export async function computeSha256Hex(input: ArrayBuffer | string): Promise<string> {
  const buffer =
    typeof input === 'string' ? new TextEncoder().encode(input).buffer : input;
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Cleans raw extracted text: normalizes line endings, collapses excessive spaces/blank lines,
 * and strips repeated page headers/footers across multi-page documents.
 */
export function cleanExtractedPages(pages: ExtractedPage[]): ExtractedPage[] {
  const normalized = pages.map((p) => ({
    page: p.page,
    lines: p.text
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n[ \t]+/g, '\n')
      .split('\n')
      .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim()),
  }));

  // Strip repeated short headers/footers when there are >= 3 pages
  if (normalized.length >= 3) {
    const headerCounts = new Map<string, number>();
    const footerCounts = new Map<string, number>();

    for (const p of normalized) {
      const nonEmpty = p.lines.filter(Boolean);
      if (nonEmpty.length < 3) continue;
      const first = nonEmpty[0].replace(/\d+/g, '#');
      const last = nonEmpty[nonEmpty.length - 1].replace(/\d+/g, '#');
      if (first.length <= 90) {
        headerCounts.set(first, (headerCounts.get(first) ?? 0) + 1);
      }
      if (last.length <= 90) {
        footerCounts.set(last, (footerCounts.get(last) ?? 0) + 1);
      }
    }

    const threshold = Math.ceil(normalized.length * 0.6);
    for (const p of normalized) {
      const nonEmptyIndices: number[] = [];
      p.lines.forEach((line, idx) => {
        if (line) nonEmptyIndices.push(idx);
      });
      if (nonEmptyIndices.length < 3) continue;

      const firstIdx = nonEmptyIndices[0];
      const lastIdx = nonEmptyIndices[nonEmptyIndices.length - 1];
      const firstKey = p.lines[firstIdx].replace(/\d+/g, '#');
      const lastKey = p.lines[lastIdx].replace(/\d+/g, '#');

      if ((headerCounts.get(firstKey) ?? 0) >= threshold) {
        p.lines[firstIdx] = '';
      }
      if ((footerCounts.get(lastKey) ?? 0) >= threshold) {
        p.lines[lastIdx] = '';
      }
    }
  }

  return normalized
    .map((p) => ({
      page: p.page,
      text: p.lines
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim(),
    }))
    .filter((p) => p.text.length > 0);
}

export function cleanPlainText(raw: string): string {
  const cleaned = cleanExtractedPages([{ page: null, text: raw }]);
  return cleaned.map((p) => p.text).join('\n\n');
}

let pdfWorkerConfigured = false;

async function extractPdfPages(buffer: ArrayBuffer): Promise<ExtractedPage[]> {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfWorkerConfigured) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
    pdfWorkerConfigured = true;
  }

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer.slice(0)) });
  const pdf = await loadingTask.promise;

  const pages: ExtractedPage[] = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const parts: string[] = [];
    let lastY: number | null = null;

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const textItem = item as { str: string; hasEOL?: boolean; transform?: number[] };
      const currentY = Array.isArray(textItem.transform) ? textItem.transform[5] : null;
      if (lastY !== null && currentY !== null && Math.abs(currentY - lastY) > 6) {
        parts.push('\n');
      }
      parts.push(textItem.str);
      if (textItem.hasEOL) {
        parts.push('\n');
      } else {
        parts.push(' ');
      }
      if (currentY !== null) lastY = currentY;
    }

    const pageText = parts.join('').trim();
    if (pageText) {
      pages.push({ page: pageNum, text: pageText });
    }
  }

  return pages;
}

function parseTranscribedPdfPages(rawText: string): ExtractedPage[] {
  const markerRegex = /^---\s*Page\s+(\d+)\s*---$/gim;
  const matches = [...rawText.matchAll(markerRegex)];
  if (matches.length === 0) {
    return [{ page: 1, text: rawText.trim() }];
  }

  const pages: ExtractedPage[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const pageNum = Number(match[1]) || i + 1;
    const start = (match.index ?? 0) + match[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? rawText.length) : rawText.length;
    const slice = rawText.slice(start, end).trim();
    if (slice) {
      pages.push({ page: pageNum, text: slice });
    }
  }

  return pages.length > 0 ? pages : [{ page: 1, text: rawText.trim() }];
}

async function transcribeScannedPdfViaServer(
  buffer: ArrayBuffer,
  fileName: string
): Promise<ExtractedPage[]> {
  const base64Pdf = arrayBufferToBase64(buffer);
  const response = await fetch('/api/rag/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ base64Pdf, fileName }),
  });

  if (!response.ok) {
    let errMsg = 'Failed to transcribe scanned PDF.';
    try {
      const data = (await response.json()) as { error?: string };
      if (data.error) errMsg = data.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  const payload = (await response.json()) as { text?: string };
  if (!payload.text || !payload.text.trim()) {
    throw new Error('Could not extract readable text from this PDF.');
  }

  return parseTranscribedPdfPages(payload.text);
}

/**
 * Extracts and cleans text from a PDF, DOCX, TXT, or MD file/buffer in the browser.
 * Falls back to server-side Gemini transcription for scanned PDFs with near-empty text.
 */
export async function extractDocumentText(params: {
  buffer: ArrayBuffer;
  fileName: string;
  mimeType: string;
  onScannedPdfFallback?: () => void;
}): Promise<ExtractedDocumentText> {
  const { buffer, fileName, mimeType, onScannedPdfFallback } = params;
  const ext = getExtension(fileName);

  let rawPages: ExtractedPage[] = [];
  let usedOcrFallback = false;

  if (ext === '.pdf' || mimeType === 'application/pdf') {
    rawPages = await extractPdfPages(buffer);
    const nonSpaceLength = rawPages
      .map((p) => p.text)
      .join('')
      .replace(/\s+/g, '').length;

    if (nonSpaceLength < 80) {
      usedOcrFallback = true;
      onScannedPdfFallback?.();
      rawPages = await transcribeScannedPdfViaServer(buffer, fileName);
    }
  } else if (
    ext === '.docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    rawPages = [{ page: null, text: result.value ?? '' }];
  } else {
    const text = new TextDecoder('utf-8').decode(buffer);
    rawPages = [{ page: null, text }];
  }

  const cleanedPages = cleanExtractedPages(rawPages);
  const fullText = cleanedPages.map((p) => p.text).join('\n\n').trim();

  if (!fullText) {
    throw new Error('No readable text could be extracted from this file.');
  }

  return {
    pages: cleanedPages,
    fullText,
    usedOcrFallback,
  };
}
