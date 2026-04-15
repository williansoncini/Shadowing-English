"""Writing checker service — free writing feedback and grammar exercises via OpenAI."""

import json

from openai import AsyncOpenAI

from app.services.encryption import decrypt_value

# ---------------------------------------------------------------------------
# Free writing check
# ---------------------------------------------------------------------------

FREE_WRITING_SYSTEM = """You are an expert English writing tutor. Analyze the student's text and provide structured, encouraging feedback.

Return ONLY a JSON object with this exact structure:
{
  "score": <integer 0-100>,
  "overall": "<2-3 sentence overall assessment — encouraging but honest>",
  "errors": [
    {
      "original": "<the problematic phrase or sentence>",
      "corrected": "<the corrected version>",
      "explanation": "<brief, clear explanation of the error and why the correction is better>"
    }
  ],
  "strengths": ["<positive aspect 1>", "<positive aspect 2>"],
  "tips": ["<actionable writing tip 1>", "<actionable tip 2>"]
}

Rules:
- Max 8 errors to avoid overwhelming the student
- Be encouraging — highlight what they did well
- Explanations should be simple and educational
- Score reflects overall quality: 90+ excellent, 70-89 good, 50-69 fair, below 50 needs work
- If the text is very short (< 20 words), note it and score accordingly"""


async def check_free_writing(api_key_encrypted: str, text: str) -> dict:
    """
    Check a student's free writing and return structured feedback.

    Returns a dict with: score, overall, errors, strengths, tips.
    """
    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)

    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": FREE_WRITING_SYSTEM},
            {"role": "user", "content": f"Please check this text:\n\n{text}"},
        ],
        response_format={"type": "json_object"},
        temperature=0.3,
    )

    raw = response.choices[0].message.content or "{}"
    return json.loads(raw)


# ---------------------------------------------------------------------------
# Grammar exercise generation
# ---------------------------------------------------------------------------

GRAMMAR_EXERCISE_SYSTEM = """You are an English grammar teacher. Generate a clear, practical grammar exercise.

Return ONLY a JSON object with this exact structure:
{
  "topic": "<exact topic name>",
  "explanation": "<brief 2-3 sentence explanation of the grammar rule>",
  "example": "<one clear example sentence showing correct usage>",
  "instructions": "<clear instructions for what the student should write>",
  "prompt": "<the exercise prompt — a scenario, sentence to complete, or set of questions for the student to answer using this grammar point>",
  "hints": ["<optional hint 1>", "<optional hint 2>"]
}

Make the exercise practical and real-world. The prompt should require 3-6 sentences from the student."""


async def generate_grammar_exercise(api_key_encrypted: str, topic: str) -> dict:
    """
    Generate a grammar exercise for the given topic.

    Returns a dict with: topic, explanation, example, instructions, prompt, hints.
    """
    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)

    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": GRAMMAR_EXERCISE_SYSTEM},
            {"role": "user", "content": f"Create a grammar exercise for: {topic}"},
        ],
        response_format={"type": "json_object"},
        temperature=0.6,
    )

    raw = response.choices[0].message.content or "{}"
    return json.loads(raw)


# ---------------------------------------------------------------------------
# Exercise answer checking
# ---------------------------------------------------------------------------

EXERCISE_CHECK_SYSTEM = """You are an English grammar teacher checking a student's exercise answer.

Return ONLY a JSON object with this exact structure:
{
  "score": <integer 0-100>,
  "correct": <true if the response is mostly correct, false otherwise>,
  "feedback": "<2-3 sentences of feedback — acknowledge what was right, point out what was wrong>",
  "corrected_version": "<a corrected/improved version of the student's answer, or empty string if it was perfect>",
  "grammar_errors": [
    {
      "original": "<problematic phrase>",
      "corrected": "<fixed version>",
      "explanation": "<why it was wrong>"
    }
  ],
  "well_done": ["<something the student did well>"]
}

Rules:
- Be encouraging even when there are mistakes
- Focus on the target grammar point but also catch other clear errors
- Keep explanations simple and educational"""


async def check_grammar_exercise(
    api_key_encrypted: str,
    topic: str,
    exercise_prompt: str,
    user_answer: str,
) -> dict:
    """
    Check a student's answer to a grammar exercise.

    Returns a dict with: score, correct, feedback, corrected_version, grammar_errors, well_done.
    """
    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)

    user_message = (
        f"Grammar topic: {topic}\n\n"
        f"Exercise prompt: {exercise_prompt}\n\n"
        f"Student's answer:\n{user_answer}"
    )

    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": EXERCISE_CHECK_SYSTEM},
            {"role": "user", "content": user_message},
        ],
        response_format={"type": "json_object"},
        temperature=0.2,
    )

    raw = response.choices[0].message.content or "{}"
    return json.loads(raw)
