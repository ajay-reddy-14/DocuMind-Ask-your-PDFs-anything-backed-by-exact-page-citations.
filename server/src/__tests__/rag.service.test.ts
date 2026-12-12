const mockGenerateContent = jest.fn();

jest.mock('../config/env', () => ({
  env: {
    GEMINI_API_KEY: 'test-gemini-key',
    GEMINI_CHAT_MODEL: 'gemini-2.0-flash',
    GEMINI_EMBEDDING_MODEL: 'text-embedding-004',
  },
}));

jest.mock('../config/database', () => ({
  prisma: {
    $queryRaw: jest.fn(),
    document: { findUnique: jest.fn() },
    message: { findMany: jest.fn() },
  },
}));

jest.mock('../services/embeddings/embedding.service', () => ({
  embeddingService: {
    embed: jest.fn(),
  },
}));

jest.mock('@google/genai', () => ({
  GoogleGenAI: jest.fn().mockImplementation(() => ({
    models: {
      generateContent: mockGenerateContent,
    },
  })),
}));

import { prisma } from '../config/database';
import { embeddingService } from '../services/embeddings/embedding.service';
import { ragService } from '../services/rag/rag.service';

describe('RagService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (embeddingService.embed as jest.Mock).mockResolvedValue([0.1, 0.2, 0.3]);
  });

  it('returns fallback message when no chunks meet similarity threshold', async () => {
    (prisma.$queryRaw as jest.Mock).mockResolvedValue([]);
    (prisma.document.findUnique as jest.Mock).mockResolvedValue({ title: 'Architecture Spec' });

    const result = await ragService.answerQuestion('doc-1', 'conv-1', 'What is the SLA?');

    expect(result.sources).toEqual([]);
    expect(result.answer).toContain("couldn't find relevant information");
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('generates grounded answer and deduplicates sources by page number', async () => {
    (prisma.$queryRaw as jest.Mock).mockResolvedValue([
      { id: 'c1', content: 'Chunk 1 on page 2', page_number: 2, chunk_index: 0, similarity: 0.91 },
      { id: 'c2', content: 'Chunk 2 on page 2', page_number: 2, chunk_index: 1, similarity: 0.88 },
      { id: 'c3', content: 'Chunk 3 on page 5', page_number: 5, chunk_index: 4, similarity: 0.82 },
    ]);
    (prisma.document.findUnique as jest.Mock).mockResolvedValue({ title: 'Architecture Spec' });
    (prisma.message.findMany as jest.Mock).mockResolvedValue([
      { role: 'USER', content: 'Current question' },
      { role: 'ASSISTANT', content: 'Previous answer' },
      { role: 'USER', content: 'Previous question' },
    ]);
    mockGenerateContent.mockResolvedValue({
      candidates: [{ content: { parts: [{ text: 'The SLA is 99.9%. Source: Page 2, Page 5.' }] } }],
    });

    const result = await ragService.answerQuestion('doc-1', 'conv-1', 'Current question');

    expect(result.answer).toBe('The SLA is 99.9%. Source: Page 2, Page 5.');
    expect(result.sources).toEqual([
      { documentTitle: 'Architecture Spec', pageNumber: 2, chunkIndex: 0 },
      { documentTitle: 'Architecture Spec', pageNumber: 5, chunkIndex: 4 },
    ]);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    const callArg = mockGenerateContent.mock.calls[0][0];
    expect(callArg.contents).toContain('User: Previous question');
    expect(callArg.contents).toContain('Assistant: Previous answer');
    expect(callArg.contents).toContain('[Context 1 | Page 2]');
  });
});
