import json
import random

from openai import AsyncOpenAI

from app.services.encryption import decrypt_value

RANDOM_CATEGORIES = [
    "science and discoveries",
    "world history",
    "space exploration",
    "ocean life and marine biology",
    "psychology and human behavior",
    "technology and innovation",
    "ancient civilizations",
    "nature and wildlife",
    "philosophy and big ideas",
    "art and cultural movements",
    "music history",
    "medicine and the human body",
    "geography and world wonders",
    "climate and weather phenomena",
    "sports and legendary athletes",
    "architecture and engineering marvels",
    "food culture around the world",
    "mythology and folklore",
    "economics and how markets work",
    "languages and linguistics",
]

DIFFICULTY_INSTRUCTIONS = {
    "beginner": (
        "Use simple vocabulary and short sentences. "
        "Avoid complex grammar structures. "
        "Target A2-B1 English level (elementary to pre-intermediate). "
        "Use common everyday words and explain any slightly advanced term naturally within the text."
    ),
    "intermediate": (
        "Use natural, conversational English with a mix of common and moderately advanced vocabulary. "
        "Target B1-B2 English level (intermediate to upper-intermediate). "
        "Include some idiomatic expressions and phrasal verbs."
    ),
    "advanced": (
        "Use rich, sophisticated vocabulary and complex sentence structures. "
        "Target C1-C2 English level (advanced to proficiency). "
        "Include academic vocabulary, nuanced expressions, and varied syntax."
    ),
}


async def generate_content(
    api_key_encrypted: str,
    topic: str | None = None,
    word_count: int | None = None,
    difficulty: str = "intermediate",
) -> tuple[str, str]:
    """Generate English content using OpenAI.

    Returns:
        Tuple of (title, generated_text).
    """
    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)

    effective_word_count = word_count or random.choice([500, 1000, 1500, 2000])

    if topic:
        topic_instruction = f"Write about the following topic: {topic}"
    else:
        category = random.choice(RANDOM_CATEGORIES)
        topic_instruction = (
            f"Pick a specific, fascinating topic within the category of '{category}'. "
            "Choose something surprising or little-known that would be genuinely interesting to read about. "
            "Do NOT just write a generic overview of the category — pick a specific story, event, concept, or phenomenon."
        )

    difficulty_instruction = DIFFICULTY_INSTRUCTIONS.get(difficulty, DIFFICULTY_INSTRUCTIONS["intermediate"])

    system_prompt = (
        "You are a skilled English content writer creating engaging texts for language learners. "
        "Your texts should be informative, well-structured, and pleasant to read aloud.\n\n"
        "RULES:\n"
        "- Write ONLY in English\n"
        "- Use clear paragraph breaks (double newlines between paragraphs)\n"
        "- Each paragraph should be 3-6 sentences\n"
        "- The text should flow naturally and be suitable for reading aloud (shadowing practice)\n"
        "- Include an engaging introduction and a satisfying conclusion\n"
        "- Do NOT include any markdown formatting, headers, bullet points, or numbered lists\n"
        "- Write in plain prose paragraphs only\n"
        f"- {difficulty_instruction}\n\n"
        "RESPONSE FORMAT:\n"
        "Return a JSON object with exactly two keys:\n"
        '- "title": a short, descriptive title for the text (max 80 characters)\n'
        '- "text": the full generated text with paragraphs separated by double newlines\n'
        "Return ONLY the JSON object, no extra text."
    )

    user_prompt = (
        f"{topic_instruction}\n\n"
        f"Target length: approximately {effective_word_count} words.\n"
        "Remember: return only a JSON object with 'title' and 'text' keys."
    )

    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        temperature=0.8,
        max_tokens=min(effective_word_count * 3, 16000),
    )

    raw = response.choices[0].message.content.strip()

    # Strip markdown code block wrappers if present
    if raw.startswith("```"):
        raw = raw.split("\n", 1)[1] if "\n" in raw else raw[3:]
        if raw.endswith("```"):
            raw = raw[:-3].strip()

    try:
        data = json.loads(raw)
        title = data.get("title", "Generated Content")
        text = data.get("text", "")
    except (json.JSONDecodeError, KeyError):
        # Fallback: treat entire response as text
        title = topic or "Generated Content"
        text = raw

    if not text.strip():
        raise ValueError("AI returned empty content")

    return title, text
