const mockGenerateContent = jest.fn();

jest.mock('../config/env', () => ({
  env: { GEMINI_API_KEY: 'test-key', GEMINI_CHAT_MODEL: 'gemini-3.5-flash-lite' },
}));

jest.mock('../config/database', () => ({
  prisma: {
    document: { findUnique: jest.fn() },
    documentChunk: { findMany: jest.fn() },
  },
}));

jest.mock('@google/genai', () => ({
  GoogleGenAI: jest.fn().mockImplementation(() => ({
    models: { generateContent: mockGenerateContent },
  })),
}));

import { prisma } from '../config/database';
import { summaryService } from '../services/ai/summary.service';

const summary = { shortSummary: 'Overview', detailedSummary: 'Details', keyPoints: ['Point'] };

describe('SummaryService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (prisma.document.findUnique as jest.Mock).mockResolvedValue({ title: 'Document' });
    (prisma.documentChunk.findMany as jest.Mock).mockResolvedValue([{ content: 'Text', pageNumber: 1 }]);
  });

  it('validates structured summaries and places document text in the data payload', async () => {
    mockGenerateContent.mockResolvedValue({ text: JSON.stringify(summary) });
    await expect(summaryService.generateSummary('doc-id')).resolves.toEqual(summary);
    const request = mockGenerateContent.mock.calls[0][0];
    expect(JSON.parse(request.contents)).toEqual({ title: 'Document', documentContent: 'Text' });
    expect(request.config.responseMimeType).toBe('application/json');
  });

  it('rejects valid JSON with the wrong shape rather than returning undefined fields', async () => {
    mockGenerateContent.mockResolvedValue({ text: JSON.stringify({ shortSummary: 'Incomplete' }) });
    await expect(summaryService.generateSummary('doc-id')).rejects.toThrow('invalid document summary');
  });

  it('summarizes long documents in batches and combines the results', async () => {
    (prisma.documentChunk.findMany as jest.Mock).mockResolvedValue(
      Array.from({ length: 21 }, (_, index) => ({ content: `Chunk ${index}`, pageNumber: 1 })),
    );
    mockGenerateContent
      .mockResolvedValueOnce({ text: 'Summary A' })
      .mockResolvedValueOnce({ text: 'Summary B' })
      .mockResolvedValueOnce({ text: JSON.stringify(summary) });
    await expect(summaryService.generateSummary('doc-id')).resolves.toEqual(summary);
    expect(mockGenerateContent).toHaveBeenCalledTimes(3);
    expect(JSON.parse(mockGenerateContent.mock.calls[2][0].contents).documentContent).toBe('Summary A\n\nSummary B');
  });

  it('rejects a document with no chunks without calling Gemini', async () => {
    (prisma.documentChunk.findMany as jest.Mock).mockResolvedValue([]);
    await expect(summaryService.generateSummary('doc-id')).rejects.toThrow('No content');
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });
});
