# DocuMind

**Ask questions about your PDFs and trace answers back to their source pages.**

DocuMind is a full-stack document intelligence application built with a
**custom retrieval-augmented generation (RAG) pipeline in TypeScript**.
It combines PostgreSQL/pgvector, BM25 keyword search, reciprocal rank fusion
(RRF), optional evidence reranking, and Google Gemini to retrieve relevant
document passages and generate answers with page-level references.

[![DocuMind CI](https://github.com/ajay-reddy-14/DocuMind-Ask-your-PDFs-anything-backed-by-exact-page-citations./actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ajay-reddy-14/DocuMind-Ask-your-PDFs-anything-backed-by-exact-page-citations./actions/workflows/ci.yml)

**No LangChain or LangGraph.** The retrieval, ranking, context assembly, and
citation-ID validation are implemented directly in the application.

[Benchmark](#retrieval-benchmark) · [Architecture](#architecture) ·
[Quick start](#quick-start) · [Testing](#testing) · [Roadmap](#roadmap)

## Retrieval benchmark

| Metric @ 5 | Vector baseline | BM25 + vector (RRF) | Hybrid + reranking |
| :--- | ---: | ---: | ---: |
| Recall | 76.92% | 100.00% | **100.00%** |
| Hit rate | 76.92% | 100.00% | **100.00%** |
| Mean reciprocal rank (MRR) | 0.6410 | 0.8462 | **0.9487** |
| Precision | 16.92% | 21.54% | **21.54%** |

Hybrid retrieval recovered all labeled evidence in this fixture at the top-five
cutoff (+23.08 percentage points of recall over vector search). Reranking
improved aggregate MRR further while preserving recall; one question ranked
worse after reranking.

**Reproducible experiment:** two fictional documents, 21 chunks, 17 questions
(13 answerable and 4 unanswerable), hand-specified relevance labels, and deterministic
synthetic topic embeddings. The comparison runs through the actual pgvector
and BM25 queries. It does **not** measure Gemini embedding quality, production PDF
accuracy, answer correctness, or citation faithfulness. Retrieval metrics are
macro-averaged over answerable questions.

The [verified main-branch CI run](https://github.com/ajay-reddy-14/DocuMind-Ask-your-PDFs-anything-backed-by-exact-page-citations./actions/runs/51947971325)
passed all 69 automated tests and the three-way benchmark. See
[the evaluation guide](docs/rag-evaluation.md) for methodology, formulas, and
how to use a labeled corpus of your own.

## Features

| Capability | Implementation |
| :--- | :--- |
| Document ingestion | Drag-and-drop PDF upload (20 MB default), PDF header checks, page-aware extraction and overlapping, sentence-aware chunks |
| Document Q&A | Semantic retrieval, optional BM25 hybrid search, local reranking and Gemini generation |
| Page-level citations | Structured context IDs validated against returned chunks, mapped to source page and chunk index |
| AI summaries | Short overview, detailed summary, and key points |
| Persistent chat | Conversation and message history stored in PostgreSQL |
| Document management | Per-user documents, processing status, and document deletion |
| Account security | bcrypt passwords, signed HTTP-only cookie sessions, authenticated API routes |
| Interface | Responsive React UI, light/dark theme, document library and chat |

## Architecture

### PDF ingestion

```text
PDF upload
    ↓
Page-level text extraction
    ↓
Sentence-aware chunks
    ↓
Generate Gemini embeddings
    ↓
PostgreSQL + pgvector
(text, page numbers, model tags and embeddings)
```

Each indexed chunk retains its document ID, page number, chunk index, text,
and embedding-model tag. The vector schema uses 768 dimensions, and
page-bounded chunking targets 2,800 characters with up to 400 characters of
overlap. Image-only/scanned PDFs without extractable text are not supported by
an OCR pipeline.

### Question answering

```text
Question + selected document
    ↓
Check compatible indexed chunks → no compatible chunks → re-index PDF
    ↓
Gemini question embedding
    ↓
Select retrieval mode
    ├── vector
    │   └── Exact document-scoped cosine search
    │           ↓
    │       Top 5 chunks
    │
    └── hybrid / hybrid-rerank
        ├── Top 20 semantic candidates
        └── Top 20 BM25 keyword candidates
                ↓
        Reciprocal rank fusion (up to 40 unique candidates)
                ↓
        Optional local evidence reranking (hybrid-rerank)
                ↓
            Top 5 chunks
    ↓
Grounded prompt + recent conversation
    ↓
Gemini structured JSON response
    ↓
Validate cited context IDs
    ↓
Answer + page-level references
```

### Retrieval modes

| Mode | Ranking |
| :--- | :--- |
| `vector` (default) | Exact cosine similarity; document/model-scoped; default similarity threshold 0.65 |
| `hybrid` | Up to 20 candidates each from cosine and BM25; reciprocal rank fusion; top 5 results |
| `hybrid-rerank` | Rerank the full fused pool (up to 40 unique candidates) using rank prior, distinct query-term coverage and proximity; top 5 results |

The reranker is a lightweight deterministic lexical heuristic, **not a neural
cross-encoder**. It requires no additional API call or dependency. Query
embeddings and answer generation still use Gemini.

The generator receives uniquely numbered retrieved contexts and is instructed
to answer from those contexts only. A strict JSON schema rejects malformed
responses, missing citations, and out-of-range context IDs; the application
returns an insufficient-context response instead of inventing page references.
Valid citation IDs are deduplicated by page. ID validity is not proof that a
cited passage genuinely entails every statement in an answer.

## Tech stack

| Layer | Technologies |
| :--- | :--- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router, Axios, Lucide |
| Backend | Node.js, Express 4, TypeScript, Zod, Multer, pdf-parse |
| Database | PostgreSQL, pgvector, Prisma 6 |
| AI | Google Gemini via `@google/genai`; configurable chat and embedding models |
| Retrieval | Cosine similarity, PostgreSQL full-text tokenization + BM25, reciprocal rank fusion, evidence reranking |
| Security | bcrypt, HMAC-SHA256 session tokens, HTTP-only cookies, Helmet, rate limiting |
| Testing | Jest, pgvector integration tests, deterministic RAG benchmark, GitHub Actions |

### Codebase map

```text
DocuMind/
├── client/src/                   # React pages, components, API clients
├── server/
│   ├── src/
│   │   ├── controllers/          # Auth, document and conversation operations
│   │   ├── services/
│   │   │   ├── documents/        # PDF text extraction and chunking
│   │   │   ├── embeddings/       # Vector store, BM25, RRF, evidence reranker
│   │   │   ├── rag/              # Retrieval, generation and citation validation
│   │   │   └── ai/               # Document summaries
│   │   ├── evaluation/          # Fixtures, metrics and labeled-corpus runner
│   │   ├── __tests__/            # Unit and database integration coverage
│   │   └── middleware/           # Authentication, validation, uploads
│   └── prisma/                   # Database schema and pgvector SQL setup
├── docs/rag-evaluation.md        # Evaluation methods and reproduction
└── .github/workflows/ci.yml      # CI builds, tests and benchmark
```

Explore the core implementation: [vector store](server/src/services/embeddings/vectorStore.service.ts),
[rank fusion](server/src/services/embeddings/rankFusion.ts),
[evidence reranker](server/src/services/embeddings/evidenceReranker.ts),
[RAG service](server/src/services/rag/rag.service.ts),
[retrieval metrics](server/src/evaluation/retrievalMetrics.ts).

## Quick start

### 1. Prerequisites

- Node.js 22 (recommended), npm, and PostgreSQL with pgvector installed.
- A fresh development database and a
  [Gemini API key](https://aistudio.google.com/app/apikey).
- The `psql` client for the SQL setup.

### 2. Clone and install

```bash
git clone https://github.com/ajay-reddy-14/DocuMind-Ask-your-PDFs-anything-backed-by-exact-page-citations..git documind
cd documind
npm ci
cp .env.example server/.env
```

Edit `server/.env`:

| Variable | Purpose |
| :--- | :--- |
| `DATABASE_URL` | Connection string for the development PostgreSQL database |
| `SESSION_SECRET` | Random secret of at least 32 characters |
| `GEMINI_API_KEY` | Your own Gemini API key (server-only) |
| `GEMINI_CHAT_MODEL` | Chat and summary model; configured default in `.env.example` |
| `GEMINI_EMBEDDING_MODEL` | Embedding model; configured default in `.env.example` |
| `EMBEDDING_DIMENSIONS` | Must match the fixed 768-dimensional schema |
| `RAG_RETRIEVAL_MODE` | `vector`, `hybrid`, or `hybrid-rerank` |
| `RAG_SIMILARITY_THRESHOLD` | Default 0.65 for semantic candidate filtering |
| `CLIENT_URL` | Allowed frontend origin (default: `http://localhost:5173`) |
| `PORT` | Backend port (default: 3001) |

Generate a session secret with:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Keep credentials out of Git. Use a supported Gemini model from your account;
changing embedding models requires re-indexing affected files.

### 3. Initialize pgvector and Prisma

Run the following on a **fresh development database only**. In the shell,
set `DATABASE_URL` to the same connection string as `server/.env`.

```bash
export DATABASE_URL='postgresql://user:password@localhost:5432/documind'
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c 'CREATE EXTENSION IF NOT EXISTS vector;'
npm exec --workspace=server -- prisma db push --skip-generate
npm run db:generate
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f server/prisma/migrations/pgvector_setup.sql
```

For an existing database, first back up the database and follow
[the migration notes](#existing-installations); do not use a fresh-database
setup as a production migration procedure.

### 4. Start DocuMind

```bash
npm run dev:server   # Terminal 1 — http://localhost:3001
npm run dev:client   # Terminal 2 — http://localhost:5173
```

Open [http://localhost:5173](http://localhost:5173), create an account, upload a
text-based PDF and wait until it is processed, then start a conversation.
The Vite development proxy forwards `/api` requests to the backend.

To try the advanced retrieval path, set
`RAG_RETRIEVAL_MODE=hybrid-rerank` in `server/.env` and restart the backend.
Vector mode remains the default until representative real-model evaluation.

### Existing installations

Back up the database before changes. Apply the idempotent
[pgvector setup SQL](server/prisma/migrations/pgvector_setup.sql) to add the
nullable embedding-model column and supporting index where needed, reconcile
with existing Prisma migration history, and regenerate Prisma Client.
Legacy unversioned or incompatible model embeddings are intentionally excluded
from retrieval. Re-upload the affected PDFs to generate compatible embeddings;
never relabel old vectors as vectors from a new model. Updating source code
does not automatically replace values in an existing `.env`.

## Optional local voice input

Ask questions by microphone using TinyASR in English, Hindi or Telugu. Follow the [voice setup guide](docs/voice-input.md) to install the pinned local assets before building the frontend. Recordings remain on the device; submitted text uses the existing Gemini RAG pipeline.

## Testing

```bash
npm run db:generate
npm run build:server
npm run build:client
npm test --workspace=server
```

The unit suite mocks database/API calls. To include the two real pgvector
integration tests, point the server environment at a separate disposable,
initialized database, use a dummy Gemini API key, and run:

```bash
RUN_DB_INTEGRATION_TESTS=1 npm test --workspace=server
```

CI builds both workspaces, starts disposable PostgreSQL/pgvector, runs the
unit and real-database integration tests, and validates the synthetic
retrieval benchmark on pushes to main and pull requests.

### Reproduce the RAG experiment

Use an explicitly designated disposable pgvector database with the updated
Prisma schema and pgvector SQL setup:

```bash
RAG_EVAL_DATABASE_URL=postgresql://user:password@localhost:5432/documind_eval \
  npm run eval:rag --workspace=server -- --assert-fixture
```

Fixture mode uses no live Gemini API calls. The evaluator reports recall,
precision, hit rate, reciprocal rank, empty retrieval on unanswerable
questions, and per-question rankings for all three modes. To evaluate an
authorized labeled corpus using real embeddings, add
`--live --dataset=/absolute/path/to/labels.json` (requires a real Gemini key,
sends document/query text to Gemini, and may incur costs). Never point
evaluation at production or commit private datasets. See the
[dataset format and precautions](docs/rag-evaluation.md#evaluate-your-own-documents).

## API reference

All endpoints are prefixed with `/api`. Document and conversation endpoints
require an authenticated session and enforce ownership checks.

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| GET | `/health` | Server health |
| POST | `/auth/register` | Create account |
| POST | `/auth/login` | Log in |
| POST | `/auth/logout` | Log out |
| GET | `/auth/me` | Current user |
| POST | `/documents/upload` | Upload PDF as multipart form data |
| GET | `/documents` | List documents |
| GET | `/documents/:id` | Document details |
| DELETE | `/documents/:id` | Delete document and associated data |
| POST | `/documents/:id/summary` | Generate summary |
| POST | `/conversations` | Create conversation |
| GET | `/conversations` | List conversations |
| GET | `/conversations/:id` | Conversation details |
| DELETE | `/conversations/:id` | Delete conversation |
| GET | `/conversations/:id/messages` | Get messages |
| POST | `/conversations/:id/messages` | Send a question and trigger RAG |

## Security and deployment

- Signed HTTP-only session cookies, bcrypt password hashing, parameterized SQL,
  request validation, Helmet and rate limiting.
- Upload MIME, size and PDF header checks reject obvious non-PDF files before
  indexing. A file must begin with a PDF version header; this is not full PDF
  validation, malware scanning, or OCR.
- Document text and queries are sent to the configured Gemini API during
  indexing and Q&A. Only upload files you have permission to process.
- Retrieved document text and conversation history are treated as untrusted
  context in generation instructions; this is not a guarantee against prompt
  injection or hallucinations.

For deployment, build the server and client from the repository root using
the workspace scripts. Serve the generated Vite output, run the server
with `npm run start --workspace=server`, use HTTPS, configure persistent PDF
storage and a PostgreSQL provider supporting pgvector, and set the server
environment securely. Prefer a same-site setup or reverse proxy for
authenticated requests (the current session cookie uses `SameSite=Lax` and is
secure in production). When configuring a separate frontend API URL, set
`VITE_API_URL` to the full API base including `/api` and verify credentials/CORS.
Live deployment and end-to-end Gemini verification are still pending.

## Roadmap

- [x] Account sessions, PDF ingestion, document library, chat and summaries
- [x] Custom document-scoped semantic RAG with page citation-ID validation
- [x] BM25 + reciprocal rank fusion and reproducible retrieval evaluation
- [x] Opt-in evidence reranking and labeled-corpus evaluation
- [ ] Live Gemini evaluation on representative PDFs and citation faithfulness scoring
- [ ] Follow-up question rewriting and prompt-injection regression evaluation
- [ ] Retrieval latency and API-cost benchmarks
- [ ] Production deployment, observability, and verified end-to-end demo

## License

MIT (as previously stated in this README; a standalone license file has not
been added).
