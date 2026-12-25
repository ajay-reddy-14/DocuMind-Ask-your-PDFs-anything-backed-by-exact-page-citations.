/**
 * Run against an explicitly designated disposable pgvector database:
 * RAG_EVAL_DATABASE_URL=... npm run eval:rag --workspace=server
 *
 * Fixture mode never calls Gemini. Add --live to embed the same fictional
 * corpus and questions with the configured API (requires a real key).
 */
import { randomUUID } from 'crypto';
import { fixtureDocuments, fixtureQuestions, fixtureEmbedding } from './fixtures';
import { type EvaluationCase, summarizeRetrieval } from './retrievalMetrics';

async function main() {
  const live = process.argv.includes('--live');
  const assertFixture = process.argv.includes('--assert-fixture');
  if (live && assertFixture) throw new Error('--assert-fixture applies only to deterministic fixture mode.');
  const databaseUrl = process.env.RAG_EVAL_DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('Set RAG_EVAL_DATABASE_URL to an explicitly designated disposable pgvector database.');
  }
  process.env.DATABASE_URL = databaseUrl;
  process.env.SESSION_SECRET ||= 'evaluation-only-session-secret-not-used-for-auth';
  if (!live) process.env.GEMINI_API_KEY ||= 'fixture-mode-no-api-calls';

  // Import application configuration after setting the explicit evaluation DB.
  const { prisma } = await import('../config/database');
  const { env } = await import('../config/env');
  const { vectorStoreService } = await import('../services/embeddings/vectorStore.service');
  const embeddingService = live
    ? (await import('../services/embeddings/embedding.service')).embeddingService
    : undefined;

  let userId: string | undefined;
  const vectorCases: EvaluationCase[] = [];
  const hybridCases: EvaluationCase[] = [];
  try {
    const user = await prisma.user.create({
      data: { name: 'Synthetic RAG evaluation', email: `rag-eval-${randomUUID()}@example.invalid`, passwordHash: 'unused' },
    });
    userId = user.id;
    const documentIds = new Map<string, string>();
    for (const document of fixtureDocuments) {
      const created = await prisma.document.create({
        data: {
          userId, title: document.title, originalFileName: 'synthetic-evaluation.txt',
          storagePath: 'synthetic-evaluation-not-a-real-file', fileSize: 0, status: 'PROCESSED',
        },
      });
      documentIds.set(document.key, created.id);
      for (let i = 0; i < document.chunks.length; i++) {
        const chunk = document.chunks[i];
        const vector = embeddingService ? await embeddingService.embed(chunk.content) : fixtureEmbedding(chunk.topic);
        await vectorStoreService.insertChunk(created.id, {
          chunkIndex: i, pageNumber: chunk.pageNumber, content: chunk.content,
        }, vector);
      }
    }
    for (const test of fixtureQuestions) {
      const docId = documentIds.get(test.documentKey);
      if (!docId) throw new Error(`Unknown document key: ${test.documentKey}`);
      const vector = embeddingService ? await embeddingService.embed(test.question) : fixtureEmbedding(test.topic);
      // Exactly the same vectors, corpus, labels and cutoff for both strategies.
      const semantic = await vectorStoreService.retrieve(docId, vector);
      const hybrid = await vectorStoreService.retrieveHybrid(docId, vector, test.question);
      const evaluationCase = { id: test.id, relevantChunkIndices: test.relevantChunkIndices };
      vectorCases.push({ ...evaluationCase, retrievedChunkIndices: semantic.map((chunk) => chunk.chunk_index) });
      hybridCases.push({ ...evaluationCase, retrievedChunkIndices: hybrid.map((chunk) => chunk.chunk_index) });
    }
  } finally {
    try {
      if (userId) await prisma.user.delete({ where: { id: userId } });
    } finally {
      await prisma.$disconnect();
    }
  }

  const vectorSummary = summarizeRetrieval(vectorCases, 5);
  const hybridSummary = summarizeRetrieval(hybridCases, 5);
  console.log(JSON.stringify({
    dataset: 'synthetic-platform-and-ml-runbooks-v1',
    embeddingMode: live ? env.GEMINI_EMBEDDING_MODEL : 'deterministic synthetic topic vectors (not Gemini)',
    similarityThreshold: env.RAG_SIMILARITY_THRESHOLD,
    vector: { ...vectorSummary, rankings: vectorCases },
    hybrid: { ...hybridSummary, rankings: hybridCases },
    note: 'Retrieval metrics on a small fictional corpus; not generation faithfulness or production model accuracy.',
  }, null, 2));

  // CI exercises the deliberately engineered regression cases, not an
  // arbitrary production-accuracy target or a gate on live model quality.
  if (assertFixture) {
    const identifierCases = ['p02', 'p06', 'm01'];
    const failed = identifierCases.filter((id) => !hybridSummary.perCase.find((test) => test.id === id)?.hit);
    if (
      failed.length > 0 ||
      hybridSummary.recallAtK === null || vectorSummary.recallAtK === null ||
      hybridSummary.recallAtK < vectorSummary.recallAtK ||
      hybridSummary.answerable !== 13 || hybridSummary.unanswerable !== 4
    ) {
      throw new Error(`Synthetic retrieval regression: missed identifier cases [${failed.join(', ')}], or recall/corpus regressed.`);
    }
  }
}

main().catch((error: unknown) => {
  console.error('RAG evaluation failed:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
