import hashlib
import logging
from pathlib import Path

from elevenlabs import AsyncElevenLabs, VoiceSettings

from app.config import settings
from app.services.encryption import decrypt_value

logger = logging.getLogger(__name__)

CACHE_DIR = Path(settings.upload_dir) / "tts_cache"

# ElevenLabs speed range is 0.7–1.2 (values outside that range are clamped by the API)
_MIN_SPEED = 0.7
_MAX_SPEED = 1.2


class ElevenLabsTTSError(Exception):
    """Raised when ElevenLabs TTS request fails with a meaningful message."""

    def __init__(self, message: str, status_code: int | None = None):
        super().__init__(message)
        self.status_code = status_code


def _clamp_speed(speed: float) -> float:
    return max(_MIN_SPEED, min(_MAX_SPEED, speed))


def _cache_key(text: str, voice_id: str, speed: float) -> str:
    raw = f"elevenlabs|{text}|{voice_id}|{speed:.3f}"
    return hashlib.sha256(raw.encode()).hexdigest()


async def generate_tts_elevenlabs(
    text: str,
    api_key_encrypted: str,
    voice_id: str = "21m00Tcm4TlvDq8ikWAM",
    speed: float = 1.0,
    expressive: bool = False,
) -> bytes:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    clamped_speed = _clamp_speed(speed)
    key = _cache_key(text, voice_id, clamped_speed)
    cache_path = CACHE_DIR / f"{key}.mp3"

    if cache_path.exists():
        return cache_path.read_bytes()

    api_key = decrypt_value(api_key_encrypted)
    client = AsyncElevenLabs(api_key=api_key)

    try:
        # Use eleven_multilingual_v2 — broadest voice compatibility.
        # Omit `style` — it is unsupported by flash models and causes errors
        # with some voices even on multilingual_v2.
        chunks: list[bytes] = []
        async for chunk in client.text_to_speech.convert(
            voice_id=voice_id,
            text=text,
            model_id="eleven_multilingual_v2",
            output_format="mp3_44100_128",
            voice_settings=VoiceSettings(
                stability=0.5,
                similarity_boost=0.75,
                use_speaker_boost=True,
                speed=clamped_speed,
            ),
        ):
            if chunk:
                chunks.append(chunk)
    except Exception as exc:
        status = getattr(exc, "status_code", None)
        body = getattr(exc, "body", None)
        detail = ""
        if isinstance(body, dict):
            detail = body.get("detail", {})
            if isinstance(detail, dict):
                detail = detail.get("message", str(detail))
        if not detail:
            detail = str(exc)
        logger.error("ElevenLabs TTS failed (voice=%s): %s", voice_id, detail)
        raise ElevenLabsTTSError(
            f"ElevenLabs TTS error: {detail}",
            status_code=status,
        ) from exc

    audio_bytes = b"".join(chunks)
    if not audio_bytes:
        raise ElevenLabsTTSError("ElevenLabs returned empty audio")
    cache_path.write_bytes(audio_bytes)
    return audio_bytes


async def list_elevenlabs_voices(api_key_encrypted: str) -> list[dict]:
    """Return simplified list of voices available on the user's ElevenLabs account."""
    api_key = decrypt_value(api_key_encrypted)
    client = AsyncElevenLabs(api_key=api_key)
    try:
        response = await client.voices.get_all()
        voices = []
        for v in response.voices:
            labels = v.labels or {}
            voices.append({
                "id": v.voice_id,
                "name": v.name,
                "category": v.category or "",
                "gender": labels.get("gender", ""),
                "accent": labels.get("accent", ""),
                "description": labels.get("description", ""),
            })
        return voices
    except Exception as exc:
        detail = str(exc)
        body = getattr(exc, "body", None)
        if isinstance(body, dict):
            detail = body.get("detail", detail)
            if isinstance(detail, dict):
                detail = detail.get("message", str(detail))
        logger.error("ElevenLabs list voices failed: %s", detail)
        raise ElevenLabsTTSError(f"Failed to list ElevenLabs voices: {detail}") from exc
