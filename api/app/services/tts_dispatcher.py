"""Dispatch TTS to ElevenLabs (primary) or OpenAI (fallback)."""
from app.models.settings import UserSettings
from app.services.elevenlabs_tts_service import generate_tts_elevenlabs
from app.services.tts_service import generate_tts as generate_tts_openai


async def dispatch_tts(
    text: str,
    settings: UserSettings,
    speed: float | None = None,
    voice: str | None = None,
    expressive: bool | None = None,
) -> bytes:
    """
    Use ElevenLabs when its API key is configured, otherwise fall back to OpenAI.
    Per-request overrides (voice, speed, expressive) take precedence over stored settings.
    """
    effective_speed = speed if speed is not None else settings.tts_speed
    effective_expressive = expressive if expressive is not None else settings.tts_expressive

    if settings.elevenlabs_api_key:
        # voice_id is ElevenLabs-specific — always use the stored elevenlabs_voice_id.
        # The `voice` param comes from OpenAI voice names (e.g. "alloy") and must not
        # be forwarded to ElevenLabs.
        return await generate_tts_elevenlabs(
            text=text,
            api_key_encrypted=settings.elevenlabs_api_key,
            voice_id=settings.elevenlabs_voice_id,
            speed=effective_speed,
            expressive=effective_expressive,
        )

    # Fallback: OpenAI TTS
    effective_openai_voice = voice or settings.tts_voice
    return await generate_tts_openai(
        text=text,
        api_key_encrypted=settings.openai_api_key,
        voice=effective_openai_voice,
        speed=effective_speed,
        expressive=effective_expressive,
    )
