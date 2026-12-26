import { rerankEvidence } from '../services/embeddings/evidenceReranker';

const chunk = (id: string, content: string) => ({ id, content, page_number: Number(id.slice(1)) || 1 });

describe('local evidence reranker', () => {
  it('can promote evidence outside the original context cutoff without changing metadata', () => {
    const candidates = Array.from({ length: 6 }, (_, i) => chunk('c' + i, 'Database maintenance and unrelated status notes.'));
    const evidence = chunk('c7', 'Database connection pool permits thirty concurrent connections.');
    candidates.push(evidence);
    const result = rerankEvidence(candidates, 'database connection pool concurrent connections', 5);
    expect(result[0]).toBe(evidence);
    expect(result).toHaveLength(5);
    expect(candidates[6]).toBe(evidence);
  });

  it('distinguishes a whole incident identifier from a prefix or split mention', () => {
    const candidates = [chunk('c1', 'INC-7420; INC and 742 are unrelated.'), chunk('c2', 'Code INC-742 means the lease expired.')];
    expect(rerankEvidence(candidates, 'What is INC-742?', 2)).toEqual([candidates[1], candidates[0]]);
  });

  it('uses local co-occurrence rather than repeated query words', () => {
    const distant = chunk('c1', 'retention ' + 'unrelated '.repeat(20) + 'backup');
    const filler = chunk('c2', 'retention '.repeat(30));
    const adjacent = chunk('c3', 'backup retention');
    // Adjacent and distant both have coverage; rank prior and proximity are
    // both considered. Place adjacent immediately after distant for this tie-break.
    expect(rerankEvidence([distant, adjacent, filler], 'backup retention', 3)[0]).toBe(adjacent);
  });

  it('preserves rank for no overlap or stop-word-only queries', () => {
    const candidates = [chunk('c1', 'Synonyms'), chunk('c2', 'Paraphrases')];
    expect(rerankEvidence(candidates, 'unknown', 2)).toEqual(candidates);
    expect(rerankEvidence(candidates, 'what is the', 2)).toEqual(candidates);
  });

  it('handles empty input, Unicode normalization, deduplication and invalid limits', () => {
    const a = chunk('c1', 'unrelated');
    const b = chunk('c2', 'ＣＯＤＥ-１２３');
    expect(rerankEvidence([a, b, b], 'code-123', 5)).toEqual([b, a]);
    expect(rerankEvidence([], 'query', 5)).toEqual([]);
    expect(() => rerankEvidence([a], 'query', 0)).toThrow('positive integer');
  });
});
