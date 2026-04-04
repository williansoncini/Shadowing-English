import hashlib
import os
from pathlib import Path

from openai import AsyncOpenAI

from app.services.encryption import decrypt_value

CACHE_DIR = Path("/app/uploads/tts_cache")


def _cache_key(text: str, voice: str, speed: float) -> str:
    raw = f"{text}|{voice}|{speed}"
    return hashlib.sha256(raw.encode()).hexdigest()


async def generate_tts(text: str, api_key_encrypted: str, voice: str = "alloy", speed: float = 1.0) -> bytes:
    # Check file cache first
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    key = _cache_key(text, voice, speed)
    cache_path = CACHE_DIR / f"{key}.mp3"

    if cache_path.exists():
        return cache_path.read_bytes()

    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)
    response = await client.audio.speech.create(
        model="tts-1",
        voice=voice,
        input=text,
        speed=speed,
        response_format="mp3",
    )
    audio_bytes = response.content

    # Save to cache
    cache_path.write_bytes(audio_bytes)

    return audio_bytes
