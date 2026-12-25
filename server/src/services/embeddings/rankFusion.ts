/** Reciprocal Rank Fusion (RRF), independent of the candidate score scales. */
interface RankedChunk {
  id: string;
  chunk_index: number;
}

const RRF_K = 60;

export function reciprocalRankFusion<T extends RankedChunk>(rankings: T[][], limit: number): T[] {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('Fusion limit must be a positive integer.');
  const combined = new Map<string, { item: T; score: number; bestRank: number }>();
  for (const ranking of rankings) {
    const seen = new Set<string>();
    ranking.forEach((item, index) => {
      if (seen.has(item.id)) return; // each list contributes at most once per chunk
      seen.add(item.id);
      const rank = index + 1;
      const contribution = 1 / (RRF_K + rank);
      const existing = combined.get(item.id);
      if (existing) {
        existing.score += contribution;
        existing.bestRank = Math.min(existing.bestRank, rank);
      } else {
        combined.set(item.id, { item, score: contribution, bestRank: rank });
      }
    });
  }
  // Favor the stronger individual rank on a tied fusion score, then use
  // the stable document chunk ordering instead of depending on SQL ordering.
  return [...combined.values()]
    .sort((left, right) => right.score - left.score ||
      left.bestRank - right.bestRank ||
      left.item.chunk_index - right.item.chunk_index ||
      left.item.id.localeCompare(right.item.id))
    .slice(0, limit)
    .map(({ item }) => item);
}
