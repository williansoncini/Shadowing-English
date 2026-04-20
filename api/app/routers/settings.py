from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.settings import UserSettings
from app.schemas.schemas import UserSettingsOut, UserSettingsUpdate
from app.services.encryption import encrypt_value

router = APIRouter()


@router.get("", response_model=UserSettingsOut)
async def get_settings(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(UserSettings).limit(1))
    s = result.scalar_one_or_none()
    if not s:
        s = UserSettings()
        db.add(s)
        await db.commit()
        await db.refresh(s)

    return UserSettingsOut(
        id=s.id,
        openai_api_key_set=bool(s.openai_api_key),
        elevenlabs_api_key_set=bool(s.elevenlabs_api_key),
        elevenlabs_voice_id=s.elevenlabs_voice_id,
        tts_voice=s.tts_voice,
        tts_speed=s.tts_speed,
        segment_pause=s.segment_pause,
        tts_expressive=s.tts_expressive,
        display_mode=s.display_mode,
        display_count=s.display_count,
        writing_submit_mode=s.writing_submit_mode,
        target_language=s.target_language,
        translation_provider=s.translation_provider,
    )


@router.put("", response_model=UserSettingsOut)
async def update_settings(body: UserSettingsUpdate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(UserSettings).limit(1))
    s = result.scalar_one_or_none()
    if not s:
        s = UserSettings()
        db.add(s)
        await db.flush()

    if body.openai_api_key is not None:
        s.openai_api_key = encrypt_value(body.openai_api_key)
    if body.elevenlabs_api_key is not None:
        s.elevenlabs_api_key = encrypt_value(body.elevenlabs_api_key)
    if body.elevenlabs_voice_id is not None:
        s.elevenlabs_voice_id = body.elevenlabs_voice_id
    if body.tts_voice is not None:
        s.tts_voice = body.tts_voice
    if body.tts_speed is not None:
        s.tts_speed = body.tts_speed
    if body.segment_pause is not None:
        s.segment_pause = body.segment_pause
    if body.tts_expressive is not None:
        s.tts_expressive = body.tts_expressive
    if body.display_mode is not None:
        s.display_mode = body.display_mode
    if body.display_count is not None:
        s.display_count = body.display_count
    if body.writing_submit_mode is not None:
        s.writing_submit_mode = body.writing_submit_mode
    if body.target_language is not None:
        s.target_language = body.target_language
    if body.translation_provider is not None:
        s.translation_provider = body.translation_provider

    await db.commit()
    await db.refresh(s)

    return UserSettingsOut(
        id=s.id,
        openai_api_key_set=bool(s.openai_api_key),
        elevenlabs_api_key_set=bool(s.elevenlabs_api_key),
        elevenlabs_voice_id=s.elevenlabs_voice_id,
        tts_voice=s.tts_voice,
        tts_speed=s.tts_speed,
        segment_pause=s.segment_pause,
        tts_expressive=s.tts_expressive,
        display_mode=s.display_mode,
        display_count=s.display_count,
        writing_submit_mode=s.writing_submit_mode,
        target_language=s.target_language,
        translation_provider=s.translation_provider,
    )
