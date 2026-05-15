from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi import Request
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.config import settings
from app.routers import documents, training, tts, translation, settings as settings_router
from app.routers import conversation, writing

app = FastAPI(title="Shadowing English API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.trusted_hosts)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    return response

app.include_router(documents.router, prefix="/api/documents", tags=["documents"])
app.include_router(training.router, prefix="/api/training", tags=["training"])
app.include_router(tts.router, prefix="/api/tts", tags=["tts"])
app.include_router(translation.router, prefix="/api", tags=["translation"])
app.include_router(settings_router.router, prefix="/api/settings", tags=["settings"])
app.include_router(conversation.router, prefix="/api/conversation", tags=["conversation"])
app.include_router(writing.router, prefix="/api/writing", tags=["writing"])


@app.get("/api/health")
async def health():
    return {"status": "ok"}
