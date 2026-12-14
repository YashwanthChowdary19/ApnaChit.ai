import type { FaqPairInput } from '../types/rag';
import type { ExtractedPage } from './extract';

export interface TextChunkDraft {
  chunkIndex: number;
  text: string;
  charCount: number;
  page: number | null;
}

export interface ChunkingOptions {
  chunkSize: number;
  chunkOverlap: number;
}

const MIN_CHUNK_CHARS = 40;
const MAX_CHUNK_CHARS = 3900;

function isHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 120) return false;
  if (/^#{1,6}\s+\S/.test(trimmed)) return true;
  if (/^(section|chapter|part|article|rule)\s+\d+/i.test(trimmed)) return true;
  if (/^\d+(\.\d+)*\.?\s+[A-Z][\w\s,&()-]{2,80}$/.test(trimmed) && !/[.!?]$/.test(trimmed)) {
    return true;
  }
  if (
    trimmed.length >= 4 &&
    trimmed.length <= 70 &&
    trimmed === trimmed.toUpperCase() &&
    /[A-Z]/.test(trimmed) &&
    !/[.!?]$/.test(trimmed)
  ) {
    return true;
  }
  return false;
}

function normalizeHeadingText(line: string): string {
  return line.replace(/^#{1,6}\s+/, '').trim();
}

function splitIntoSentences(paragraph: string): string[] {
  const trimmed = paragraph.trim();
  if (!trimmed) return [];
  // Split at sentence-ending punctuation (English + Devanagari danda) followed by whitespace
  const parts = trimmed.split(/(?<=[.!?।])\s+(?=\S)/u);
  return parts.map((s) => s.trim()).filter(Boolean);
}

interface SectionBlock {
  heading: string | null;
  paragraphs: string[];
  page: number | null;
}

function segmentPagesIntoSections(pages: ExtractedPage[]): SectionBlock[] {
  const blocks: SectionBlock[] = [];
  let activeHeading: string | null = null;

  for (const pageEntry of pages) {
    const rawParagraphs = pageEntry.text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    let currentParagraphs: string[] = [];

    const flush = () => {
      if (currentParagraphs.length > 0) {
        blocks.push({
          heading: activeHeading,
          paragraphs: currentParagraphs,
          page: pageEntry.page,
        });
        currentParagraphs = [];
      }
    };

    for (const para of rawParagraphs) {
      const lines = para.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length === 1 && isHeadingLine(lines[0])) {
        flush();
        activeHeading = normalizeHeadingText(lines[0]);
        continue;
      }

      if (lines.length > 1 && isHeadingLine(lines[0])) {
        flush();
        activeHeading = normalizeHeadingText(lines[0]);
        const remainder = lines.slice(1).join('\n').trim();
        if (remainder) {
          currentParagraphs.push(remainder);
        }
        continue;
      }

      currentParagraphs.push(para);
    }

    flush();
  }

  return blocks;
}

function computeOverlapTail(units: string[], targetOverlap: number): string[] {
  if (targetOverlap <= 0 || units.length === 0) return [];
  const selected: string[] = [];
  let chars = 0;

  for (let i = units.length - 1; i >= 0; i -= 1) {
    const u = units[i];
    if (selected.length > 0 && chars + u.length + 1 > targetOverlap * 1.4) {
      break;
    }
    selected.unshift(u);
    chars += u.length + 1;
    if (chars >= targetOverlap) break;
  }

  return selected;
}

/**
 * Splits extracted pages into heading-prefixed, sentence-safe chunks respecting chunkSize and chunkOverlap.
 * Never splits mid-sentence, prefixes each chunk with its active section heading, and skips chunks < 40 chars.
 */
export function chunkExtractedPages(
  pages: ExtractedPage[],
  options: ChunkingOptions
): TextChunkDraft[] {
  const chunkSize = Math.max(200, Math.min(3000, Math.round(options.chunkSize || 900)));
  const chunkOverlap = Math.max(
    0,
    Math.min(Math.floor(chunkSize * 0.5), Math.round(options.chunkOverlap || 150))
  );

  const sections = segmentPagesIntoSections(pages);
  const drafts: TextChunkDraft[] = [];

  for (const section of sections) {
    const headingPrefix = section.heading ? `${section.heading}\n\n` : '';
    const effectiveLimit = Math.max(200, Math.min(MAX_CHUNK_CHARS, chunkSize) - headingPrefix.length);

    // Flatten paragraphs into units (paragraphs if they fit, otherwise sentences)
    const units: string[] = [];
    for (const para of section.paragraphs) {
      if (para.length <= effectiveLimit) {
        units.push(para);
      } else {
        const sentences = splitIntoSentences(para);
        for (const sent of sentences) {
          if (sent.length <= MAX_CHUNK_CHARS - headingPrefix.length) {
            units.push(sent);
          } else {
            // Hard fallback for extraordinarily long sentence without punctuation: split on word boundary
            const words = sent.split(/\s+/);
            let buf = '';
            for (const w of words) {
              if (buf && buf.length + w.length + 1 > effectiveLimit) {
                units.push(buf.trim());
                buf = w;
              } else {
                buf = buf ? `${buf} ${w}` : w;
              }
            }
            if (buf.trim()) units.push(buf.trim());
          }
        }
      }
    }

    let currentUnits: string[] = [];
    let currentLen = 0;

    const emitChunk = () => {
      if (currentUnits.length === 0) return;
      const body = currentUnits.join('\n\n').trim();
      if (!body) return;
      const fullText = headingPrefix
        ? body.startsWith(section.heading ?? '')
          ? body
          : `${headingPrefix}${body}`
        : body;
      const trimmed = fullText.trim().slice(0, MAX_CHUNK_CHARS);
      if (trimmed.length >= MIN_CHUNK_CHARS) {
        drafts.push({
          chunkIndex: drafts.length,
          text: trimmed,
          charCount: trimmed.length,
          page: section.page,
        });
      }
    };

    for (const unit of units) {
      const separatorLen = currentUnits.length > 0 ? 2 : 0;
      if (currentUnits.length > 0 && currentLen + separatorLen + unit.length > effectiveLimit) {
        emitChunk();
        const overlapUnits = computeOverlapTail(currentUnits, chunkOverlap);
        currentUnits = [...overlapUnits, unit];
        currentLen = currentUnits.join('\n\n').length;
      } else {
        currentUnits.push(unit);
        currentLen += separatorLen + unit.length;
      }
    }

    emitChunk();
  }

  // Re-index cleanly from 0
  return drafts.map((d, idx) => ({ ...d, chunkIndex: idx }));
}

/**
 * Turns FAQ Q&A pairs into 1 dedicated chunk per pair.
 */
export function chunkFaqPairs(pairs: FaqPairInput[]): TextChunkDraft[] {
  const drafts: TextChunkDraft[] = [];

  for (const pair of pairs) {
    const q = pair.question.trim();
    const a = pair.answer.trim();
    if (!q || !a) continue;
    const text = `Question: ${q}\nAnswer: ${a}`.slice(0, MAX_CHUNK_CHARS);
    if (text.length < MIN_CHUNK_CHARS) continue;
    drafts.push({
      chunkIndex: drafts.length,
      text,
      charCount: text.length,
      page: null,
    });
  }

  return drafts;
}
