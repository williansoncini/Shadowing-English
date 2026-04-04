from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import documents, training, tts, translation, settings as settings_router

app = FastAPI(title="Shadowing English API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(documents.router, prefix="/api/documents", tags=["documents"])
app.include_router(training.router, prefix="/api/training", tags=["training"])
app.include_router(tts.router, prefix="/api/tts", tags=["tts"])
app.include_router(translation.router, prefix="/api", tags=["translation"])
app.include_router(settings_router.router, prefix="/api/settings", tags=["settings"])


@app.get("/api/health")
async def health():
    return {"status": "ok"}
