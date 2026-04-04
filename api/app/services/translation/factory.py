from app.services.translation.base import TranslationProvider
from app.services.translation.openai_provider import OpenAITranslationProvider


def get_translation_provider(provider_name: str, api_key_encrypted: str) -> TranslationProvider:
    if provider_name == "openai":
        return OpenAITranslationProvider(api_key_encrypted=api_key_encrypted)
    raise ValueError(f"Unknown translation provider: {provider_name}")
