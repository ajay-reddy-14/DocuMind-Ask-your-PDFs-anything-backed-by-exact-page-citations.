/** Local, deterministic second-stage reranker. This is not a neural cross-encoder. */
interface Candidate {
  id: string;
  content: string;
}

// Keep identifiers such as INC-742 or ISO-27001 intact.
const tokenize = (text: string): string[] =>
  text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+(?:[-_][\p{L}\p{N}]+)*/gu) ?? [];

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'is', 'are', 'was',
  'were', 'be', 'been', 'that', 'this', 'it', 'as', 'by', 'with', 'from', 'at',
  'what', 'when', 'where', 'who', 'why', 'how', 'which', 'do', 'does', 'did',
  'can', 'could', 'would', 'should', 'will', 'please', 'me', 'you', 'your',
]);

/**
 * Rank prior preserves the semantic/BM25 ordering; unique query-term coverage
 * rewards direct evidence and a short window rewards co-occurrence.
 * No extra API call, new candidates, score threshold, or citation mutation.
 */
export function rerankEvidence<T extends Candidate>(candidates: readonly T[], question: string, limit: number): T[] {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('Rerank limit must be a positive integer.');
  const unique = [...new Map(candidates.map(item => [item.id, item])).values()];
  const terms = new Set(tokenize(question).filter(token => !STOP_WORDS.has(token)));
  if (terms.size === 0) return unique.slice(0, limit);

  const scored = unique.map((item, index) => {
    const tokens = tokenize(item.content);
    const matched = new Set(tokens.filter(token => terms.has(token)));
    const coverage = matched.size / terms.size;

    // Count distinct matching terms in a sliding 12-token window. Repetition
    // alone cannot raise coverage or proximity. Adjacent terms need not be
    // in query order; this also helps short lists and table cells.
    const window = new Map<string, number>();
    let best = 0;
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (terms.has(token)) window.set(token, (window.get(token) ?? 0) + 1);
      if (i >= 12) {
        const expired = tokens[i - 12];
        const count = window.get(expired);
        if (count === 1) window.delete(expired);
        else if (count !== undefined) window.set(expired, count - 1);
      }
      best = Math.max(best, window.size);
    }
    const proximity = best >= 2 ? best / terms.size : 0;
    const rankPrior = 1 / (1 + index / 5);
    return { item, index, score: 0.50 * rankPrior + 0.40 * coverage + 0.10 * proximity };
  });

  return scored.sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit).map(({ item }) => item);
}
