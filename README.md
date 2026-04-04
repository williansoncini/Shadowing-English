# Shadowing English

English training app focused on the **Shadowing** technique — listen and repeat simultaneously while following along with text and translations.

## Stack

- **Backend:** FastAPI (Python 3.12)
- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS
- **Database:** PostgreSQL 16
- **TTS:** OpenAI TTS API
- **Translation:** OpenAI GPT-4o-mini (configurable provider)
- **Infrastructure:** Docker Compose

## Quick Start

```bash
# 1. Clone and enter directory
cd ingles

# 2. Copy env file and set your encryption key
cp .env.example .env
# Edit .env and set ENCRYPTION_KEY (generate with: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())")

# 3. Start all services
docker compose up --build

# 4. Open in browser
# Frontend: http://localhost:5173
# API docs: http://localhost:8000/docs
```

## Usage

1. Go to **Settings** and enter your OpenAI API key
2. Add a document (upload PDF or paste text)
3. Click **Train** on any document
4. Use **Play** to hear the text read aloud, segment by segment
5. Click any word to hear its pronunciation
6. Translation loads automatically beneath each segment

## Features

- Upload PDF or paste plain text
- Automatic text segmentation by paragraphs
- Line-by-line English text with translation below
- TTS playback with configurable voice and speed
- Click any word to hear pronunciation
- Progress saved per document
- Multiple translation languages (pt-BR, es, fr, de, it, ja, ko, zh)
- Configurable display (paragraphs/words count per page)
- Minimal, clean UI

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/documents/upload` | Upload PDF file |
| POST | `/api/documents/upload/text` | Upload plain text |
| GET | `/api/documents` | List all documents |
| GET | `/api/documents/{id}` | Get document details |
| DELETE | `/api/documents/{id}` | Delete document |
| GET | `/api/documents/{id}/segments` | Get segments (paginated) |
| POST | `/api/translate` | Translate segment on demand |
| POST | `/api/tts` | Text-to-speech (returns MP3) |
| POST | `/api/tts/word` | Single word TTS |
| GET | `/api/training/{doc_id}` | Get training progress |
| PUT | `/api/training/{doc_id}` | Update training progress |
| GET | `/api/settings` | Get user settings |
| PUT | `/api/settings` | Update user settings |
