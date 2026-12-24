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
