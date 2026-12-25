/**
 * Page-bounded, sentence-aware sliding windows. Tokens are approximated
 * as four characters; the character cap applies even to very long sentences.
 */
const TARGET_CHARS = 700 * 4;
const OVERLAP_CHARS = 100 * 4;

interface PageText {
  page: number;
  text: string;
}

interface Chunk {
  chunkIndex: number;
  content: string;
  pageNumber: number;
}

class TextChunkingService {
  chunkPages(pages: PageText[]): Chunk[] {
    const chunks: Chunk[] = [];
    for (const { page, text } of pages) {
      const cleaned = this.cleanText(text);
      let start = 0;
      while (start < cleaned.length) {
        const limit = Math.min(start + TARGET_CHARS, cleaned.length);
        const end = limit === cleaned.length ? limit : this.findBoundary(cleaned, start, limit);
        const content = cleaned.slice(start, end).trim();
        if (content) {
          chunks.push({ chunkIndex: chunks.length, content, pageNumber: page });
        }
        if (end === cleaned.length) break;
        // Keep up to 400 characters, without crossing page boundaries or
        // producing an overlap-only trailing chunk.
        const overlapStart = Math.max(start + 1, end - OVERLAP_CHARS);
        const nextSpace = cleaned.indexOf(' ', overlapStart);
        start = nextSpace >= overlapStart && nextSpace < end ? nextSpace + 1 : overlapStart;
      }
    }
    return chunks;
  }

  private findBoundary(text: string, start: number, limit: number): number {
    const minimum = start + Math.floor(TARGET_CHARS * 0.75);
    const tail = text.slice(minimum, limit);
    // Prefer the last sentence boundary, then the last word boundary.
    let sentenceEnd = -1;
    for (const match of tail.matchAll(/[.!?](?=\s|$)/g)) {
      sentenceEnd = minimum + match.index! + 1;
    }
    if (sentenceEnd > minimum) return sentenceEnd;
    const wordEnd = text.lastIndexOf(' ', limit);
    return wordEnd > minimum ? wordEnd : limit;
  }

  private cleanText(text: string): string {
    return text
      .replace(/[\x00-\x08\x0B-\x1F]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

export const textChunkingService = new TextChunkingService();
