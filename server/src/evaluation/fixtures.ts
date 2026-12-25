/**
 * Synthetic, hand-labeled retrieval benchmark. These are fictional documents,
 * not user PDFs. Fixture vectors are deliberately small topic vectors padded
 * to 768 dimensions; they exercise retrieval logic, not Gemini model quality.
 */
export interface FixtureChunk {
  pageNumber: number;
  content: string;
  topic: Topic;
}
export type Topic = 'worker' | 'ingestion' | 'database' | 'api' | 'auth' | 'backup' |
  'sla' | 'triage' | 'monitoring' | 'metrics' | 'deploy' | 'features' | 'privacy' |
  'evaluation' | 'unknown';

const TOPICS: Topic[] = [
  'worker', 'ingestion', 'database', 'api', 'auth', 'backup', 'sla', 'triage',
  'monitoring', 'metrics', 'deploy', 'features', 'privacy', 'evaluation', 'unknown',
];

export function fixtureEmbedding(topic: Topic): number[] {
  const vector = Array<number>(768).fill(0);
  vector[TOPICS.indexOf(topic)] = 1;
  return vector;
}

export interface FixtureDocument {
  key: string;
  title: string;
  chunks: FixtureChunk[];
}

export interface FixtureQuestion {
  id: string;
  documentKey: string;
  question: string;
  relevantChunkIndices: number[]; // human-labeled chunk indexes; [] means unanswerable
  topic: Topic;
}

export const fixtureDocuments: FixtureDocument[] = [
  {
    key: 'platform',
    title: 'Fictional Platform Operations Runbook',
    chunks: [
      { pageNumber: 1, topic: 'worker', content: 'Incident code INC-742 means an ingestion worker lease expired. Restart the affected worker and check the job queue. Do not restart the database for this incident.' },
      { pageNumber: 2, topic: 'worker', content: 'Transient ingestion worker failures are retried up to three times with a 30-second delay. Permanent failures are sent to the dead-letter queue.' },
      { pageNumber: 3, topic: 'ingestion', content: 'Checksum mismatch ING-105 rejects a malformed input file. Compare the source checksum with the upload manifest before resubmitting.' },
      { pageNumber: 4, topic: 'database', content: 'The database connection pool allows 30 concurrent connections per application instance. When the pool is exhausted, requests wait up to 10 seconds.' },
      { pageNumber: 5, topic: 'database', content: 'Database read replicas are promoted after a primary health check fails. Update the connection endpoint only after replication health is verified.' },
      { pageNumber: 6, topic: 'api', content: 'The API gateway returns HTTP 429 when a rate limit is reached. The Retry-After header specifies a 60-second waiting period before retrying.' },
      { pageNumber: 7, topic: 'auth', content: 'User session tokens rotate every seven days. Logout invalidates the browser session, and administrators can revoke compromised credentials.' },
      { pageNumber: 8, topic: 'backup', content: 'Nightly encrypted backups are retained for 30 days in recovery storage. The operations team checks that each backup completed successfully.' },
      { pageNumber: 9, topic: 'backup', content: 'Quarterly restore drills validate backups by checking file checksums and database record counts in an isolated recovery environment.' },
      { pageNumber: 10, topic: 'sla', content: 'The monthly uptime service-level objective is 99.95 percent. Downtime is measured against the public API availability window.' },
      { pageNumber: 11, topic: 'triage', content: 'Incident triage assigns severity based on customer impact. Notify the on-call engineer for high severity incidents and record a timeline.' },
    ],
  },
  {
    key: 'ml',
    title: 'Fictional ML Operations Guide',
    chunks: [
      { pageNumber: 1, topic: 'monitoring', content: 'MON-213 is the data drift alert. The population stability index threshold is 0.2 and an alert requires investigation of the input feature distributions.' },
      { pageNumber: 2, topic: 'metrics', content: 'Classification precision is true positives divided by the sum of true positives and false positives. It measures how many predicted positives are correct.' },
      { pageNumber: 3, topic: 'metrics', content: 'Classification recall is true positives divided by the sum of true positives and false negatives. It measures how many actual positives were found.' },
      { pageNumber: 4, topic: 'metrics', content: 'The F1 score is the harmonic mean of precision and recall. It balances these two classification metrics when both error types matter.' },
      { pageNumber: 5, topic: 'api', content: 'The batch inference endpoint responds with HTTP 503 when overloaded. Apply exponential backoff before retrying a batch model request.' },
      { pageNumber: 6, topic: 'deploy', content: 'The model registry requires validation before promotion. During a canary deployment, five percent of traffic is routed to the new model initially.' },
      { pageNumber: 7, topic: 'features', content: 'Point-in-time feature joins prevent look-ahead leakage by using event timestamps. Training feature values must not include events that occur after prediction time.' },
      { pageNumber: 8, topic: 'privacy', content: 'User training rows have a retention period of 90 days. A scheduled purge removes rows after the retention period expires.' },
      { pageNumber: 9, topic: 'evaluation', content: 'Reproducible evaluation uses a fixed random seed and a stratified train-validation split. Log the seed and split assignments with each experiment.' },
      { pageNumber: 10, topic: 'monitoring', content: 'A model confidence score below 0.8 triggers human review. Monitoring logs confidence scores, review outcomes and alert counts.' },
    ],
  },
];

export const fixtureQuestions: FixtureQuestion[] = [
  { id: 'p01', documentKey: 'platform', question: 'How long are recovery copies kept?', relevantChunkIndices: [7], topic: 'backup' },
  // Opaque identifiers intentionally exercise lexical rescue when an embedding
  // fails to encode that identifier. This is an engineered test case, not a
  // measurement of the real embedding model's error-code behavior.
  { id: 'p02', documentKey: 'platform', question: 'INC-742', relevantChunkIndices: [0], topic: 'triage' },
  { id: 'p03', documentKey: 'platform', question: 'What is the limit of concurrent connections in the database pool?', relevantChunkIndices: [3], topic: 'database' },
  { id: 'p04', documentKey: 'platform', question: 'What happens when HTTP 429 is returned?', relevantChunkIndices: [5], topic: 'api' },
  { id: 'p05', documentKey: 'platform', question: 'What steps check whether a backup can be restored?', relevantChunkIndices: [8], topic: 'backup' },
  { id: 'p06', documentKey: 'platform', question: 'ING-105', relevantChunkIndices: [2], topic: 'worker' },
  { id: 'p07', documentKey: 'platform', question: 'How long are backups retained and how are restores validated?', relevantChunkIndices: [7, 8], topic: 'backup' },
  { id: 'p08', documentKey: 'platform', question: 'What is the weather tomorrow on Venus?', relevantChunkIndices: [], topic: 'unknown' },
  { id: 'p09', documentKey: 'platform', question: 'Does the connection pool support TLS certificate rotation?', relevantChunkIndices: [], topic: 'database' },
  { id: 'm01', documentKey: 'ml', question: 'MON-213', relevantChunkIndices: [0], topic: 'unknown' },
  { id: 'm02', documentKey: 'ml', question: 'How do you calculate the proportion of actual positives found?', relevantChunkIndices: [2], topic: 'metrics' },
  { id: 'm03', documentKey: 'ml', question: 'What score combines precision and recall?', relevantChunkIndices: [3], topic: 'metrics' },
  { id: 'm04', documentKey: 'ml', question: 'What fraction of traffic initially hits a newly promoted model?', relevantChunkIndices: [5], topic: 'deploy' },
  { id: 'm05', documentKey: 'ml', question: 'How are future details prevented from leaking into training features?', relevantChunkIndices: [6], topic: 'features' },
  { id: 'm06', documentKey: 'ml', question: 'What seed and data split support reproducible validation?', relevantChunkIndices: [8], topic: 'evaluation' },
  { id: 'm07', documentKey: 'ml', question: 'What is the weather in Mumbai?', relevantChunkIndices: [], topic: 'unknown' },
  { id: 'm08', documentKey: 'ml', question: 'Does the model registry support approval by three reviewers?', relevantChunkIndices: [], topic: 'deploy' },
];
