const mockGenerateContent = jest.fn();

jest.mock('../config/env', () => ({
  env: { GEMINI_API_KEY: 'test-gemini-key', GEMINI_CHAT_MODEL: 'gemini-3.5-flash-lite', RAG_RETRIEVAL_MODE: 'vector' },
}));

jest.mock('../config/database', () => ({
  prisma: {
    document: { findUnique: jest.fn() },
    message: { findMany: jest.fn() },
  },
}));

jest.mock('../services/embeddings/embedding.service', () => ({
  embeddingService: { embed: jest.fn() },
}));

jest.mock('../services/embeddings/vectorStore.service', () => ({
  vectorStoreService: { hasCompatibleChunks: jest.fn(), retrieve: jest.fn(), retrieveHybrid: jest.fn(), retrieveHybridReranked: jest.fn() },
}));

jest.mock('@google/genai', () => ({
  GoogleGenAI: jest.fn().mockImplementation(() => ({
    models: { generateContent: mockGenerateContent },
  })),
}));

import { prisma } from '../config/database';
import { env } from '../config/env';
import { embeddingService } from '../services/embeddings/embedding.service';
import { vectorStoreService } from '../services/embeddings/vectorStore.service';
import { ragService } from '../services/rag/rag.service';

const chunks = [
  { id: 'c1', content: 'The SLA is 99.9%.', page_number: 2, chunk_index: 0, similarity: 0.91 },
  { id: 'c2', content: 'SLA is measured monthly.', page_number: 2, chunk_index: 1, similarity: 0.88 },
  { id: 'c3', content: 'Unrelated infrastructure details.', page_number: 5, chunk_index: 4, similarity: 0.82 },
];

describe('RagService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    env.RAG_RETRIEVAL_MODE = 'vector';
    (embeddingService.embed as jest.Mock).mockResolvedValue([0.1, 0.2, 0.3]);
    (vectorStoreService.hasCompatibleChunks as jest.Mock).mockResolvedValue(true);
    (vectorStoreService.retrieve as jest.Mock).mockResolvedValue(chunks);
    (prisma.document.findUnique as jest.Mock).mockResolvedValue({ title: 'Architecture Spec' });
    (prisma.message.findMany as jest.Mock).mockResolvedValue([
      { role: 'ASSISTANT', content: 'Previous answer' },
      { role: 'USER', content: 'Previous question' },
    ]);
  });

  it('requests re-indexing without calling Gemini when vectors are incompatible', async () => {
    (vectorStoreService.hasCompatibleChunks as jest.Mock).mockResolvedValue(false);
    const result = await ragService.answerQuestion('doc-1', 'conv-1', 'What is the SLA?');
    expect(result.answer).toContain('upload the PDF again');
    expect(result.sources).toEqual([]);
    expect(embeddingService.embed).not.toHaveBeenCalled();
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('returns fallback without generation when no chunks meet the similarity threshold', async () => {
    (vectorStoreService.retrieve as jest.Mock).mockResolvedValue([]);
    const result = await ragService.answerQuestion('doc-1', 'conv-1', 'What is the SLA?');
    expect(result.sources).toEqual([]);
    expect(result.answer).toContain("couldn't find enough relevant information");
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('attaches only cited retrieved pages, deduplicated by page', async () => {
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({ answer: 'The SLA is 99.9%.', citedContextIds: [1, 2, 1] }),
    });
    const result = await ragService.answerQuestion('doc-1', 'conv-1', 'Current question');
    expect(result.answer).toBe('The SLA is 99.9%.');
    expect(result.sources).toEqual([{ documentTitle: 'Architecture Spec', pageNumber: 2, chunkIndex: 0 }]);

    const callArg = mockGenerateContent.mock.calls[0][0];
    const prompt = JSON.parse(callArg.contents);
    expect(prisma.message.findMany).toHaveBeenCalledWith({
      where: { conversationId: 'conv-1' },
      orderBy: { createdAt: 'desc' },
      take: 6,
      select: { role: true, content: true },
    });
    expect(prompt.question).toBe('Current question');
    expect(prompt.recentConversation).toEqual([
      { role: 'USER', content: 'Previous question' },
      { role: 'ASSISTANT', content: 'Previous answer' },
    ]);
    expect(prompt.contexts[0]).toEqual({ contextId: 1, pageNumber: 2, text: chunks[0].content });
    expect(callArg.config.responseMimeType).toBe('application/json');
  });

  it('uses hybrid retrieval when configured and retains citation validation', async () => {
    env.RAG_RETRIEVAL_MODE = 'hybrid';
    (vectorStoreService.retrieveHybrid as jest.Mock).mockResolvedValue([chunks[0]]);
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({ answer: 'The SLA is 99.9%.', citedContextIds: [1] }),
    });
    const result = await ragService.answerQuestion('doc-1', 'conv-1', 'SLA');
    expect(vectorStoreService.retrieveHybrid).toHaveBeenCalledWith('doc-1', [0.1, 0.2, 0.3], 'SLA');
    expect(vectorStoreService.retrieve).not.toHaveBeenCalled();
    expect(result.sources).toEqual([{ documentTitle: 'Architecture Spec', pageNumber: 2, chunkIndex: 0 }]);
  });

  it('passes reranked context to generation and resolves citations in the new order', async () => {
    env.RAG_RETRIEVAL_MODE = 'hybrid-rerank';
    (vectorStoreService.retrieveHybridReranked as jest.Mock).mockResolvedValue([chunks[2], chunks[0]]);
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({ answer: 'The SLA is 99.9%.', citedContextIds: [2] }),
    });
    const result = await ragService.answerQuestion('doc-1', 'conv-1', 'SLA');
    expect(vectorStoreService.retrieveHybridReranked).toHaveBeenCalledWith('doc-1', [0.1, 0.2, 0.3], 'SLA');
    expect(vectorStoreService.retrieveHybrid).not.toHaveBeenCalled();
    expect(vectorStoreService.retrieve).not.toHaveBeenCalled();
    expect(JSON.parse(mockGenerateContent.mock.calls[0][0].contents).contexts[1].text).toBe(chunks[0].content);
    expect(result.sources).toEqual([{ documentTitle: 'Architecture Spec', pageNumber: 2, chunkIndex: 0 }]);
  });

  it.each([
    'not JSON',
    JSON.stringify({ answer: 'Unsupported', citedContextIds: [] }),
    JSON.stringify({ answer: 'Unsupported', citedContextIds: [4] }),
    JSON.stringify({ answer: 'Unsupported', citedContextIds: [0] }),
    JSON.stringify({ answer: 'Unsupported', citedContextIds: ['1'] }),
    JSON.stringify({ answer: '', citedContextIds: [1] }),
  ])('rejects insufficient or invalid citations: %s', async (text) => {
    mockGenerateContent.mockResolvedValue({ text });
    const result = await ragService.answerQuestion('doc-1', 'conv-1', 'Current question');
    expect(result.sources).toEqual([]);
    expect(result.answer).toContain("couldn't find enough relevant information");
  });
});
