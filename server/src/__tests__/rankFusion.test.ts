import { reciprocalRankFusion } from '../services/embeddings/rankFusion';

const chunk = (id: string, index: number) => ({ id, chunk_index: index });

describe('reciprocal rank fusion', () => {
  it('prioritizes agreement without comparing incompatible score scales', () => {
    const a = chunk('a', 0);
    const b = chunk('b', 1);
    const c = chunk('c', 2);
    const result = reciprocalRankFusion([[a, b], [c, b]], 3);
    expect(result.map((item) => item.id)).toEqual(['b', 'a', 'c']);
  });

  it('deduplicates ids, preserves the strongest branch and uses a deterministic tie-break', () => {
    const a = chunk('a', 3);
    const b = chunk('b', 2);
    expect(reciprocalRankFusion([[a, a], [b]], 5)).toEqual([b, a]);
  });

  it('keeps lexical-only or semantic-only results, and limits the final context count', () => {
    const a = chunk('a', 0);
    const b = chunk('b', 1);
    expect(reciprocalRankFusion([[], [a, b]], 1)).toEqual([a]);
    expect(reciprocalRankFusion([[a, b], []], 5)).toEqual([a, b]);
    expect(reciprocalRankFusion([[], []], 5)).toEqual([]);
    expect(() => reciprocalRankFusion([], 0)).toThrow('positive integer');
  });
});
