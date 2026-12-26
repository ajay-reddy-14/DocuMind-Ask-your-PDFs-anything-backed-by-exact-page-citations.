// Repository-scoped, model-aware pgvector persistence and retrieval.
import { randomUUID } from 'crypto';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { reciprocalRankFusion } from './rankFusion';
import { rerankEvidence } from './evidenceReranker';

export interface ChunkInput {
  chunkIndex: number;
  content: string;
  pageNumber: number;
}

export interface RetrievedChunk {
  id: string;
  content: string;
  page_number: number;
  chunk_index: number;
  similarity: number;
}

interface LexicalChunk extends RetrievedChunk {
  bm25_score: number;
}

const TOP_K = 5;
const HYBRID_CANDIDATES = 20;

function vectorLiteral(embedding: number[]): string {
  if (
    embedding.length !== env.EMBEDDING_DIMENSIONS ||
    !embedding.every(Number.isFinite) ||
    !embedding.some((value) => value !== 0)
  ) {
    throw new Error('Cannot store or search an invalid embedding.');
  }
  return `[${embedding.join(',')}]`;
}

class VectorStoreService {
  async insertChunk(documentId: string, chunk: ChunkInput, embedding: number[]): Promise<void> {
    // Prisma's String IDs map to PostgreSQL text, not native UUID columns.
    // Parameterize all values, including the vector, and tag its embedding model.
    await prisma.$executeRaw`
      INSERT INTO document_chunks
        (id, document_id, chunk_index, content, page_number, embedding, embedding_model, created_at)
      VALUES (
        ${randomUUID()}, ${documentId}, ${chunk.chunkIndex}, ${chunk.content},
        ${chunk.pageNumber}, ${vectorLiteral(embedding)}::vector, ${env.GEMINI_EMBEDDING_MODEL}, NOW()
      )
    `;
  }

  async hasCompatibleChunks(documentId: string): Promise<boolean> {
    const chunk = await prisma.documentChunk.findFirst({
      where: { documentId, embeddingModel: env.GEMINI_EMBEDDING_MODEL },
      select: { id: true },
    });
    return chunk !== null;
  }

  async retrieve(documentId: string, embedding: number[]): Promise<RetrievedChunk[]> {
    return this.retrieveSemantic(documentId, embedding, TOP_K);
  }

  async retrieveHybrid(documentId: string, embedding: number[], question: string): Promise<RetrievedChunk[]> {
    return (await this.retrieveHybridCandidates(documentId, embedding, question)).slice(0, TOP_K);
  }

  async retrieveHybridReranked(documentId: string, embedding: number[], question: string): Promise<RetrievedChunk[]> {
    const candidates = await this.retrieveHybridCandidates(documentId, embedding, question);
    return rerankEvidence(candidates, question, TOP_K);
  }

  private async retrieveHybridCandidates(documentId: string, embedding: number[], question: string): Promise<RetrievedChunk[]> {
    const [semantic, lexical] = await Promise.all([
      this.retrieveSemantic(documentId, embedding, HYBRID_CANDIDATES),
      this.retrieveLexical(documentId, embedding, question),
    ]);
    return reciprocalRankFusion<RetrievedChunk>([semantic, lexical], 2 * HYBRID_CANDIDATES);
  }

  private async retrieveSemantic(documentId: string, embedding: number[], limit: number): Promise<RetrievedChunk[]> {
    const vector = vectorLiteral(embedding);
    // Materialize the filtered set, then rank exactly. This avoids filtered
    // ANN searches dropping relevant passages from an individual document.
    return prisma.$queryRaw<RetrievedChunk[]>`
      WITH eligible AS MATERIALIZED (
        SELECT id, content, page_number, chunk_index, embedding
        FROM document_chunks
        WHERE document_id = ${documentId}
          AND embedding_model = ${env.GEMINI_EMBEDDING_MODEL}
          AND embedding IS NOT NULL
      ),
      scored AS (
        SELECT id, content, page_number, chunk_index,
          1 - (embedding <=> ${vector}::vector) AS similarity
        FROM eligible
      )
      SELECT id, content, page_number, chunk_index, similarity
      FROM scored
      WHERE similarity >= ${env.RAG_SIMILARITY_THRESHOLD}
      ORDER BY similarity DESC, chunk_index ASC, id ASC
      LIMIT ${limit}
    `;
  }

  private async retrieveLexical(documentId: string, embedding: number[], question: string): Promise<LexicalChunk[]> {
    const vector = vectorLiteral(embedding);
    if (!question.trim()) return [];
    /*
     * BM25 over the eligible chunks of this document, using PostgreSQL's
     * English full-text tokenizer/stemmer. Each chunk is a BM25 "document".
     * tf = term occurrence count; df = chunks containing the term;
     * dl = chunk length; avgdl = average chunk length; N = eligible chunks.
     * k1 = 1.2, b = 0.75. Keyword candidates may have low cosine scores.
     * All values are parameterized and the same model/ownership scope applies
     * to both retrieval branches.
     */
    return prisma.$queryRaw<LexicalChunk[]>`
      WITH eligible AS MATERIALIZED (
        SELECT id, content, page_number, chunk_index, embedding
        FROM document_chunks
        WHERE document_id = ${documentId}
          AND embedding_model = ${env.GEMINI_EMBEDDING_MODEL}
          AND embedding IS NOT NULL
      ),
      query_terms AS MATERIALIZED (
        SELECT lexeme FROM unnest(to_tsvector('english', ${question}))
      ),
      document_terms AS MATERIALIZED (
        SELECT e.id, t.lexeme, cardinality(t.positions)::double precision AS tf
        FROM eligible e
        CROSS JOIN LATERAL unnest(to_tsvector('english', e.content)) AS t
      ),
      doc_lengths AS (
        SELECT id, SUM(tf) AS dl FROM document_terms GROUP BY id
      ),
      corpus AS (
        SELECT COUNT(e.id)::double precision AS n,
          COALESCE(AVG(COALESCE(l.dl, 0)), 0)::double precision AS avgdl
        FROM eligible e LEFT JOIN doc_lengths l ON l.id = e.id
      ),
      document_frequency AS (
        SELECT t.lexeme, COUNT(*)::double precision AS df
        FROM document_terms t JOIN query_terms q ON q.lexeme = t.lexeme
        GROUP BY t.lexeme
      ),
      lexical_scores AS (
        SELECT t.id,
          SUM(
            LN(1.0 + (c.n - f.df + 0.5) / (f.df + 0.5)) *
            (t.tf * 2.2) / (t.tf + 1.2 * (0.25 + 0.75 * l.dl / NULLIF(c.avgdl, 0)))
          )::double precision AS bm25_score
        FROM document_terms t
        JOIN document_frequency f ON f.lexeme = t.lexeme
        JOIN doc_lengths l ON l.id = t.id
        CROSS JOIN corpus c
        GROUP BY t.id
      )
      SELECT e.id, e.content, e.page_number, e.chunk_index,
        1 - (e.embedding <=> ${vector}::vector) AS similarity, s.bm25_score
      FROM eligible e JOIN lexical_scores s ON s.id = e.id
      WHERE s.bm25_score > 0
      ORDER BY s.bm25_score DESC, e.chunk_index ASC, e.id ASC
      LIMIT ${HYBRID_CANDIDATES}
    `;
  }
}

export const vectorStoreService = new VectorStoreService();
