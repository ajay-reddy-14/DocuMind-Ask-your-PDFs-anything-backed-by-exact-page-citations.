import { z } from 'zod';

// A local, human-labeled evaluation corpus. Paths/content never appear in the
// report; only the dataset name, question IDs, indices and metric summaries.
const chunkSchema = z.object({
  pageNumber: z.number().int().positive(),
  content: z.string().trim().min(1).max(2800),
}).strict();
const documentSchema = z.object({
  key: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  chunks: z.array(chunkSchema).min(1).max(2000),
}).strict();
const questionSchema = z.object({
  id: z.string().trim().min(1).max(100),
  documentKey: z.string().trim().min(1).max(100),
  question: z.string().trim().min(1).max(4000),
  relevantChunkIndices: z.array(z.number().int().nonnegative()).max(2000),
}).strict();

const schema = z.object({
  name: z.string().trim().min(1).max(100),
  documents: z.array(documentSchema).min(1).max(50),
  questions: z.array(questionSchema).min(1).max(500),
}).strict().superRefine((dataset, ctx) => {
  const documents = new Map<string, number>();
  dataset.documents.forEach((doc, index) => {
    if (documents.has(doc.key)) {
      ctx.addIssue({ code: 'custom', path: ['documents', index, 'key'], message: 'Duplicate document key' });
    }
    documents.set(doc.key, doc.chunks.length);
  });
  const questionIds = new Set<string>();
  dataset.questions.forEach((test, index) => {
    if (questionIds.has(test.id)) {
      ctx.addIssue({ code: 'custom', path: ['questions', index, 'id'], message: 'Duplicate question ID' });
    }
    questionIds.add(test.id);
    const count = documents.get(test.documentKey);
    if (count === undefined) {
      ctx.addIssue({ code: 'custom', path: ['questions', index, 'documentKey'], message: 'Unknown document key' });
    }
    const seen = new Set<number>();
    test.relevantChunkIndices.forEach((label, labelIndex) => {
      if (seen.has(label) || (count !== undefined && label >= count)) {
        ctx.addIssue({
          code: 'custom', path: ['questions', index, 'relevantChunkIndices', labelIndex],
          message: 'Duplicate or out-of-range chunk index',
        });
      }
      seen.add(label);
    });
  });
});

export type LabeledDataset = z.infer<typeof schema>;

export function parseLabeledDataset(data: unknown): LabeledDataset {
  const result = schema.safeParse(data);
  if (!result.success) {
    // Do not include custom text, IDs or sensitive values in validation errors.
    throw new Error('Invalid labeled dataset: ' + result.error.issues.map(issue =>
      `${issue.path.join('.') || 'dataset'} (${issue.code})`).join(', '));
  }
  return result.data;
}
