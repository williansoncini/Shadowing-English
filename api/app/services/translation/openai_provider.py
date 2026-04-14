import json
import re

from openai import AsyncOpenAI

from app.services.encryption import decrypt_value
from app.services.translation.base import TranslationProvider

LANGUAGE_NAMES = {
    "pt-BR": "Brazilian Portuguese",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "it": "Italian",
    "ja": "Japanese",
    "ko": "Korean",
    "zh": "Chinese",
}

WORD_ALIGN_PROMPT = (
    "You are a translator. Translate the English text to {lang}.\n"
    "Return a JSON array where each element is [english_phrase, translated_phrase].\n"
    "IMPORTANT: Group multi-word expressions that form a single meaning into ONE pair.\n"
    "This includes phrasal verbs (look up, find out, stand up, wake up, look for, give up, turn on, etc.),\n"
    "idioms, and fixed expressions of 2–4 words that have one unified meaning.\n"
    "Single words that are not part of such a group get their own pair as usual.\n"
    "Keep the original word order. Proper nouns stay the same.\n"
    "If one phrase maps to multiple words in {lang}, join them with a space in the translation.\n"
    "Return ONLY the JSON array, no explanation.\n"
    'Example: "She was looking for her keys" → '
    '[["She","Ela"],["was looking for","estava procurando"],["her","suas"],["keys","chaves"]]\n'
    'Example: "Turn off the light and wake up" → '
    '[["Turn off","Apague"],["the","a"],["light","luz"],["and","e"],["wake up","acorde"]]'
)


def _extract_json_array(raw: str) -> str | None:
    """Try to extract a valid JSON array of word pairs from a string."""
    # Strip markdown code block markers
    cleaned = re.sub(r"^```(?:json)?\s*", "", raw.strip(), flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()

    # Try direct parse
    try:
        parsed = json.loads(cleaned)
        # Handle double-encoded strings
        if isinstance(parsed, str):
            parsed = json.loads(parsed)
        if isinstance(parsed, list) and len(parsed) > 0 and isinstance(parsed[0], list):
            return json.dumps(parsed, ensure_ascii=False)
    except (json.JSONDecodeError, TypeError):
        pass

    # Try extracting the outermost [[...]] via regex
    m = re.search(r"\[\s*\[.*?\]\s*\]", cleaned, re.DOTALL)
    if m:
        try:
            parsed = json.loads(m.group())
            if isinstance(parsed, list) and len(parsed) > 0 and isinstance(parsed[0], list):
                return json.dumps(parsed, ensure_ascii=False)
        except json.JSONDecodeError:
            pass
    return None


class OpenAITranslationProvider(TranslationProvider):
    def __init__(self, api_key_encrypted: str):
        self.api_key_encrypted = api_key_encrypted

    async def translate(self, text: str, target_language: str) -> str:
        api_key = decrypt_value(self.api_key_encrypted)
        client = AsyncOpenAI(api_key=api_key)
        lang_name = LANGUAGE_NAMES.get(target_language, target_language)

        response = await client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": WORD_ALIGN_PROMPT.format(lang=lang_name)},
                {"role": "user", "content": text},
            ],
            temperature=0.1,
            max_tokens=4096,
        )
        raw = response.choices[0].message.content.strip()
        return _extract_json_array(raw) or raw

    async def translate_batch(self, texts: list[str], target_language: str) -> list[str]:
        if len(texts) == 1:
            return [await self.translate(texts[0], target_language)]

        api_key = decrypt_value(self.api_key_encrypted)
        client = AsyncOpenAI(api_key=api_key)
        lang_name = LANGUAGE_NAMES.get(target_language, target_language)

        numbered = "\n".join(f"[{i+1}] {t}" for i, t in enumerate(texts))
        response = await client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {
                    "role": "system",
                    "content": (
                        f"You are a translator. For each numbered English text, translate to {lang_name}.\n"
                        f"Return each on its own line, prefixed with the number.\n"
                        f"Each line's value must be a JSON array of [english_phrase, translated_phrase] pairs.\n"
                        f"IMPORTANT: Group multi-word expressions that form a single meaning into ONE pair.\n"
                        f"This includes phrasal verbs (look up, find out, stand up, wake up, look for, give up, turn on, etc.),\n"
                        f"idioms, and fixed expressions of 2-4 words with one unified meaning.\n"
                        f"Single words that are not part of such a group get their own pair.\n"
                        f"Return ONLY the numbered lines, no explanation.\n"
                        f'Format:\n[1] [["She","Ela"],["was looking for","estava procurando"],["her","suas"],["keys","chaves"]]\n'
                        f'[2] [["Hello","Olá"]]'
                    ),
                },
                {"role": "user", "content": numbered},
            ],
            temperature=0.1,
            max_tokens=8192,
        )
        raw = response.choices[0].message.content.strip()
        # Strip markdown code block wrapper from entire response
        raw = re.sub(r"^```(?:json)?\s*", "", raw, flags=re.IGNORECASE)
        raw = re.sub(r"\s*```$", "", raw).strip()

        results: dict[int, str] = {}
        for line in raw.split("\n"):
            m = re.match(r"\[?(\d+)\]?[.:\s]\s*(.*)", line.strip())
            if m:
                idx = int(m.group(1))
                val = m.group(2).strip()
                extracted = _extract_json_array(val)
                if extracted:
                    results[idx] = extracted

        # For any segments that failed batch parsing, fall back to individual translate()
        output: list[str] = []
        for i in range(len(texts)):
            if (i + 1) in results:
                output.append(results[i + 1])
            else:
                try:
                    output.append(await self.translate(texts[i], target_language))
                except Exception:
                    output.append(texts[i])
        return output

    async def translate_word_with_context(
        self, phrase: str, context: str, target_language: str
    ) -> dict:
        """Return {contextual, alternatives: [str, str]} — Duolingo-style word lookup."""
        api_key = decrypt_value(self.api_key_encrypted)
        client = AsyncOpenAI(api_key=api_key)
        lang_name = LANGUAGE_NAMES.get(target_language, target_language)

        system_prompt = (
            f"You are a bilingual dictionary. The user will give you an English word or phrase and the sentence it appears in.\n"
            f"Provide translations to {lang_name}:\n"
            f"1. The best translation for this specific context.\n"
            f"2. Two alternative translations that are also commonly used for this word/phrase.\n"
            f"Return ONLY valid JSON in this exact shape, no explanation:\n"
            f'{{\"contextual\": \"...\", \"alternatives\": [\"...\", \"...\"]}}'
        )
        user_prompt = f'Word/phrase: "{phrase}"\nSentence: "{context}"'

        response = await client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.2,
            max_tokens=256,
        )
        raw = response.choices[0].message.content.strip()
        # Strip possible markdown wrapper
        raw = re.sub(r"^```(?:json)?\s*", "", raw, flags=re.IGNORECASE)
        raw = re.sub(r"\s*```$", "", raw).strip()

        try:
            parsed = json.loads(raw)
            contextual = str(parsed.get("contextual", phrase))
            alternatives = [str(a) for a in parsed.get("alternatives", [])[:2]]
            # Pad alternatives to always have 2 entries
            while len(alternatives) < 2:
                alternatives.append(contextual)
            return {"contextual": contextual, "alternatives": alternatives}
        except (json.JSONDecodeError, TypeError):
            return {"contextual": phrase, "alternatives": [phrase, phrase]}
