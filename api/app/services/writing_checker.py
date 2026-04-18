"""Writing checker service — free writing feedback and grammar exercises via OpenAI."""

import json
import re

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


def _load_json_object(raw: str) -> dict:
  """Best-effort JSON parser for model outputs."""
  text = (raw or "").strip()
  if text.startswith("```"):
    text = text.removeprefix("```json").removeprefix("```").removesuffix("```").strip()
  try:
    data = json.loads(text)
    return data if isinstance(data, dict) else {}
  except Exception:
    return {}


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
    payload = _load_json_object(raw)

    return {
      "score": int(payload.get("score", 0) or 0),
      "overall": str(payload.get("overall", "Thanks for your text. Keep practicing.")).strip(),
      "errors": payload.get("errors", []) if isinstance(payload.get("errors"), list) else [],
      "strengths": payload.get("strengths", []) if isinstance(payload.get("strengths"), list) else [],
      "tips": payload.get("tips", []) if isinstance(payload.get("tips"), list) else [],
    }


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

Make the exercise practical and real-world.

Rules:
- Avoid subjective personal-memory prompts (no "tell me about your life", "describe your last vacation", etc).
- Use a specific guided scenario or mini-context.
- Keep the answer short: 1-2 sentences max.
- Keep the exercise fast and fun (micro-learning)."""


EXERCISE_BATCH_SYSTEM = """You are an English tutor generating a short set of exercises.

Return ONLY a JSON object with this exact structure:
{
  "items": [
    {
      "id": "<unique short id>",
      "exercise_type": "writing|autocomplete|multiple_choice",
      "instructions": "<short instruction>",
      "prompt": "<short prompt, 1-2 sentences>",
      "choices": ["<choice 1>", "<choice 2>", "<choice 3>", "<choice 4>"] ,
      "solution": "<correct answer or best option>"
    }
  ]
}

Rules:
- Generate exactly the requested number of items.
- Keep each exercise short enough to answer in under 1 minute.
- Make prompts specific and contextual (guided scenario, roleplay, mini-text context).
- Never use open personal-memory prompts like "describe an experience in your life" or "talk about your last vacation".
- For writing: no choices, solution can be empty string.
- For writing: ask for only 1 short sentence (max 12 words).
- For autocomplete: include a blank "____" in the prompt and provide the solution string.
- For multiple_choice: provide 3-4 choices and the solution must match one of them.
- Rotate the exercise types across the set.
"""


EXERCISE_ITEM_CHECK_SYSTEM = """You are an English tutor checking a student's answer to a short exercise.

Return ONLY a JSON object with this exact structure:
{
  "score": <integer 0-100>,
  "correct": <true|false>,
  "accepted_for_progress": <true|false>,
  "feedback": "<short motivational feedback using sandwich method>",
  "hint": "<short hint to improve>",
  "corrected_answer": "<a corrected or ideal answer, or empty string if correct>",
  "details": "<optional detailed explanation if requested>"
}

Rules:
- Persona: gamified, encouraging, friendly, focused on practical fluency.
- Keep feedback short, positive, and non-blocking.
- Accept short answers when they correctly answer the prompt.
- NEVER reject only because the answer is short or lacks detail.
- For autocomplete and multiple_choice: if correct, celebrate and move on; do not ask for more context/details.
- If the answer is correct but short, use this structure:
  1) Validation: congratulate and confirm it answered correctly.
  2) Optional expansion tip: suggest one way to add detail, without requiring rewrite.
- If there is a grammar error, be gentle: start with "Quase la!" and provide corrected answer + one-line explanation.
- Prefer mixed pt-BR + English examples when possible.
"""


GRAMMAR_EXERCISE_CHECK_SYSTEM = """You are an English grammar teacher checking a student's exercise answer.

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


SUBJECTIVE_PATTERNS = [
  r"\byour life\b",
  r"\blast vacation\b",
  r"\bexperience you (have )?had\b",
  r"\byour childhood\b",
  r"\bpersonal experience\b",
  r"\btell me about yourself\b",
  r"\bwhat did you do last\b",
]

SHORTNESS_REJECTION_PATTERNS = [
  r"too short",
  r"lacks detail",
  r"more detail",
  r"expand",
  r"add more",
]

GRAMMAR_ISSUE_PATTERNS = [
  r"grammar",
  r"tense",
  r"verb",
  r"spelling",
  r"agreement",
  r"preposition",
  r"article",
]

OBJECTIVE_EXERCISE_TYPES = {"autocomplete", "multiple_choice"}


def _contains_pattern(text: str, patterns: list[str]) -> bool:
  candidate = (text or "").lower()
  return any(re.search(p, candidate) for p in patterns)


def _is_subjective_prompt(prompt: str) -> bool:
  return _contains_pattern(prompt, SUBJECTIVE_PATTERNS)


def _default_specific_prompt(exercise_type: str, topic: str | None, idx: int) -> tuple[str, str, list[str], str]:
  t = topic or "daily English"
  scenarios = [
    "You are at a cafe and want to order quickly.",
    "You are asking for directions at a train station.",
    "You need to send a short message to a classmate.",
    "You are at a hotel check-in desk.",
  ]
  scenario = scenarios[idx % len(scenarios)]
  if exercise_type == "multiple_choice":
    prompt = f"{scenario} Which sentence is best to ask politely for help?"
    choices = [
      "Can you help me, please?",
      "Help me now.",
      "I want help.",
      "Give help.",
    ]
    return (
      "Choose the best option.",
      prompt,
      choices,
      "Can you help me, please?",
    )
  if exercise_type == "autocomplete":
    prompt = f"{scenario} Complete: 'Could you ____ me, please?'"
    return ("Fill in the blank with one word.", prompt, [], "help")
  prompt = f"{scenario} Write one short sentence (max 12 words) using {t}."
  return ("Write one short sentence.", prompt, [], "")


def _is_minor_grammar_case(user_answer: str, corrected_answer: str, score: int) -> bool:
  answer = (user_answer or "").strip()
  corrected = (corrected_answer or "").strip()
  if not answer or not corrected:
    return False
  if len(answer.split()) > 10:
    return False
  if score < 45:
    return False
  return True


def _build_short_success_feedback() -> tuple[str, str]:
  feedback = (
    "Excelente! Sua resposta esta correta e cumpre o objetivo. "
    "Great job, you communicated clearly."
  )
  hint = (
    "Se quiser praticar mais, voce pode adicionar onde/quando aconteceu. "
    "Example: 'I swam in the sea in Brazil last summer.'"
  )
  return feedback, hint


def _build_objective_success_feedback() -> tuple[str, str]:
  feedback = "Excelente! Resposta correta. Nice and fast, let's go to the next one!"
  hint = ""
  return feedback, hint


def _normalize_answer(text: str) -> str:
  value = (text or "").strip().lower()
  value = re.sub(r"[^a-z0-9\s]", "", value)
  value = re.sub(r"\s+", " ", value)
  return value


def _matches_expected_solution(user_answer: str, solution: str | None) -> bool:
  if not solution:
    return False
  return _normalize_answer(user_answer) == _normalize_answer(solution)


def _build_gentle_fix_feedback(corrected_answer: str) -> tuple[str, str]:
  feedback = (
    "Quase la! A ideia esta certa e voce se comunicou bem. "
    "Vamos ajustar so um detalhe para soar mais natural."
  )
  hint = (
    f"Forma sugerida: {corrected_answer}. Keep going, you are improving fast!"
    if corrected_answer
    else "Muito bom! Continue praticando com frases curtas e claras."
  )
  return feedback, hint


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
    payload = _load_json_object(raw)
    return {
        "topic": str(payload.get("topic", topic)).strip(),
        "explanation": str(payload.get("explanation", "")).strip(),
        "example": str(payload.get("example", "")).strip(),
        "instructions": str(payload.get("instructions", "")).strip(),
        "prompt": str(payload.get("prompt", "")).strip(),
        "hints": payload.get("hints", []) if isinstance(payload.get("hints"), list) else [],
    }


async def generate_exercise_batch(
    api_key_encrypted: str,
    topic: str | None,
    count: int,
    exercise_types: list[str],
) -> dict:
  api_key = decrypt_value(api_key_encrypted)
  client = AsyncOpenAI(api_key=api_key)

  topic_line = f"Topic focus: {topic}" if topic else "Topic focus: general everyday English"
  types_line = ", ".join(exercise_types)
  user_message = f"{topic_line}. Exercise types to use: {types_line}. Total items: {count}."

  response = await client.chat.completions.create(
    model="gpt-4o-mini",
    messages=[
      {"role": "system", "content": EXERCISE_BATCH_SYSTEM},
      {"role": "user", "content": user_message},
    ],
    response_format={"type": "json_object"},
    temperature=0.6,
  )

  raw = response.choices[0].message.content or "{}"
  payload = _load_json_object(raw)
  items = payload.get("items", []) if isinstance(payload.get("items"), list) else []

  normalized: list[dict] = []
  allowed_types = [t for t in exercise_types if t in {"writing", "autocomplete", "multiple_choice"}]
  if not allowed_types:
    allowed_types = ["writing", "autocomplete", "multiple_choice"]

  for idx in range(min(len(items), count)):
    item = items[idx] if isinstance(items[idx], dict) else {}
    e_type = item.get("exercise_type")
    if e_type not in {"writing", "autocomplete", "multiple_choice"}:
      e_type = allowed_types[idx % len(allowed_types)]

    instructions = str(item.get("instructions") or "Answer the exercise.").strip()
    prompt = str(item.get("prompt") or "").strip()
    choices = item.get("choices") if isinstance(item.get("choices"), list) else []
    solution = (str(item.get("solution")).strip() if item.get("solution") is not None else "")

    if not prompt or _is_subjective_prompt(prompt):
      instructions, prompt, choices, solution = _default_specific_prompt(e_type, topic, idx)

    normalized.append(
      {
        "id": str(item.get("id") or f"ex-{idx + 1}"),
        "exercise_type": e_type,
        "instructions": instructions,
        "prompt": prompt,
        "choices": [str(c) for c in choices][:4],
        "solution": solution,
      }
    )

  # If model returns fewer than requested, fill with lightweight placeholders.
  while len(normalized) < count:
    idx = len(normalized)
    e_type = allowed_types[idx % len(allowed_types)]
    instructions, prompt, choices, solution = _default_specific_prompt(e_type, topic, idx)
    normalized.append(
      {
        "id": f"ex-{idx + 1}",
        "exercise_type": e_type,
        "instructions": instructions,
        "prompt": prompt,
        "choices": choices,
        "solution": solution,
      }
    )

  return {"items": normalized}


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
            {"role": "system", "content": GRAMMAR_EXERCISE_CHECK_SYSTEM},
            {"role": "user", "content": user_message},
        ],
        response_format={"type": "json_object"},
        temperature=0.2,
    )

    raw = response.choices[0].message.content or "{}"
    payload = _load_json_object(raw)
    return {
        "score": int(payload.get("score", 0) or 0),
        "correct": bool(payload.get("correct", False)),
        "feedback": str(payload.get("feedback", "")).strip(),
        "corrected_version": str(payload.get("corrected_version", "")).strip(),
        "grammar_errors": payload.get("grammar_errors", []) if isinstance(payload.get("grammar_errors"), list) else [],
        "well_done": payload.get("well_done", []) if isinstance(payload.get("well_done"), list) else [],
    }


async def check_exercise_item(
    api_key_encrypted: str,
    exercise_type: str,
    prompt: str,
    user_answer: str,
    solution: str | None,
    detail_level: str,
    feedback_language: str = "mixed",
) -> dict:
    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)

    solution_line = f"Expected solution: {solution}" if solution else "Expected solution: (none)"
    detail_line = "Provide detailed explanation in details field." if detail_level == "detailed" else "Keep details empty."
    lang_line = (
      "Use mixed Portuguese + English in feedback."
      if feedback_language == "mixed"
      else f"Use feedback language: {feedback_language}."
    )
    user_message = (
        f"Exercise type: {exercise_type}\n"
        f"Prompt: {prompt}\n"
        f"{solution_line}\n"
        f"Student answer: {user_answer}\n"
      f"{detail_line}\n"
      f"{lang_line}"
    )

    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": EXERCISE_ITEM_CHECK_SYSTEM},
            {"role": "user", "content": user_message},
        ],
        response_format={"type": "json_object"},
        temperature=0.2,
    )

    raw = response.choices[0].message.content or "{}"
    payload = _load_json_object(raw)
    corrected_answer = payload.get("corrected_answer", payload.get("corrected_version", ""))
    feedback = str(payload.get("feedback", "")).strip()
    hint = str(payload.get("hint", "")).strip()
    score = int(payload.get("score", 0) or 0)
    correct = bool(payload.get("correct", False))

    accepted_for_progress = bool(payload.get("accepted_for_progress", correct))
    shortness_rejection = _contains_pattern(f"{feedback} {hint}", SHORTNESS_REJECTION_PATTERNS)
    grammar_signal = _contains_pattern(f"{feedback} {hint}", GRAMMAR_ISSUE_PATTERNS)

    if exercise_type in OBJECTIVE_EXERCISE_TYPES and _matches_expected_solution(user_answer, solution):
      correct = True
      accepted_for_progress = True
      score = max(score, 92)
      feedback, hint = _build_objective_success_feedback()

    # Never block just because an answer is short.
    if shortness_rejection and not grammar_signal and len(user_answer.split()) >= 1:
      accepted_for_progress = True
      correct = True
      score = max(score, 78)
      if exercise_type in OBJECTIVE_EXERCISE_TYPES:
        feedback, hint = _build_objective_success_feedback()
      else:
        feedback, hint = _build_short_success_feedback()

    # If there is a likely minor grammar issue, keep progression non-blocking.
    if not correct and _is_minor_grammar_case(user_answer, str(corrected_answer or ""), score):
      accepted_for_progress = True
      feedback, hint = _build_gentle_fix_feedback(str(corrected_answer or "").strip())
      score = max(score, 68)

    # If fully correct but feedback came empty, provide motivational default.
    if correct and not feedback:
      if exercise_type in OBJECTIVE_EXERCISE_TYPES:
        feedback, hint = _build_objective_success_feedback()
      else:
        feedback, hint = _build_short_success_feedback()

    # Guardrail: objective exercises should not ask for extra details in hint.
    if exercise_type in OBJECTIVE_EXERCISE_TYPES and correct:
      if _contains_pattern(f"{feedback} {hint}", [r"detail", r"where", r"when", r"title", r"expand", r"add more"]):
        feedback, hint = _build_objective_success_feedback()

    return {
      "score": score,
      "correct": correct,
      "accepted_for_progress": accepted_for_progress,
      "feedback": feedback,
      "hint": hint,
        "corrected_answer": str(corrected_answer or "").strip(),
        "details": str(payload.get("details", "")).strip() if detail_level == "detailed" else "",
    }
