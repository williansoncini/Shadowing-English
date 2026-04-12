import logging
import time

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.settings import UserSettings
from app.schemas.schemas import TTSRequest, TTSWordRequest
from app.services.elevenlabs_tts_service import ElevenLabsTTSError, list_elevenlabs_voices
from app.services.tts_dispatcher import dispatch_tts

logger = logging.getLogger(__name__)

router = APIRouter()

# Simple in-memory cache for ElevenLabs voices (key → (timestamp, data))
_voices_cache: dict[str, tuple[float, list[dict]]] = {}
_VOICES_CACHE_TTL = 300  # 5 minutes


async def _get_settings(db: AsyncSession) -> UserSettings:
    result = await db.execute(select(UserSettings).limit(1))
    s = result.scalar_one_or_none()
    if not s or (not s.openai_api_key and not s.elevenlabs_api_key):
        raise HTTPException(400, "No TTS API key configured. Go to Settings and add an OpenAI or ElevenLabs API key.")
    return s


async def _safe_dispatch(text: str, settings: UserSettings, **kwargs) -> bytes:
    """Call dispatch_tts with proper error handling."""
    try:
        return await dispatch_tts(text=text, settings=settings, **kwargs)
    except ElevenLabsTTSError as exc:
        status = 502 if exc.status_code and exc.status_code >= 500 else 400
        raise HTTPException(status, str(exc)) from exc
    except Exception as exc:
        logger.exception("TTS generation failed")
        raise HTTPException(502, f"TTS generation failed: {exc}") from exc


@router.post("")
async def text_to_speech(body: TTSRequest, db: AsyncSession = Depends(get_db)):
    s = await _get_settings(db)
    audio = await _safe_dispatch(
        text=body.text,
        settings=s,
        speed=body.speed,
        voice=body.voice,
    )
    return Response(content=audio, media_type="audio/mpeg")


@router.post("/word")
async def word_to_speech(body: TTSWordRequest, db: AsyncSession = Depends(get_db)):
    s = await _get_settings(db)
    audio = await _safe_dispatch(
        text=body.word,
        settings=s,
        speed=body.speed,
        voice=body.voice,
        expressive=False,
    )
    return Response(content=audio, media_type="audio/mpeg")


@router.get("/elevenlabs/voices")
async def get_elevenlabs_voices(db: AsyncSession = Depends(get_db)):
    """List voices available on the user's ElevenLabs account."""
    result = await db.execute(select(UserSettings).limit(1))
    s = result.scalar_one_or_none()
    if not s or not s.elevenlabs_api_key:
        raise HTTPException(400, "No ElevenLabs API key configured.")

    # Check cache
    cache_key = s.elevenlabs_api_key[:16]  # use prefix of encrypted key
    now = time.time()
    if cache_key in _voices_cache:
        ts, data = _voices_cache[cache_key]
        if now - ts < _VOICES_CACHE_TTL:
            return data

    try:
        voices = await list_elevenlabs_voices(s.elevenlabs_api_key)
    except ElevenLabsTTSError as exc:
        raise HTTPException(502, str(exc)) from exc

    _voices_cache[cache_key] = (now, voices)
    return voices
