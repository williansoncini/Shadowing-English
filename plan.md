# English Shadowing Training App

---

## PARTE 1 — PROMPT DE IMPLEMENTAÇÃO

> Use o prompt abaixo para passar a um agente de IA (Copilot, ChatGPT, etc.) para que ele implemente a aplicação completa.

---

### Prompt

Crie uma aplicação completa de treinamento de inglês com foco em **Shadowing English**. A aplicação permite ao usuário importar documentos (PDF ou texto puro), exibir o conteúdo segmentado com tradução linha a linha, e reproduzir o áudio via Text-to-Speech para acompanhamento em tempo real.

**Stack técnica:**
- **Backend:** Python 3.12+ com FastAPI
- **Frontend:** React 18+ com TypeScript e Vite
- **Banco de dados:** PostgreSQL 16
- **Infraestrutura:** Docker Compose orquestrando 3 serviços: `api`, `db` e `web`
- **TTS:** OpenAI TTS API (modelo `tts-1`, voz `alloy` como padrão, permitir troca de voz nas configurações)
- **Tradução:** Arquitetura de provider configurável — implementar OpenAI (GPT-4o-mini) como provider padrão, com interface abstrata para adicionar Google Translate, DeepL, etc. no futuro
- **Extração de PDF:** PyMuPDF (fitz) ou pdfplumber

**Estrutura de diretórios esperada:**

```
/
├── docker-compose.yml
├── api/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── alembic/              # migrations
│   ├── app/
│   │   ├── main.py           # FastAPI app entry
│   │   ├── config.py         # settings (Pydantic BaseSettings)
│   │   ├── database.py       # SQLAlchemy async engine + session
│   │   ├── models/           # SQLAlchemy models
│   │   │   ├── document.py   # Document, DocumentSegment
│   │   │   └── settings.py   # UserSettings
│   │   ├── schemas/          # Pydantic schemas
│   │   ├── routers/
│   │   │   ├── documents.py  # CRUD documentos, upload PDF/texto
│   │   │   ├── training.py   # sessão de treino, progresso
│   │   │   ├── tts.py        # endpoint TTS
│   │   │   ├── translation.py# endpoint tradução
│   │   │   └── settings.py   # configurações do usuário
│   │   ├── services/
│   │   │   ├── pdf_parser.py # extração de texto de PDF
│   │   │   ├── tts_service.py# integração OpenAI TTS
│   │   │   ├── translation/
│   │   │   │   ├── base.py       # interface abstrata
│   │   │   │   ├── openai.py     # provider OpenAI
│   │   │   │   └── factory.py    # factory para selecionar provider
│   │   │   └── segmenter.py # segmentar texto em chunks configuráveis
│   │   └── uploads/          # arquivos PDF armazenados
├── web/
│   ├── Dockerfile
│   ├── package.json
│   ├── src/
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   ├── api/              # chamadas HTTP ao backend
│   │   ├── components/
│   │   │   ├── Layout/       # shell minimalista
│   │   │   ├── DocumentList/ # lista de documentos importados
│   │   │   ├── Upload/       # upload PDF ou colar texto
│   │   │   ├── Training/     # tela de shadowing
│   │   │   ├── Settings/     # configurações
│   │   │   └── WordPopover/  # clique na palavra → ouvir pronúncia
│   │   ├── hooks/
│   │   ├── pages/
│   │   │   ├── HomePage.tsx
│   │   │   ├── TrainingPage.tsx
│   │   │   └── SettingsPage.tsx
│   │   ├── types/
│   │   └── styles/           # CSS minimal, preferencialmente Tailwind CSS
```

**Modelos de dados (PostgreSQL):**

1. `documents` — id (UUID), title, original_filename, content_type (pdf|text), raw_text, created_at, updated_at
2. `document_segments` — id, document_id (FK), position (int), original_text (inglês), created_at
3. `segment_translations` — id, segment_id (FK), language_code (pt-BR, es, fr...), translated_text, created_at
4. `training_sessions` — id, document_id (FK), last_segment_position (int), started_at, updated_at
5. `user_settings` — id, openai_api_key (encrypted), tts_voice (alloy|echo|fable|onyx|nova|shimmer), tts_speed (0.25–4.0), display_mode (words|paragraphs), display_count (int), target_language (pt-BR default), translation_provider (openai default), created_at, updated_at

**Endpoints da API:**

- `POST /api/documents/upload` — upload PDF ou texto puro, extrai texto, segmenta e salva
- `GET /api/documents` — lista todos os documentos
- `GET /api/documents/{id}` — detalhes do documento com segmentos
- `DELETE /api/documents/{id}` — remove documento e dados associados
- `GET /api/documents/{id}/segments?offset=0&limit=10` — segmentos paginados
- `POST /api/translate` — body: `{segment_id, language_code}` → traduz sob demanda (lazy, não traduz tudo de uma vez)
- `POST /api/tts` — body: `{text, voice?, speed?}` → retorna áudio MP3 via OpenAI TTS
- `POST /api/tts/word` — body: `{word}` → retorna áudio MP3 de uma única palavra
- `GET /api/training/{document_id}` — retorna sessão de treino atual (posição do progresso)
- `PUT /api/training/{document_id}` — atualiza progresso (last_segment_position)
- `GET /api/settings` — retorna configurações do usuário
- `PUT /api/settings` — atualiza configurações (inclusive API key)

**Funcionalidades da interface (React):**

1. **Home Page (lista de documentos):**
   - Lista de documentos importados com título, data, e botão "Treinar"
   - Botão de upload (PDF ou colar texto)
   - Indicador de progresso por documento (ex: "Segmento 15/120")

2. **Tela de Upload:**
   - Drag & drop ou seleção de arquivo PDF
   - Campo de texto para colar texto puro
   - Campo para título do documento

3. **Tela de Treinamento (Shadowing):**
   - Exibe N segmentos na tela (configurável: por palavras ou parágrafos)
   - Cada segmento mostra: **linha em inglês** (destaque) e **tradução abaixo** (cor mais suave)
   - Botão Play/Pause para iniciar TTS do trecho visível, lendo segmento por segmento
   - Highlighting do segmento sendo lido no momento
   - Navegação: anterior / próximo bloco de segmentos
   - Progresso salvo automaticamente ao avançar
   - **Clique em qualquer palavra** → abre popover com a palavra, reproduz pronúncia via TTS (áudio da palavra isolada)
   - Seletor de idioma de tradução no topo (pt-BR, es, fr, de, it, ja, ko, zh)
   - A tradução é carregada sob demanda: quando o segmento aparece na tela e ainda não tem tradução no idioma selecionado, faz a requisição

4. **Tela de Configurações:**
   - Campo para OpenAI API Key (com máscara, salva encriptada no backend)
   - Seletor de voz TTS (alloy, echo, fable, onyx, nova, shimmer)
   - Slider de velocidade de leitura (0.25x a 4.0x, padrão 1.0)
   - Modo de exibição: por palavras ou por parágrafos
   - Quantidade de palavras/parágrafos por tela
   - Idioma de tradução padrão
   - Provider de tradução (OpenAI como único disponível inicialmente)

**Design da interface:**
- Minimalista, fundo claro (#FAFAFA), tipografia limpa (Inter ou system font)
- Texto em inglês: fonte maior (1.25rem), cor escura (#1a1a1a), font-weight 500
- Tradução: fonte menor (1rem), cor cinza (#6b7280), font-weight 400
- Espaçamento generoso entre segmentos
- Sem sidebar — navegação simples por header com tabs ou links
- Responsivo mas foco em desktop
- Usar Tailwind CSS

**Segurança:**
- API Key OpenAI armazenada encriptada no banco (usar Fernet do cryptography)
- Validação de upload: aceitar apenas PDF e texto, limite de tamanho (20MB)
- Sanitização de entrada em todos os endpoints
- CORS configurado para aceitar apenas o frontend

**Docker Compose:**
- Serviço `db`: PostgreSQL 16, volume persistente, health check
- Serviço `api`: build do Dockerfile em `api/`, depende de `db`, expõe porta 8000, variáveis de ambiente para DB connection e ENCRYPTION_KEY
- Serviço `web`: build do Dockerfile em `web/` (multi-stage: build com Node, serve com nginx), expõe porta 3000, proxy para API
- Rede interna compartilhada
- `.env.example` com todas as variáveis necessárias

**Requisitos não-funcionais:**
- Migrations com Alembic (inicial + seed de settings padrão)
- Hot reload no dev para API e frontend
- README.md com instruções de setup (docker compose up)
- Tratamento de erros consistente na API (HTTPException com códigos claros)
- Loading states e error states na interface

---

## PARTE 2 — ESPECIFICAÇÃO TÉCNICA

### 1. Visão Geral

Aplicação web para treinamento de inglês via técnica de **Shadowing** — o usuário ouve e repete simultaneamente, acompanhando texto em inglês com tradução. A plataforma permite importar documentos PDF ou texto, segmentá-los, exibir com tradução sob demanda, e reproduzir áudio via OpenAI TTS.

### 2. Arquitetura

```
┌─────────────┐     ┌─────────────┐     ┌──────────────┐
│   React UI  │────▶│  FastAPI     │────▶│  PostgreSQL  │
│   (nginx)   │     │  (uvicorn)  │     │              │
│   :3000     │     │   :8000     │     │   :5432      │
└─────────────┘     └──────┬──────┘     └──────────────┘
                           │
                    ┌──────▼──────┐
                    │  OpenAI API │
                    │  (TTS +     │
                    │  Translation)│
                    └─────────────┘
```

Todos os serviços orquestrados via Docker Compose.

### 3. Decisões Técnicas

| Decisão | Escolha | Justificativa |
|---------|---------|---------------|
| TTS Engine | OpenAI TTS API (tts-1) | Alta qualidade, múltiplas vozes, controle de velocidade |
| Tradução | Provider configurável (OpenAI GPT-4o-mini padrão) | Flexibilidade para trocar provider sem refatorar |
| Banco | PostgreSQL 16 | Robusto, suporte a JSON, UUID nativo, produção-ready |
| PDF Parser | PyMuPDF ou pdfplumber | Extração confiável de texto |
| ORM | SQLAlchemy 2.0 (async) | Padrão FastAPI, migrations com Alembic |
| CSS | Tailwind CSS | Minimalismo, utility-first, rápido para prototipar |
| Auth | Nenhuma (single-user) v1 | Simplificação inicial, OAuth planejado para v2 |
| Criptografia | Fernet (cryptography) | Para API key armazenada no banco |

### 4. Fases de Implementação

**Fase 1 — Infraestrutura (Docker + DB + API base)**
1. Criar `docker-compose.yml` com serviços `db`, `api`, `web`
2. Setup FastAPI com estrutura de pastas, config, database connection
3. Modelos SQLAlchemy + Alembic migrations
4. Dockerfiles para API e frontend

**Fase 2 — Documentos (Upload + Parsing + Segmentação)**
5. Endpoint upload PDF e texto puro
6. Serviço de extração de texto de PDF
7. Serviço de segmentação (por parágrafo, configurável)
8. Endpoints CRUD de documentos
9. Frontend: página home com lista e upload

**Fase 3 — Tradução**
10. Interface abstrata de provider de tradução
11. Provider OpenAI (GPT-4o-mini)
12. Endpoint de tradução sob demanda (por segmento + idioma)
13. Frontend: exibição da tradução abaixo do texto em inglês

**Fase 4 — TTS + Shadowing**
14. Serviço TTS (OpenAI)
15. Endpoint TTS para texto e palavra isolada
16. Frontend: tela de treino com play/pause, highlight, navegação
17. Clique na palavra → popover com pronúncia

**Fase 5 — Configurações + Progresso**
18. Modelo e endpoints de settings (API key, voz, velocidade, display)
19. Tela de configurações no frontend
20. Modelo e endpoints de sessão de treino (progresso)
21. Salvar/restaurar progresso na tela de treino

**Fase 6 — Polish**
22. Loading states, error handling, empty states
23. README com instruções de setup
24. Testes básicos dos endpoints
25. `.env.example`

### 5. Verificação

1. `docker compose up --build` sobe os 3 serviços sem erro
2. Upload de PDF extrai texto e cria segmentos no banco
3. Colar texto puro funciona da mesma forma
4. Tradução sob demanda retorna tradução para o idioma selecionado
5. TTS retorna áudio MP3 reproduzível
6. Clique em palavra reproduz pronúncia
7. Progresso é salvo e restaurado ao reabrir documento
8. Configurações persistem entre sessões
9. Trocar idioma de tradução carrega novas traduções sob demanda
10. Velocidade e voz TTS refletem as configurações do usuário

### 6. Escopo Futuro (v2 — não implementar agora)
- Autenticação com OAuth (Google/GitHub)
- Múltiplos usuários
- Histórico de sessões de treino com estatísticas
- Gravação do áudio do usuário para comparação
- Providers adicionais de tradução (Google Translate, DeepL)
- Modo escuro