// Repository-scoped, model-aware pgvector persistence and retrieval.
import { randomUUID } from 'crypto';
import { prisma } from '../../config/database';
import { env } from '../../config/env';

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

const TOP_K = 5;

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
      ORDER BY similarity DESC, chunk_index ASC
      LIMIT ${TOP_K}
    `;
  }
}

export const vectorStoreService = new VectorStoreService();
