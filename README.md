# DocuMind – AI-Powered Document Assistant

> Upload PDFs, ask questions in plain English, and get AI-generated answers backed by **page-level citations** — powered by **Google Gemini** and **Retrieval-Augmented Generation (RAG)**. The retrieval pipeline is implemented directly in TypeScript; no LangChain or LangGraph is required.

---

## ✨ Features

| Feature | Detail |
|---|---|
| 🔐 Authentication | Secure HTTP-only cookie sessions, bcrypt password hashing |
| 📄 PDF Upload | Drag-and-drop, progress bar, 20 MB limit, PDF validation |
| 🤖 RAG Pipeline | Document-scoped vector search or hybrid BM25 + RRF with optional local reranking → Gemini generation |
| 💬 AI Chat | Document-grounded Q&A with validated retrieved-context references and page-level citations |
| 📝 Summaries | Short, detailed, and bullet-point summaries in one click |
| 🗂️ Chat History | Persistent conversations saved to PostgreSQL |
| 🌙 Dark mode | System-aware, toggleable |
| 📱 Responsive | Desktop, tablet, and mobile layouts |

---

## 🏗️ Architecture

```
documind/
├── client/           # React + Vite + TypeScript + Tailwind CSS
│   └── src/
│       ├── pages/    # LandingPage, Login, Register, Dashboard, Documents, Chat
│       ├── components/  # Navbar, ProtectedRoute
│       ├── contexts/    # AuthContext (session management)
│       ├── services/    # Axios wrappers for each API group
│       └── types/       # Shared TypeScript interfaces
│
└── server/           # Express + TypeScript + Prisma
    ├── src/
    │   ├── routes/      # Auth, Documents, Conversations, Health
    │   ├── controllers/ # Business logic entry points
    │   ├── middleware/  # Auth, validation, error handler, upload
    │   ├── services/
    │   │   ├── documents/   # PDF extraction + text chunking
    │   │   ├── embeddings/  # Gemini embedding API
    │   │   ├── rag/         # RAG pipeline (retrieval + generation)
    │   │   └── ai/          # Document summarisation
    │   ├── validators/  # Zod schemas
    │   └── utils/       # Session tokens, response helpers, asyncHandler
    └── prisma/
        ├── schema.prisma   # Prisma schema (User, Document, Chunk, Conversation, Message)
        └── migrations/     # pgvector SQL migration
```

---

## 🔧 Tech Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, React Router v7, Axios, Lucide React
- **Backend**: Node.js, Express 4, TypeScript, Zod validation
- **Database**: PostgreSQL + pgvector (cosine similarity search)
- **ORM**: Prisma 6
- **AI**: Google Gemini API (`@google/genai`) — `gemini-3.5-flash-lite` for chat and summaries, `gemini-embedding-2` for 768-dimensional embeddings (configurable)
- **Auth**: Custom HMAC-SHA256 session tokens, bcryptjs
- **File uploads**: Multer, pdf-parse

---

## 🚀 Getting Started

### Prerequisites

- Node.js ≥ 20 (Node 22 recommended)
- PostgreSQL with the **pgvector** extension installed
- A [Google Gemini API key](https://aistudio.google.com/app/apikey)

### 1. Clone & install

```bash
git clone https://github.com/ajay-reddy-14/DocuMind-Ask-your-PDFs-anything-backed-by-exact-page-citations..git documind
cd documind

# Install all workspace packages
npm install
```

### 2. Configure environment

```bash
# Copy the example file
cp .env.example server/.env

# Edit server/.env and fill in:
#   DATABASE_URL   – your PostgreSQL connection string
#   SESSION_SECRET – at least 32 random characters
#   GEMINI_API_KEY – your Gemini API key
```

### 3. Set up the database

```bash
# Enable pgvector (run once in your PostgreSQL instance)
psql -d your_db -c "CREATE EXTENSION IF NOT EXISTS vector;"

# Create the Prisma-managed tables on a fresh development database
npm run db:migrate
npm run db:generate

# Apply the idempotent pgvector setup after the document_chunks table exists.
psql -d your_db -f server/prisma/migrations/pgvector_setup.sql
```

### 4. Start development servers

```bash
# Terminal 1 – backend (port 3001)
npm run dev:server

# Terminal 2 – frontend (port 5173)
npm run dev:client
```

Open **http://localhost:5173**

---

## 📡 API Reference

All routes are prefixed with `/api`.

### Auth
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/auth/register` | Create account |
| POST | `/auth/login` | Log in |
| POST | `/auth/logout` | Log out |
| GET | `/auth/me` | Current user |

### Documents
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/documents/upload` | Upload PDF (`multipart/form-data`) |
| GET | `/documents` | List user's documents |
| GET | `/documents/:id` | Get document details |
| DELETE | `/documents/:id` | Delete document + all data |
| POST | `/documents/:id/summary` | Generate AI summary |

### Conversations
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/conversations` | Create conversation |
| GET | `/conversations` | List conversations |
| GET | `/conversations/:id` | Get conversation |
| DELETE | `/conversations/:id` | Delete conversation |
| GET | `/conversations/:id/messages` | Fetch messages |
| POST | `/conversations/:id/messages` | Send message (triggers RAG) |

---

## 🔄 RAG Pipeline

```
User question
      │
      ▼
Require compatible, model-tagged indexed chunks
      │
      ▼
Embed question (Gemini gemini-embedding-2, 768 dimensions)
      │
      ▼
Exact pgvector cosine similarity search within the selected document/model
(top 5 chunks, configurable threshold; 0.65 by default)
      │
      ▼
Optional hybrid mode: fuse semantic and BM25 keyword ranks (RRF)
      │
      ▼
Optional evidence reranking of the fused pool, then select five chunks
      │
      ▼
Build grounded prompt with retrieved context + page numbers
      │
      ▼
Gemini generates structured JSON with answer + cited context IDs
      │
      ▼
Validate IDs against retrieved chunks, then return answer + page references
```

---

## RAG evaluation and hybrid search

DocuMind includes a reproducible, hand-labeled synthetic retrieval benchmark
and a configurable hybrid retriever. Hybrid retrieval combines document-local
BM25 lexical ranking and cosine similarity using reciprocal rank fusion.
Set `RAG_RETRIEVAL_MODE=hybrid` in the server environment to try it; the
default remains `vector` pending representative real-model evaluation.
Set `RAG_RETRIEVAL_MODE=hybrid-rerank` to try a local second stage that
reranks the full fused candidate pool by rank prior, unique query-term coverage
and proximity before selecting five contexts; no additional API or dependency.

See [RAG evaluation and benchmark results](docs/rag-evaluation.md) for the
baseline, comparison, metrics and commands. The fixture intentionally tests
identifier rescue and does not measure production AI accuracy. An explicitly
designated disposable database is required; optional `--live` mode calls the
configured Gemini embedding API. You can also pass a local, human-labeled
JSON corpus with `--live --dataset=/absolute/path/to/labels.json` to compare
all three modes on real documents you have permission to process. See the
[dataset format and privacy precautions](docs/rag-evaluation.md#evaluate-your-own-documents).

## Migrating existing installations

The previous Gemini model defaults have been retired. Update your server's
environment using `.env.example`; simply updating the code does not override
an existing `.env` value. The database uses a fixed `vector(768)` column;
the embedding service explicitly requests 768 dimensions and rejects invalid
vectors. See Google's [model lifecycle](https://ai.google.dev/gemini-api/docs/deprecations)
and [embedding documentation](https://ai.google.dev/gemini-api/docs/embeddings).

For an existing database, back it up first. Apply the idempotent
`server/prisma/migrations/pgvector_setup.sql` script to the correct database
to add the nullable `embedding_model` column and supporting index; reconcile
the change with your existing Prisma migration history before deploying.
Regenerate the Prisma Client. Previously indexed chunks have no model tag and
are deliberately excluded from retrieval. Re-upload those PDFs to index them
with the current model. Existing files and conversations are not deleted by the
schema update. Never relabel old vectors as new-model vectors without re-embedding.

## Testing

```bash
npm run db:generate
npm run build:server
npm run build:client
npm test --workspace=server
```

Unit tests mock Gemini and PostgreSQL calls. To run the optional pgvector
integration test, use a disposable PostgreSQL database with pgvector and the
updated Prisma schema, set the server environment (including a dummy Gemini
API key), then run:

```bash
RUN_DB_INTEGRATION_TESTS=1 npm test --workspace=server
```

This test checks real SQL insertions, filtered cosine retrieval and exclusion
of legacy or different-model vectors without calling the Gemini API. GitHub
Actions runs the builds, unit tests and integration test on pull requests and
pushes to main.

Source IDs are validated against retrieved chunks; this does **not** prove
that every statement is entailed by the cited text. Measure retrieval quality
and answer faithfulness on representative PDFs before tuning the similarity
threshold or claiming measured accuracy. Exact document-scoped search favors
recall on modest PDFs; benchmark latency before adopting it for very large
documents. The optional IVFFlat index is not used by this exact retriever.

---

## 🌐 Deployment

### Backend – Render
1. Create a new **Web Service** pointing to the `server/` directory.
2. Build command: `npm run build`
3. Start command: `node dist/index.js`
4. Add all environment variables from `.env.example`.

### Frontend – Vercel
1. Import the repo and set **Root Directory** to `client/`.
2. Framework preset: **Vite**.
3. Set `VITE_API_URL` if the backend is on a different domain and update `vite.config.ts`.

### Database – Neon / Supabase / Railway
Use any managed PostgreSQL service that supports the **pgvector** extension.

---

## 🔒 Security Highlights

- Passwords hashed with bcrypt (12 rounds)
- Session tokens signed with HMAC-SHA256 and stored in HTTP-only cookies
- File MIME type and size checks (file signature validation not yet implemented)
- Parameterized Prisma and pgvector queries
- Helmet security headers
- Rate limiting on all routes (stricter on auth endpoints)
- CORS restricted to `CLIENT_URL`
- API keys never exposed to the frontend

---

## 📋 Development Phases

- [x] **Phase 1**: Project setup, monorepo, TypeScript, Prisma schema, Vite config
- [x] **Phase 2**: Authentication (register, login, logout, session)
- [x] **Phase 3**: PDF upload, text extraction, chunking
- [x] **Phase 4**: Gemini integration, basic chat (live API verification pending)
- [x] **Phase 5**: Custom RAG pipeline, embeddings, pgvector search, citation ID validation
- [ ] **Phase 6**: Summaries and chat history implemented; complete database/API verification and deploy

---

## 📝 License

MIT

