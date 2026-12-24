-- Enable the pgvector extension (run once on the database)
CREATE EXTENSION IF NOT EXISTS vector;

-- The DocumentChunk embedding column uses the native vector type.
-- Prisma stores it as Unsupported("vector(768)") in the schema.
-- This migration creates it correctly so pgvector functions work.

-- Apply after Prisma creates the document_chunks table.
ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS embedding vector(768);

-- Preserve legacy rows while excluding them from searches using the new model.
ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS embedding_model TEXT;
CREATE INDEX IF NOT EXISTS document_chunks_document_id_embedding_model_idx
  ON document_chunks (document_id, embedding_model);

-- Optional IVFFlat index for future approximate cosine-similarity search.
-- The current retriever uses exact search over the selected document.
-- Adjust lists to sqrt(row_count) once the table has significant data.
CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx
  ON document_chunks
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

