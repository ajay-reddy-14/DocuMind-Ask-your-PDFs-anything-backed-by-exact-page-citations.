export interface EvaluationCase {
  id: string;
  relevantChunkIndices: number[];
  retrievedChunkIndices: number[];
}

export interface CaseMetrics {
  id: string;
  recall: number | null;
  precision: number | null;
  reciprocalRank: number | null;
  hit: boolean | null;
  emptyRetrieval: boolean;
}

export function scoreCase(test: EvaluationCase, k: number): CaseMetrics {
  if (!Number.isInteger(k) || k < 1) throw new Error('k must be a positive integer');
  const relevant = new Set(test.relevantChunkIndices);
  const ranked = test.retrievedChunkIndices.slice(0, k);
  if (relevant.size === 0) {
    return {
      id: test.id, recall: null, precision: null, reciprocalRank: null, hit: null,
      emptyRetrieval: ranked.length === 0,
    };
  }
  const matches = new Set(ranked.filter((index) => relevant.has(index)));
  const first = ranked.findIndex((index) => relevant.has(index));
  return {
    id: test.id,
    recall: matches.size / relevant.size,
    precision: matches.size / k, // fixed cutoff, including unfilled slots
    reciprocalRank: first < 0 ? 0 : 1 / (first + 1),
    hit: matches.size > 0,
    emptyRetrieval: ranked.length === 0,
  };
}

export function summarizeRetrieval(cases: EvaluationCase[], k: number) {
  if (!Number.isInteger(k) || k < 1) throw new Error('k must be a positive integer');
  const perCase = cases.map((test) => scoreCase(test, k));
  const answerable = perCase.filter((test) => test.recall !== null);
  const unanswerable = perCase.filter((test) => test.recall === null);
  const mean = (numbers: number[]) =>
    numbers.length > 0 ? numbers.reduce((sum, n) => sum + n, 0) / numbers.length : null;
  return {
    k,
    cases: cases.length,
    answerable: answerable.length,
    unanswerable: unanswerable.length,
    recallAtK: mean(answerable.map((test) => test.recall!)),
    precisionAtK: mean(answerable.map((test) => test.precision!)),
    mrrAtK: mean(answerable.map((test) => test.reciprocalRank!)),
    hitRateAtK: mean(answerable.map((test) => Number(test.hit))),
    unanswerableEmptyRate: mean(unanswerable.map((test) => Number(test.emptyRetrieval))),
    perCase,
  };
}
