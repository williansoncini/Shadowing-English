# Shadowing English

English training app focused on the **Shadowing** technique — listen and repeat simultaneously while following along with text and translations. Also includes **AI conversation practice** and **writing exercises** to build your English skills interactively.

## Stack

- **Backend:** FastAPI (Python 3.12)
- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS
- **Database:** PostgreSQL 16
- **TTS:** OpenAI TTS API / ElevenLabs (optional, higher quality)
- **Translation & AI:** OpenAI GPT-4o-mini (AI tutor, writing feedback, grammar exercises)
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

## Environment Notes

- `ENCRYPTION_KEY` is mandatory outside tests. The API now fails fast instead of generating a temporary key at runtime.
- `CORS_ORIGINS` and `TRUSTED_HOSTS` are configurable allowlists for the public deployment surface.
- `UPLOAD_DIR` defaults to `uploads`, which works both locally and inside the container (`/app/uploads`).
- Keep `.env` local only. Commit only `.env.example`.

## Getting API Keys

### OpenAI API Key (required)

The OpenAI key is used for translation, TTS (text-to-speech), AI conversation practice, and writing feedback.

1. Go to [platform.openai.com](https://platform.openai.com)
2. Sign up or log in
3. Click your profile icon → **API keys**
4. Click **Create new secret key**, give it a name, and copy it
5. ⚠️ The key is shown only once — save it immediately
6. Paste it in the app under **Settings → OpenAI API Key**

> **Cost note:** GPT-4o-mini and TTS are very affordable. A typical language-learning session costs a few cents. Add credits at [platform.openai.com/account/billing](https://platform.openai.com/account/billing).

---

### ElevenLabs API Key (optional — higher quality TTS)

ElevenLabs provides much more natural-sounding speech. The **free tier** gives 10,000 characters/month and access to all premade voices.

1. Go to [elevenlabs.io](https://elevenlabs.io)
2. Sign up for a free account (no credit card required)
3. Click your profile icon (bottom-left) → **Profile + API key**
4. Click the eye icon next to your API key to reveal it, then copy it
5. Paste it in the app under **Settings → ElevenLabs API Key**

> **Free tier voices:** All voices marked with ★ in the Settings dropdown are available on the free plan. Premium/cloned voices require a paid plan.

> **Speed note:** ElevenLabs supports real speed control (0.7×–1.2×). When no ElevenLabs key is set, OpenAI TTS is used as fallback.

---

## Usage

1. Go to **Settings** and enter your OpenAI API key (and optionally ElevenLabs)
2. Add a document (upload PDF, paste text, or generate AI content)
3. Click **Train** on any document
4. **Shadowing tab:** Use **Play** to hear the text read aloud, segment by segment — repeat along!
5. **Conversation tab:** After shadowing, chat with your AI tutor about the text to practice speaking
6. Go to **Writing** to practice free writing or grammar exercises with instant AI feedback
7. Click any word during shadowing to hear its pronunciation

## Features

### Shadowing
- Upload PDF or paste plain text
- AI-generated content on any topic and difficulty level
- Automatic text segmentation by paragraphs
- Line-by-line English text with translation below
- TTS playback with configurable voice and speed
- Click any word to hear pronunciation
- Progress saved per document
- Multiple translation languages (pt-BR, es, fr, de, it, ja, ko, zh)

### Conversation Practice
- After a Shadowing session, switch to the **Conversation** tab
- Chat with Sam, your AI English tutor, who knows the document context
- The tutor gently corrects grammar errors and keeps the conversation going
- Practice speaking/writing about topics you just read

### Writing Practice
- **Free Writing:** Write anything in English and get instant AI feedback — grammar corrections, strengths, and tips
- **Grammar Exercises:** Choose a grammar topic (12 topics: To Be, Simple Past, Present Perfect, Modal Verbs, Conditionals, and more) and the AI generates a unique exercise, then checks your answer with detailed feedback

### Settings
- OpenAI TTS voices: alloy, echo, fable, onyx, nova, shimmer
- ElevenLabs voices: 25+ premade free voices + any cloned/professional voices on your account
- Speed control (0.5×–1.5×)
- Configurable display (paragraphs/words count per page)
- Multiple translation languages
- Minimal, clean UI

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/documents/upload` | Upload PDF file |
| POST | `/api/documents/upload/text` | Upload plain text |
| POST | `/api/documents/generate` | Generate AI content |
| GET | `/api/documents` | List all documents |
| GET | `/api/documents/{id}` | Get document details |
| DELETE | `/api/documents/{id}` | Delete document |
| GET | `/api/documents/{id}/segments` | Get segments (paginated) |
| POST | `/api/translate` | Translate segment on demand |
| POST | `/api/tts` | Text-to-speech (returns MP3) |
| POST | `/api/tts/word` | Single word TTS |
| GET | `/api/tts/elevenlabs/voices` | List ElevenLabs voices |
| GET | `/api/training/{doc_id}` | Get training progress |
| PUT | `/api/training/{doc_id}` | Update training progress |
| POST | `/api/conversation` | AI tutor chat |
| POST | `/api/writing/check` | Check free writing |
| POST | `/api/writing/exercise` | Generate grammar exercise |
| POST | `/api/writing/exercise/check` | Check exercise answer |
| GET | `/api/settings` | Get user settings |
| PUT | `/api/settings` | Update user settings |

## Contributing

This is an open-source project! Contributions are very welcome.

### How to contribute

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/your-feature`
3. Make your changes with clear commits
4. Test locally with `docker compose up --build`
5. Open a Pull Request describing what you changed and why

### Ideas for contributions

- Add more translation providers (Google Translate, DeepL)
- Add more grammar exercise topics and exercise types
- Add pronunciation scoring (record user's voice and compare)
- Add spaced repetition for vocabulary review
- Add streaks / gamification
- Dark mode improvements
- Mobile-optimized layout
- Add more TTS providers (Azure, Google Cloud TTS)
- Internationalize the UI (not just the translations of documents)

### Development setup

```bash
# Backend (hot reload)
docker compose up api db

# Frontend (separate terminal, hot reload)
cd web && npm install && npm run dev
```

The frontend proxies `/api` to `http://localhost:8000` via Vite config.

## Testing

```bash
# Backend
cd api && pytest -q

# Frontend
cd web && npm test
cd web && npm run coverage
cd web && npm run build
```

The repository now includes:

- backend pytest coverage for settings encryption, security headers, document upload, and training progress
- frontend Vitest coverage for home page loading, document list actions, and text upload flows
- GitHub Actions CI for backend tests, frontend tests, and production build validation
- CodeQL and Dependabot configuration for public-repo maintenance

Coverage gates currently enforced in CI:

- backend: minimum 45% on the API/router + config/encryption slice under pytest-cov
- frontend: minimum 65% statements, 60% branches/functions, and 70% lines on the main tested UI surfaces under Vitest coverage

## Public GitHub Checklist

1. Enable branch protection on `main` and require the `CI` workflow to pass before merge.
2. Enable GitHub private vulnerability reporting so reports land outside public issues.
3. Store deployment-only secrets in GitHub Actions or hosting provider secrets, never in tracked files.
4. Keep `.env.example` updated whenever a new required variable is introduced.
5. Review Dependabot PRs and CodeQL alerts as part of normal maintenance.

## License

MIT
