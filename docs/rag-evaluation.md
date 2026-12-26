# DocuMind retrieval evaluation

## Purpose

Measure retrieval separately from answer generation. Vector-only, hybrid and hybrid with evidence reranking use the same corpus, query embeddings,
human-labeled relevant chunk indices, cosine threshold (0.65), and final cutoff
(K=5). No LangChain or LangGraph is used.

## Dataset

The versioned fixture in `server/src/evaluation/fixtures.ts` contains two
fictional runbooks, 21 chunks and 17 questions (13 answerable, 4 unanswerable).
It covers semantic paraphrases, opaque identifiers, multi-chunk questions,
irrelevant questions and related-but-unanswerable questions.

In default fixture mode, deterministic topic vectors are padded to 768
dimensions. In particular, three identifier query vectors are deliberately
assigned an unrelated topic to test lexical rescue. **This is a small controlled
regression benchmark, not a measurement of Gemini embedding quality or
production retrieval accuracy.** No actual user PDFs or Gemini API calls are
used in fixture mode.

## Baseline: vector search

The unchanged vector-only path ranks model-compatible chunks by exact cosine
similarity after filtering by document and embedding model. Candidates must
meet the 0.65 similarity threshold. The top five are returned.

## Hybrid retrieval

1. Retrieve up to 20 semantic candidates.
2. Tokenize eligible chunks and query terms with PostgreSQL's English full-text
   parser/stemmer. Compute BM25 across chunks within the selected document.
3. Retrieve up to 20 keyword candidates. This branch can rescue an identifier
   with a cosine similarity below 0.65.
4. Combine ranks using reciprocal rank fusion (RRF), deduplicate by chunk ID
   and return at most five chunks for the existing grounded answer generator.

For a term t and a chunk d:

```text
IDF(t) = ln(1 + (N - df(t) + 0.5) / (df(t) + 0.5))
BM25(d, q) = sum over query terms t of:
    IDF(t) * tf(t,d) * (k1 + 1)
    / (tf(t,d) + k1 * (1 - b + b * dl(d) / avgdl))
k1 = 1.2; b = 0.75

RRF(d) = sum over rankings containing d of 1 / (60 + rank(d))
```

N is the count of eligible chunks, df is the number of those chunks containing
the term, tf is its occurrence count, dl is chunk length and avgdl is average
length. Length and term counts use the PostgreSQL full-text lexeme positions,
not standalone whitespace tokenization. Both branches enforce the selected
document ID, current embedding model and non-null vector. The application
already authorizes ownership before retrieval.

The new mode is opt-in: set `RAG_RETRIEVAL_MODE=hybrid` in the server
environment and restart. The default remains `vector` for controlled rollout
until representative real-model evaluation is available.

## Optional evidence reranking

Set `RAG_RETRIEVAL_MODE=hybrid-rerank` to fuse up to 20 candidates per
retrieval branch (at most 40 unique chunks), apply a second-stage local
evidence score, then return five chunks. The original vector and hybrid paths
are unchanged. No new API call, dependency, database migration or re-embedding
is required **for this reranker**.

The reranker normalizes Unicode and case, preserves whole identifiers such as
INC-742, removes common English question/stop words and scores each chunk:

```text
rankPrior = 1 / (1 + zeroBasedFusedRank / 5)
coverage = distinct matching query terms / distinct query terms
proximity = maximum distinct matching query terms within a 12-token window
            / distinct query terms (zero if fewer than two match)
score = 0.50 * rankPrior + 0.40 * coverage + 0.10 * proximity
```

Ties preserve fused order. No-overlap and stop-word-only queries preserve the
original ordering, and repeated keywords cannot inflate distinct-term coverage.
Returned chunks retain their original IDs, pages, indices and cosine similarity.
The same grounded generation and citation-ID validation runs after reranking.

This is a lightweight, English-oriented lexical heuristic, **not a trained
cross-encoder or verification of factual answer support**. It can demote
semantic paraphrases or overvalue shared words; retain the vector/hybrid
switches, compare with representative labels, and tune on a development set
before evaluating on held-out data.

## Measured fixture results

Measured against real Prisma and pgvector SQL on an isolated local PGlite
database, on 25 December 2026. The vector baseline was run before implementing
hybrid search, then both strategies were run side by side; baseline metrics
matched exactly.

| Metric | Vector only | Hybrid (BM25 + RRF) |
|---|---:|---:|
| Recall@5 | 76.92% | 100.00% |
| Hit rate@5 | 76.92% | 100.00% |
| MRR@5 | 0.6410 | 0.8462 |
| Precision@5 | 16.92% | 21.54% |
| Empty retrieval on unanswerable questions | 50.00% | 50.00% |

The three designed identifier misses (INC-742, ING-105, MON-213) were recovered
by hybrid retrieval. Precision@5 divides relevant unique chunks by the fixed
cutoff of five, even when fewer than five chunks are returned. Many fixture
questions have exactly one relevant chunk, so their maximum possible precision
at five is 20%. Recall, precision, hit rate and MRR are macro-averaged over the
13 answerable questions; empty retrieval is reported separately for the four
unanswerable questions. The latter is **not** a measure of final answer
abstention: retrieval may return text even when the text does not answer a
question.

These values demonstrate the intended regression behavior only. They do not
establish performance on actual PDFs, answer correctness, citation entailment,
production latency, or superiority of hybrid for every query.

## Reproduce

Install dependencies, generate Prisma Client, and initialize a separate
disposable pgvector database using the project's Prisma schema and documented
SQL setup. Explicitly designate it as the evaluation database:

```bash
RAG_EVAL_DATABASE_URL=postgresql://user:password@localhost:5432/documind_eval \
  npm run eval:rag --workspace=server
```

The evaluator creates a temporary synthetic user, uploads no files, inserts
the fictional chunks, evaluates all three retrieval modes, and removes the
synthetic user's database records in a finally block. Never point it at
production; permission to create/delete the temporary rows is required. The
JSON output contains aggregate metrics and per-question retrieved indices.
The CI workflow runs fixture mode in a disposable PostgreSQL/pgvector service
with `--assert-fixture`, failing if the three designed identifiers are missed,
hybrid fixture recall drops below the vector baseline, reranked recall drops below hybrid, either hybrid mode misses a designed identifier, or fixture case counts change.

For a **real-embedding evaluation on the same synthetic text**, provide your
own Gemini API key and enable live mode explicitly:

```bash
RAG_EVAL_DATABASE_URL=postgresql://user:password@localhost:5432/documind_eval \
  npm run eval:rag --workspace=server -- --live
```

Live mode sends the fictional corpus and queries to the configured Gemini
embedding API (38 embedding requests for this dataset; usage may incur costs).
It does not call the answer-generation model. Never commit credentials. The
live mode is not verified with a real API key in this change.

## Evaluate your own documents

Create a local JSON file (do not commit confidential text or labels). Use actual
page-bounded chunks produced by the same chunker as the application
(`textChunkingService.chunkPages`) where possible. Chunk indices are zero-based
array positions within each document; page numbers are one-based. Label all
chunks that provide evidence for each question; use an empty array only for
genuinely unanswerable questions. Example (fictional text):

```json
{
  "name": "small-local-corpus",
  "documents": [
    {
      "key": "manual",
      "title": "Example manual",
      "chunks": [
        {"pageNumber": 1, "content": "The backup retention period is 30 days."},
        {"pageNumber": 2, "content": "A restore drill takes place every quarter."}
      ]
    }
  ],
  "questions": [
    {"id": "q1", "documentKey": "manual", "question": "How long are backups kept?", "relevantChunkIndices": [0]},
    {"id": "q2", "documentKey": "manual", "question": "What is the storage encryption algorithm?", "relevantChunkIndices": []}
  ]
}
```

After setting your Gemini API key and explicitly designating a disposable
pgvector DB, run:

```bash
RAG_EVAL_DATABASE_URL=postgresql://user:password@localhost:5432/documind_eval \
  npm run eval:rag --workspace=server -- --live --dataset=/absolute/path/to/labels.json
```

Custom datasets require explicit live mode. **Gemini receives every chunk and
query text for embedding and API usage may incur cost.** Use only documents
you have permission to send to the configured provider; do not use production
databases or commit datasets, credentials, or evaluation output with
identifying labels. The runner validates document keys, case IDs, page
numbers, nonempty content, size bounds and relevance indices before starting
the evaluation. It uses the same embeddings for all three retrieval strategies,
prints aggregate metrics and per-question rankings (not raw document text),
and removes its temporary database records on normal completion or errors.
An interrupted process may require manual cleanup of its disposable database.
The custom-data execution path requires a real API key and is not exercised
against live Gemini in CI.

## Next measurements

- Add permissioned, representative documents and human relevance labels.
- Compare retrieval latency and recall under the expected document sizes.
- Evaluate answer faithfulness, actual citation support, abstention, and answer correctness.
- Tune candidate limits and reranking on a development dataset; compare on held-out queries.
- Keep the vector-only switch available for regression and rollback.

The BM25 branch calculates document-local term statistics on demand and uses
English tokenization. It is suitable for evaluation on modest English PDFs;
benchmark large or multilingual documents before enabling it broadly.
