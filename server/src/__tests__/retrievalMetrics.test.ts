import { scoreCase, summarizeRetrieval } from '../evaluation/retrievalMetrics';

describe('retrieval evaluation', () => {
  it('computes Recall@K, Precision@K, MRR and hit rate from hand-labeled chunks', () => {
    const result = summarizeRetrieval([
      { id: 'multi', relevantChunkIndices: [3, 4], retrievedChunkIndices: [9, 4, 3, 8] },
      { id: 'miss', relevantChunkIndices: [1], retrievedChunkIndices: [2, 3, 4] },
      { id: 'unanswerable', relevantChunkIndices: [], retrievedChunkIndices: [] },
    ], 3);
    expect(result.answerable).toBe(2);
    expect(result.unanswerable).toBe(1);
    expect(result.recallAtK).toBeCloseTo(0.5);
    expect(result.precisionAtK).toBeCloseTo(1 / 3);
    expect(result.mrrAtK).toBeCloseTo(0.25);
    expect(result.hitRateAtK).toBeCloseTo(0.5);
    expect(result.unanswerableEmptyRate).toBe(1);
  });

  it('does not count a duplicate relevant chunk twice', () => {
    const result = scoreCase({ id: 'duplicate', relevantChunkIndices: [5, 6], retrievedChunkIndices: [5, 5] }, 2);
    expect(result.recall).toBe(0.5);
    expect(result.precision).toBe(0.5);
    expect(result.reciprocalRank).toBe(1);
  });

  it('reports no-answer retrieval separately and omits undefined means', () => {
    const result = summarizeRetrieval([
      { id: 'unanswerable', relevantChunkIndices: [], retrievedChunkIndices: [3] },
    ], 5);
    expect(result.recallAtK).toBeNull();
    expect(result.mrrAtK).toBeNull();
    expect(result.unanswerableEmptyRate).toBe(0);
    expect(summarizeRetrieval([], 5).unanswerableEmptyRate).toBeNull();
    expect(() => summarizeRetrieval([], 0)).toThrow('positive integer');
  });
});
