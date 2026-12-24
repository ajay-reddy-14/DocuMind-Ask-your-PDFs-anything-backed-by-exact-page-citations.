const mockEmbedContent = jest.fn();

jest.mock('../config/env', () => ({
  env: {
    GEMINI_API_KEY: 'test-key',
    GEMINI_EMBEDDING_MODEL: 'gemini-embedding-2',
    EMBEDDING_DIMENSIONS: 768,
  },
}));

jest.mock('@google/genai', () => ({
  GoogleGenAI: jest.fn().mockImplementation(() => ({
    models: { embedContent: mockEmbedContent },
  })),
}));

import { embeddingService } from '../services/embeddings/embedding.service';

describe('EmbeddingService', () => {
  beforeEach(() => jest.resetAllMocks());

  it('explicitly requests and returns a 768-dimensional vector', async () => {
    const values = Array<number>(768).fill(0.1);
    mockEmbedContent.mockResolvedValue({ embeddings: [{ values }] });
    await expect(embeddingService.embed('Question')).resolves.toEqual(values);
    expect(mockEmbedContent).toHaveBeenCalledWith({
      model: 'gemini-embedding-2',
      contents: 'Question',
      config: { outputDimensionality: 768 },
    });
  });

  it.each([
    undefined,
    [0.1, 0.2],
    Array<number>(768).fill(0),
    [Number.NaN, ...Array<number>(767).fill(0.1)],
    [Infinity, ...Array<number>(767).fill(0.1)],
  ])('rejects an invalid vector (%#)', async (values) => {
    mockEmbedContent.mockResolvedValue({ embeddings: [{ values }] });
    await expect(embeddingService.embed('Question')).rejects.toThrow('invalid or incompatible');
  });
});
