import { textChunkingService } from '../services/documents/textChunking.service';

describe('TextChunkingService', () => {
  it('returns empty array for empty or whitespace-only pages', () => {
    const chunks = textChunkingService.chunkPages([
      { page: 1, text: '   \n\t  ' },
      { page: 2, text: '' },
    ]);

    expect(chunks).toEqual([]);
  });

  it('retains short pages that may contain important facts', () => {
    const chunks = textChunkingService.chunkPages([
      { page: 1, text: 'Short title.' },
    ]);

    expect(chunks).toEqual([{ chunkIndex: 0, content: 'Short title.', pageNumber: 1 }]);
  });

  it('preserves page numbers and increments chunkIndex across pages without bleeding overlap', () => {
    const sentenceA = 'First page contains important architectural details about the system. ';
    const sentenceB = 'Second page discusses deployment and database indexing strategies. ';
    const page1Text = sentenceA.repeat(45); // > 2800 chars -> splits into multiple chunks
    const page2Text = sentenceB.repeat(2);  // < 2800 chars, > 50 chars -> single chunk

    const chunks = textChunkingService.chunkPages([
      { page: 1, text: page1Text },
      { page: 2, text: page2Text },
    ]);

    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks.map((c) => c.chunkIndex)).toEqual(chunks.map((_, i) => i));

    const page1Chunks = chunks.filter((c) => c.pageNumber === 1);
    const page2Chunks = chunks.filter((c) => c.pageNumber === 2);

    expect(page1Chunks.length).toBeGreaterThanOrEqual(2);
    expect(page2Chunks).toHaveLength(1);
    expect(page2Chunks[0].content).not.toContain('First page');
  });

  it('bounds oversized sentences and does not emit an overlap-only chunk', () => {
    const text = 'x'.repeat(5200);
    const chunks = textChunkingService.chunkPages([{ page: 7, text }]);
    expect(chunks.map((chunk) => chunk.content.length)).toEqual([2800, 2800]);
    expect(chunks[1].content.slice(0, 400)).toBe(chunks[0].content.slice(-400));
    expect(chunks.every((chunk) => chunk.pageNumber === 7)).toBe(true);
  });

  it('does not repeat a page that exactly fits the character cap', () => {
    const chunks = textChunkingService.chunkPages([{ page: 1, text: 'x'.repeat(2800) }]);
    expect(chunks).toHaveLength(1);
  });

  it('strips control characters and collapses whitespace', () => {
    const dirtyText =
      'Hello\x00world.\n\n   This   is   a   clean   sentence   with   enough   length   to   be   kept.';
    const chunks = textChunkingService.chunkPages([{ page: 3, text: dirtyText }]);

    expect(chunks).toHaveLength(1);
    expect(chunks[0].pageNumber).toBe(3);
    expect(chunks[0].content).not.toMatch(/[\x00-\x08\x0B-\x1F]/);
    expect(chunks[0].content).not.toMatch(/\s{2,}/);
  });
});
