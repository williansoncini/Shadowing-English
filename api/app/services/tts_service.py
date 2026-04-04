import hashlib
import re
from pathlib import Path

from openai import AsyncOpenAI

from app.services.encryption import decrypt_value

CACHE_DIR = Path("/app/uploads/tts_cache")

_HAPPY_WORDS = {
    "happy", "joy", "joyful", "wonderful", "amazing", "great", "love", "fantastic",
    "excellent", "delight", "celebrate", "celebrated", "celebrating", "success",
    "win", "winning", "won", "beautiful", "excited", "excitement", "glad",
    "smile", "laughing", "laugh", "cheerful", "blessed", "grateful",
}
_SAD_WORDS = {
    "sad", "grief", "sorrow", "tears", "loss", "suffer", "suffering",
    "pain", "miserable", "mourn", "mourning", "tragedy", "tragic",
    "lonely", "despair", "hopeless", "afraid", "fear", "death", "died",
    "cry", "crying", "weep", "hurt", "broken", "lost", "miss", "missing",
}


def get_tone_instruction(text: str) -> str:
    """Derive an expressive tone instruction from the text using lightweight heuristics."""
    if "?" in text:
        return "Speak with genuine curiosity and a questioning tone, as if you are truly interested."
    if "!" in text:
        return "Speak with enthusiasm and energy, making the content feel exciting and lively."
    words = set(re.findall(r"\b\w+\b", text.lower()))
    if words & _HAPPY_WORDS:
        return "Speak warmly and joyfully, with a positive and uplifting tone."
    if words & _SAD_WORDS:
        return "Speak gently and with empathy, conveying a sense of care and understanding."
    return "Speak in a natural, engaging manner that brings the text to life."


def _cache_key(text: str, voice: str, speed: float, instruction: str = "") -> str:
    raw = f"{text}|{voice}|{speed}|{instruction}"
    return hashlib.sha256(raw.encode()).hexdigest()


async def generate_tts(
    text: str,
    api_key_encrypted: str,
    voice: str = "alloy",
    speed: float = 1.0,
    expressive: bool = False,
) -> bytes:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    instruction = get_tone_instruction(text) if expressive else ""
    key = _cache_key(text, voice, speed, instruction)
    cache_path = CACHE_DIR / f"{key}.mp3"

    if cache_path.exists():
        return cache_path.read_bytes()

    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)

    if expressive:
        response = await client.audio.speech.create(
            model="gpt-4o-mini-tts",
            voice=voice,
            input=text,
            speed=speed,
            instructions=instruction,
            response_format="mp3",
        )
    else:
        response = await client.audio.speech.create(
            model="tts-1",
            voice=voice,
            input=text,
            speed=speed,
            response_format="mp3",
        )

    audio_bytes = response.content
    cache_path.write_bytes(audio_bytes)
    return audio_bytes
