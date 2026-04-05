from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.settings import UserSettings
from app.schemas.schemas import TTSRequest, TTSWordRequest
from app.services.tts_dispatcher import dispatch_tts

router = APIRouter()


async def _get_settings(db: AsyncSession) -> UserSettings:
    result = await db.execute(select(UserSettings).limit(1))
    s = result.scalar_one_or_none()
    if not s or (not s.openai_api_key and not s.elevenlabs_api_key):
        raise HTTPException(400, "No TTS API key configured. Go to Settings and add an OpenAI or ElevenLabs API key.")
    return s


@router.post("")
async def text_to_speech(body: TTSRequest, db: AsyncSession = Depends(get_db)):
    s = await _get_settings(db)
    audio = await dispatch_tts(
        text=body.text,
        settings=s,
        speed=body.speed,
        voice=body.voice,
    )
    return Response(content=audio, media_type="audio/mpeg")


@router.post("/word")
async def word_to_speech(body: TTSWordRequest, db: AsyncSession = Depends(get_db)):
    s = await _get_settings(db)
    audio = await dispatch_tts(
        text=body.word,
        settings=s,
        speed=body.speed,
        voice=body.voice,
        expressive=False,
    )
    return Response(content=audio, media_type="audio/mpeg")
