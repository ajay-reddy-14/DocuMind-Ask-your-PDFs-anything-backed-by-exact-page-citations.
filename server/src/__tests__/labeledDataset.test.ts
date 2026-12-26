import { parseLabeledDataset } from '../evaluation/labeledDataset';

const valid = () => ({
  name: 'local-test',
  documents: [{ key: 'a', title: 'Local document', chunks: [{ pageNumber: 1, content: 'Example evidence.' }] }],
  questions: [
    { id: 'q1', documentKey: 'a', question: 'What is stated?', relevantChunkIndices: [0] },
    { id: 'q2', documentKey: 'a', question: 'What is missing?', relevantChunkIndices: [] },
  ],
});

describe('labeled dataset validation', () => {
  it('accepts zero-based relevance labels and unanswerable questions', () => {
    expect(parseLabeledDataset(valid())).toEqual(valid());
  });

  it.each([
    ['document key', (d: ReturnType<typeof valid>) => d.documents.push(d.documents[0])],
    ['question ID', (d: ReturnType<typeof valid>) => d.questions.push(d.questions[0])],
    ['unknown document', (d: ReturnType<typeof valid>) => { d.questions[0].documentKey = 'unknown'; }],
    ['duplicate labels', (d: ReturnType<typeof valid>) => { d.questions[0].relevantChunkIndices = [0, 0]; }],
    ['out of range', (d: ReturnType<typeof valid>) => { d.questions[0].relevantChunkIndices = [1]; }],
    ['invalid page', (d: ReturnType<typeof valid>) => { d.documents[0].chunks[0].pageNumber = 0; }],
    ['empty evidence', (d: ReturnType<typeof valid>) => { d.documents[0].chunks[0].content = '  '; }],
  ])('rejects %s before embedding', (_, mutate) => {
    const dataset = valid();
    mutate(dataset);
    expect(() => parseLabeledDataset(dataset)).toThrow('Invalid labeled dataset');
  });

  it('does not include document text in validation errors', () => {
    const dataset = valid();
    dataset.documents[0].chunks[0].content = 'private-'.repeat(500);
    expect(() => parseLabeledDataset(dataset)).toThrow(/documents\.0\.chunks\.0\.content/);
    try {
      parseLabeledDataset(dataset);
    } catch (error) {
      expect(String(error)).not.toContain('private-');
    }
  });
});
