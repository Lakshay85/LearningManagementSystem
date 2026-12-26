# LMS Core Backend (Python/FastAPI)

This is the core backend API for the Learning Management System, built with **Python 3.12** and **FastAPI**.

## Features

- **Authentication**: JWT-based auth with access and refresh tokens.
- **Role-Based Access Control**: Admins, Faculty, Students, and Parents.
- **Course & Syllabus Management**: Sections, content links (videos, documents, assignments).
- **Media Uploads**: Local storage system for uploaded videos and documents.
- **AI Teaching Assistant & RAG Engine**: Structure-aware parsing, pgvector cosine search, intent classification, a memory of the conversation, and SSE streaming token generation.
- **In-Process Event Dispatcher**: Asynchronous event dispatching for notifications and SSE client streams without external broker dependencies.
- **Asynchronous Database Queries**: Powered by SQLAlchemy async engines and Asyncpg with pgvector extension.

## Tech Stack

- **Framework**: FastAPI
- **Database**: PostgreSQL 16 + pgvector (SQLAlchemy async)
- **AI & RAG**: Groq (`qwen/qwen3.8-27b`), FastEmbed (`BAAI/bge-large-en-v1.5`), LangChain
- **Validation**: Pydantic v2
- **Testing**: pytest & pytest-asyncio

---

## Directory Structure

```
lms-backend/
├── app/
│   ├── assignments/    # Assignments, submissions, grading
│   ├── auth/           # Authentication routes & JWT strategies
│   ├── calendar/       # Calendar and its feed for calendar apps
│   ├── chat/           # Chat session & message persistence
│   ├── courses/        # Course and syllabus routers & schemas
│   ├── discussions/    # Questions and answers under lessons
│   ├── documents/      # Document management & file routers
│   ├── family/         # Parents linked to students
│   ├── health/         # API Healthcheck endpoint
│   ├── ingestion/      # In-memory queue of the older /ingest API
│   ├── intent/         # LLM intent detector & response generator
│   ├── jobs/           # Background worker and its queue
│   ├── live/           # Live classes and attendance
│   ├── llm/            # LLM & embedding provider adapters
│   ├── media/          # Audio extraction with ffmpeg
│   ├── messaging/      # In-process asynchronous event dispatcher
│   ├── models/         # SQLAlchemy models (LMS & RAG)
│   ├── notifications/  # Notification services, consumers & SSE
│   ├── payments/       # Checkout, coupons, earnings and payouts
│   ├── rag/            # Full RAG pipeline, structure parser, vector retrieval
│   ├── storage/        # File storage provider
│   ├── study/          # Transcripts, summaries, flashcards, practice
│   ├── users/          # Profile management
│   ├── videos/         # Video routers, streaming & uploads
│   ├── config.py       # Pydantic Settings
│   ├── database.py     # SQLAlchemy connection session helper
│   ├── database_init.py# Automatic pgvector & index initializer
│   ├── worker.py       # The background worker as its own process
│   └── main.py         # Application entrypoint & lifespan
├── tests/              # Python test suite
├── Dockerfile          # Production Dockerfile
├── requirements.txt    # Python dependencies
└── README.md           # This file
```

---

## Running the Application

### 1. Prerequisites
- Python 3.11+
- PostgreSQL with pgvector (run via the root `docker-compose.yml`)

### 2. Configure Environment
Create a `.env` file in the root of `lms-backend/` based on `.env.example`:
```env
PORT=8000
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_USER=postgres
DATABASE_PASSWORD=root
DATABASE_NAME=lms
JWT_ACCESS_SECRET=your-jwt-access-secret
JWT_REFRESH_SECRET=your-jwt-refresh-secret
LLM_PROVIDER=groq
GROQ_API_KEY=your-groq-api-key
GROQ_MODEL=qwen/qwen3.8-27b
EMBEDDING_PROVIDER=fastembed
EMBEDDING_MODEL=BAAI/bge-large-en-v1.5
EMBEDDING_DIMENSIONS=1024
```

### 3. Run Locally (Dev)
```bash
# Install dependencies
pip install -r requirements.txt

# Start FastAPI development server
python -m uvicorn app.main:app --port 8000 --reload
```

---

## Email

Without SMTP settings, emails are saved as `.eml` files in `lms-backend/outbox` so that links can be tried locally.
To send real ones, fill in the SMTP values in `.env` (examples for Gmail, Brevo and Resend are in `.env.example`),
restart, and use **System Settings > Email > Send a test email to me** as an administrator.

---

## Background worker

Reading documents, transcribing videos and writing study material happen in the background. The jobs are rows in the
table `background_jobs`, so they survive a restart. By default the worker runs inside the web server. To give it a process
of its own, set `RUN_WORKER=false` for the web server and start:
```bash
python -m app.worker
```

**Transcripts** need `GROQ_API_KEY`. The sound of a video is sent to Groq in parts of ten minutes; the video itself is not.
Groq's free plan accepts about 30 minutes of sound per hour and 2 hours per day, so longer lectures pause and go on by
themselves. ffmpeg comes with the package `imageio-ffmpeg`.

**Search model:** with `EMBEDDING_PROVIDER=fastembed`, the first lesson or question downloads a model of about 1.2 GB to
`~/.cache/fastembed`.

---

## Homework files

Files of assignments are kept in `PRIVATE_FILES_PATH` (by default `lms-backend/private_files`, in Docker the volume
`lms_private_files`). They are never public and never sent to a CDN. Back this folder up together with the database.

---

## Database changes

The app applies new migrations from `migrations/versions` when it starts. After changing a model:
```bash
python -m alembic revision --autogenerate -m "what changed"
```
Check the generated file before starting the app.

---

## Testing

The end-to-end tests need a throwaway PostgreSQL. They wipe it, so its name must end in `_test`:
```bash
docker run -d --rm --name lms-test-postgres --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD=test -e POSTGRES_DB=lms_test -p 127.0.0.1:55432:5432 pgvector/pgvector:pg16
```
Set `TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/lms_test`. Without it those tests are skipped.

Run tests with `pytest` inside the `lms-backend` directory:
```bash
# Run all tests
pytest

# Run tests with coverage
pytest --cov=app
```
