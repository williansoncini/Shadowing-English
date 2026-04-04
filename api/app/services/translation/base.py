from abc import ABC, abstractmethod


class TranslationProvider(ABC):
    @abstractmethod
    async def translate(self, text: str, target_language: str) -> str:
        ...

    async def translate_batch(self, texts: list[str], target_language: str) -> list[str]:
        """Translate multiple texts. Default falls back to individual calls."""
        return [await self.translate(t, target_language) for t in texts]
