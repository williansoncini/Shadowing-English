import hashlib
from pathlib import Path

from elevenlabs import AsyncElevenLabs, VoiceSettings

from app.services.encryption import decrypt_value

CACHE_DIR = Path("/app/uploads/tts_cache")

# ElevenLabs speed range is 0.7–1.2 (values outside that range are clamped by the API)
_MIN_SPEED = 0.7
_MAX_SPEED = 1.2


def _clamp_speed(speed: float) -> float:
    return max(_MIN_SPEED, min(_MAX_SPEED, speed))


def _cache_key(text: str, voice_id: str, speed: float, expressive: bool) -> str:
    raw = f"elevenlabs|{text}|{voice_id}|{speed:.3f}|{expressive}"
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
    key = _cache_key(text, voice_id, clamped_speed, expressive)
    cache_path = CACHE_DIR / f"{key}.mp3"

    if cache_path.exists():
        return cache_path.read_bytes()

    api_key = decrypt_value(api_key_encrypted)
    client = AsyncElevenLabs(api_key=api_key)

    # style=0 for neutral/clear (good for language learning), higher for expressive
    style = 0.4 if expressive else 0.0

    # convert() is an async generator -- iterate directly, no await
    chunks: list[bytes] = []
    async for chunk in client.text_to_speech.convert(
        voice_id=voice_id,
        text=text,
        model_id="eleven_flash_v2_5",
        output_format="mp3_44100_128",
        voice_settings=VoiceSettings(
            stability=0.5,
            similarity_boost=0.75,
            style=style,
            use_speaker_boost=True,
            speed=clamped_speed,
        ),
    ):
        if chunk:
            chunks.append(chunk)

    audio_bytes = b"".join(chunks)
    cache_path.write_bytes(audio_bytes)
    return audio_bytes
