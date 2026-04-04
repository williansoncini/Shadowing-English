from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.settings import UserSettings
from app.schemas.schemas import TTSRequest, TTSWordRequest
from app.services.tts_service import generate_tts

router = APIRouter()


async def _get_settings(db: AsyncSession) -> UserSettings:
    result = await db.execute(select(UserSettings).limit(1))
    s = result.scalar_one_or_none()
    if not s or not s.openai_api_key:
        raise HTTPException(400, "OpenAI API key not configured. Go to Settings.")
    return s


@router.post("")
async def text_to_speech(body: TTSRequest, db: AsyncSession = Depends(get_db)):
    s = await _get_settings(db)
    voice = body.voice or s.tts_voice
    speed_mode = body.speed_mode or s.tts_speed_mode
    audio = await generate_tts(body.text, s.openai_api_key, voice=voice, speed_mode=speed_mode, expressive=s.tts_expressive)
    return Response(content=audio, media_type="audio/mpeg")


@router.post("/word")
async def word_to_speech(body: TTSWordRequest, db: AsyncSession = Depends(get_db)):
    s = await _get_settings(db)
    voice = body.voice or s.tts_voice
    speed_mode = body.speed_mode or s.tts_speed_mode
    audio = await generate_tts(body.word, s.openai_api_key, voice=voice, speed_mode=speed_mode, expressive=False)
    return Response(content=audio, media_type="audio/mpeg")
