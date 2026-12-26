import { randomUUID } from 'crypto';

// Requires a disposable PostgreSQL database with pgvector and the Prisma schema.
// No live Gemini requests are made.
const integration = process.env.RUN_DB_INTEGRATION_TESTS === '1' ? describe : describe.skip;

integration('pgvector integration', () => {
  let prisma: typeof import('../config/database').prisma;
  let vectorStoreService: typeof import('../services/embeddings/vectorStore.service').vectorStoreService;
  let embeddingModel: string;

  beforeAll(async () => {
    ({ prisma } = await import('../config/database'));
    ({ vectorStoreService } = await import('../services/embeddings/vectorStore.service'));
    ({ env: { GEMINI_EMBEDDING_MODEL: embeddingModel } } = await import('../config/env'));
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('retrieves only matching-model vectors for the selected document and excludes low scores', async () => {
    const user = await prisma.user.create({
      data: { name: 'Integration test', email: `test-${randomUUID()}@example.invalid`, passwordHash: 'unused' },
    });
    try {
      const doc = await prisma.document.create({
        data: { userId: user.id, title: 'Target', fileSize: 100, originalFileName: 'target.pdf', storagePath: 'test' },
      });
      const other = await prisma.document.create({
        data: { userId: user.id, title: 'Other', fileSize: 100, originalFileName: 'other.pdf', storagePath: 'test' },
      });
      const high = [1, ...Array<number>(767).fill(0)];
      const low = [0, 1, ...Array<number>(766).fill(0)];
      await vectorStoreService.insertChunk(doc.id, { content: 'relevant', pageNumber: 1, chunkIndex: 0 }, high);
      await vectorStoreService.insertChunk(doc.id, { content: 'irrelevant', pageNumber: 2, chunkIndex: 1 }, low);
      await vectorStoreService.insertChunk(other.id, { content: 'other document', pageNumber: 1, chunkIndex: 0 }, high);
      // Legacy vectors deliberately have no embedding-model tag.
      await prisma.$executeRaw`
        INSERT INTO document_chunks (id, document_id, chunk_index, content, page_number, embedding, created_at)
        VALUES (${randomUUID()}, ${doc.id}, 2, 'legacy vector', 3, ${`[${high.join(',')}]`}::vector, NOW())
      `;
      await prisma.$executeRaw`
        INSERT INTO document_chunks
          (id, document_id, chunk_index, content, page_number, embedding, embedding_model, created_at)
        VALUES (${randomUUID()}, ${doc.id}, 3, 'different model', 4, ${`[${high.join(',')}]`}::vector,
          ${`old-${embeddingModel}`}, NOW())
      `;
      expect(await vectorStoreService.hasCompatibleChunks(doc.id)).toBe(true);
      const result = await vectorStoreService.retrieve(doc.id, high);
      expect(result.map((chunk) => chunk.content)).toEqual(['relevant']);
      expect(result[0].similarity).toBeCloseTo(1);
      expect(result[0].page_number).toBe(1);
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  }, 15000);

  it('BM25 rescues a low-cosine identifier while excluding other documents and model versions', async () => {
    const user = await prisma.user.create({
      data: { name: 'Hybrid integration test', email: `hybrid-${randomUUID()}@example.invalid`, passwordHash: 'unused' },
    });
    try {
      const createDocument = (title: string) => prisma.document.create({
        data: { userId: user.id, title, fileSize: 100, originalFileName: 'test.pdf', storagePath: 'test' },
      });
      const doc = await createDocument('Target');
      const other = await createDocument('Other');
      const high = [1, ...Array<number>(767).fill(0)];
      const low = [0, 1, ...Array<number>(766).fill(0)];
      const unknown = [0, 0, 1, ...Array<number>(765).fill(0)];

      await vectorStoreService.insertChunk(doc.id, { content: 'Worker latency and request queues.', pageNumber: 1, chunkIndex: 0 }, high);
      await vectorStoreService.insertChunk(doc.id, { content: 'INC-742 means a worker lease expired.', pageNumber: 2, chunkIndex: 1 }, low);
      await vectorStoreService.insertChunk(other.id, { content: 'INC-742 other document.', pageNumber: 1, chunkIndex: 0 }, high);
      await prisma.$executeRaw`
        INSERT INTO document_chunks
          (id, document_id, chunk_index, content, page_number, embedding, embedding_model, created_at)
        VALUES (${randomUUID()}, ${doc.id}, 2, 'INC-742 old model', 3,
          ${`[${high.join(',')}]`}::vector, ${`old-${embeddingModel}`}, NOW())
      `;
      const baseline = await vectorStoreService.retrieve(doc.id, high);
      expect(baseline.map((chunk) => chunk.chunk_index)).toEqual([0]);
      const result = await vectorStoreService.retrieveHybrid(doc.id, high, 'INC-742');
      expect(result.map((chunk) => chunk.chunk_index).sort()).toEqual([0, 1]);
      expect(result.find((chunk) => chunk.chunk_index === 1)?.similarity).toBeCloseTo(0);

      const reranked = await vectorStoreService.retrieveHybridReranked(doc.id, high, 'INC-742');
      expect(reranked.map((chunk) => chunk.chunk_index)).toEqual([1, 0]);
      expect(reranked[0].page_number).toBe(2);

      const lexicalOnly = await vectorStoreService.retrieveHybrid(doc.id, unknown, 'INC-742');
      expect(lexicalOnly.map((chunk) => chunk.content)).toEqual(['INC-742 means a worker lease expired.']);
      const noMatches = await vectorStoreService.retrieveHybrid(doc.id, unknown, 'the and a');
      expect(noMatches).toEqual([]);
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  }, 15000);
});
