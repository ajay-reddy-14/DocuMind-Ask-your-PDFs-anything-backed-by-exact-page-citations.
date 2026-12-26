jest.mock('../config/env', () => ({
  env: {
    GEMINI_EMBEDDING_MODEL: 'gemini-embedding-2',
    EMBEDDING_DIMENSIONS: 768,
    RAG_SIMILARITY_THRESHOLD: 0.65,
  },
}));

jest.mock('../config/database', () => ({
  prisma: {
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn(),
    documentChunk: { findFirst: jest.fn() },
  },
}));

import { prisma } from '../config/database';
import { vectorStoreService } from '../services/embeddings/vectorStore.service';

const vector = [1, ...Array<number>(767).fill(0)];

describe('VectorStoreService', () => {
  beforeEach(() => jest.resetAllMocks());

  it('parameterizes text IDs and stores the model alongside each vector', async () => {
    await vectorStoreService.insertChunk('document-id', {
      content: 'Revenue was 10.', pageNumber: 4, chunkIndex: 2,
    }, vector);
    const [template, id, docId, chunkIndex, content, pageNumber, embedding, model] =
      (prisma.$executeRaw as jest.Mock).mock.calls[0];
    expect(template.join('')).not.toContain('::uuid');
    expect(template.join('')).toContain('embedding_model');
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect([docId, chunkIndex, content, pageNumber, embedding, model]).toEqual([
      'document-id', 2, 'Revenue was 10.', 4, `[${vector.join(',')}]`, 'gemini-embedding-2',
    ]);
  });

  it('filters by document and model before exact ranking', async () => {
    (prisma.$queryRaw as jest.Mock).mockResolvedValue([]);
    await expect(vectorStoreService.retrieve('document-id', vector)).resolves.toEqual([]);
    const [template, docId, model, embedding, threshold, topK] =
      (prisma.$queryRaw as jest.Mock).mock.calls[0];
    expect(template.join('')).toContain('WITH eligible AS MATERIALIZED');
    expect(template.join('')).not.toContain('::uuid');
    expect([docId, model, embedding, threshold, topK]).toEqual([
      'document-id', 'gemini-embedding-2', `[${vector.join(',')}]`, 0.65, 5,
    ]);
  });

  it('uses document/model-scoped BM25 with parameterized query text and fuses both lists', async () => {
    const semantic = { id: 's', content: 'semantic', page_number: 1, chunk_index: 0, similarity: 0.9 };
    const lexical = { id: 'l', content: 'keyword', page_number: 2, chunk_index: 1, similarity: 0.1, bm25_score: 1.7 };
    (prisma.$queryRaw as jest.Mock).mockResolvedValueOnce([semantic]).mockResolvedValueOnce([lexical]);
    const query = "INC-742 '\ OR 1=1";
    const result = await vectorStoreService.retrieveHybrid('document-id', vector, query);
    expect(result).toEqual([semantic, lexical]);
    const [semanticCall, lexicalCall] = (prisma.$queryRaw as jest.Mock).mock.calls;
    expect(semanticCall.slice(1)).toEqual(['document-id', 'gemini-embedding-2', `[${vector.join(',')}]`, 0.65, 20]);
    const [template, documentId, model, question, embedding, candidateLimit] = lexicalCall;
    expect(template.join('')).toContain('document_frequency');
    expect(template.join('')).toContain('bm25_score');
    expect(template.join('')).not.toContain(query);
    expect([documentId, model, question, embedding, candidateLimit]).toEqual([
      'document-id', 'gemini-embedding-2', query, `[${vector.join(',')}]`, 20,
    ]);
  });

  it('reranks the full fused candidate pool before applying the five-chunk cutoff', async () => {
    const semantic = Array.from({ length: 6 }, (_, i) => ({
      id: 's' + i, content: 'unrelated', page_number: i + 1, chunk_index: i, similarity: 0.9,
    }));
    const evidence = { id: 'e', content: 'INC-742', page_number: 8, chunk_index: 7, similarity: 0.8 };
    (prisma.$queryRaw as jest.Mock).mockResolvedValueOnce([...semantic, evidence]).mockResolvedValueOnce([]);
    const result = await vectorStoreService.retrieveHybridReranked('document-id', vector, 'INC-742');
    expect(result).toHaveLength(5);
    expect(result[0]).toBe(evidence);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it('checks that compatible indexed chunks exist', async () => {
    (prisma.documentChunk.findFirst as jest.Mock).mockResolvedValue(null);
    await expect(vectorStoreService.hasCompatibleChunks('document-id')).resolves.toBe(false);
    expect(prisma.documentChunk.findFirst).toHaveBeenCalledWith({
      where: { documentId: 'document-id', embeddingModel: 'gemini-embedding-2' },
      select: { id: true },
    });
  });

  it('rejects invalid embeddings before performing SQL', async () => {
    await expect(vectorStoreService.retrieve('document-id', [1])).rejects.toThrow('invalid embedding');
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
