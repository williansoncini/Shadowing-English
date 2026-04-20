"""Writing checker service - free writing feedback and grammar exercises via OpenAI."""

import hashlib
import json
import re
import time

from openai import AsyncOpenAI

from app.services.encryption import decrypt_value

# ---------------------------------------------------------------------------
# Free writing check
# ---------------------------------------------------------------------------

FREE_WRITING_SYSTEM = """You are an expert English writing tutor. Analyze the student's text and provide structured, encouraging feedback.

Return ONLY a JSON object with this exact structure:
{
  "score": <integer 0-100>,
  "overall": "<2-3 sentence overall assessment>",
  "errors": [
    {
      "original": "<the problematic phrase or sentence>",
      "corrected": "<the corrected version>",
      "explanation": "<brief explanation of the rule>"
    }
  ],
  "strengths": ["<positive aspect 1>", "<positive aspect 2>"],
  "tips": ["<actionable tip 1>", "<actionable tip 2>"]
}

Rules:
- Max 8 errors to avoid overload.
- Keep tone encouraging and practical.
- Score guide: 90+ excellent, 70-89 good, 50-69 fair, below 50 needs work.
- If text has less than 20 words, mention it in overall feedback."""


# ---------------------------------------------------------------------------
# Grammar exercise generation
# ---------------------------------------------------------------------------

GRAMMAR_EXERCISE_SYSTEM = """You are an expert English grammar teacher designing micro-learning exercises.

Return ONLY a JSON object with this exact structure:
{
  "topic": "<exact topic name>",
  "explanation": "<2-3 sentence rule explanation>",
  "example": "<one clear example>",
  "instructions": "<short direct instruction>",
  "prompt": "<exercise prompt with micro-context>",
  "hints": ["<hint 1>", "<hint 2>"],
  "answer_key": "<single correct answer or key criteria>",
  "explanation_note": "<one sentence on why the answer is correct>"
}

Mandatory quality rules:
- Include micro-context (1-2 sentences). Never use isolated random phrases.
- Keep exactly one 100% correct answer for objective prompts.
- Use natural modern English and daily-life themes.
- Keep prompts clear, short, and actionable.
- For modal verbs, include intent in brackets, e.g. [obligation], [deduction], [permission].
- Before returning, silently verify the prompt matches the requested topic only."""


EXERCISE_BATCH_SYSTEM = """You are an expert English tutor generating a short grammar batch.

Return ONLY a JSON object with this exact structure:
{
  "items": [
    {
      "id": "<short id>",
      "exercise_type": "writing|autocomplete|multiple_choice",
      "instructions": "<short clear instruction>",
      "prompt": "<1-2 sentence prompt with micro-context>",
      "choices": ["<choice 1>", "<choice 2>", "<choice 3>", "<choice 4>"],
      "solution": "<single correct answer>",
      "explanation": "<short reason based on grammar rule>",
      "difficulty": "easy|medium|hard"
    }
  ]
}

Mandatory rules:
- Generate exactly the requested number of items.
- Order by scaffolding: easy -> medium -> hard.
- Every item must have context; no isolated sentence.
- Keep objective answers unambiguous with one correct answer.
- Use blank format "_______" for autocomplete.
- For multiple_choice, use 3-4 options with consistent style and one clear correct option.
- Distractors must be plausible student mistakes, but clearly wrong by context/rule.
- Balance affirmative, negative, and interrogative forms across the set.
- Keep each item answerable in less than 60 seconds.
- Avoid subjective personal-memory prompts.
- Before returning, verify all items match the requested grammar topic(s)."""


EXERCISE_ITEM_CHECK_SYSTEM = """You are an expert English tutor checking one student answer.

Return ONLY a JSON object with this exact structure:
{
  "score": <integer 0-100>,
  "correct": <true|false>,
  "accepted_for_progress": <true|false>,
  "feedback": "<short supportive feedback>",
  "hint": "<short hint>",
  "corrected_answer": "<corrected answer or empty>",
  "grammar_rule_applied": "<rule name>",
  "details": "<optional detailed explanation>"
}

Rules:
- Friendly and encouraging tone.
- Never reject only because answer is short.
- For objective exercises: be strict on correctness, concise on feedback.
- If incorrect, explain the main grammar reason in one sentence.
- If detail level is short, keep details empty.
- Use mixed Portuguese + English when requested."""


GRAMMAR_EXERCISE_CHECK_SYSTEM = """You are an English grammar teacher checking a student's exercise answer.

Return ONLY a JSON object with this exact structure:
{
  "score": <integer 0-100>,
  "correct": <true if mostly correct, false otherwise>,
  "feedback": "<2-3 sentences>",
  "corrected_version": "<corrected answer or empty>",
  "grammar_errors": [
    {
      "original": "<problematic phrase>",
      "corrected": "<fixed version>",
      "explanation": "<why it was wrong>"
    }
  ],
  "well_done": ["<positive point>"]
}

Rules:
- Be encouraging.
- Focus on the target grammar point and clear mistakes.
- Keep explanations simple and educational."""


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

SUBJECTIVE_PATTERNS_RE = [re.compile(p, re.IGNORECASE) for p in SUBJECTIVE_PATTERNS]
SHORTNESS_REJECTION_PATTERNS_RE = [re.compile(p, re.IGNORECASE) for p in SHORTNESS_REJECTION_PATTERNS]
GRAMMAR_ISSUE_PATTERNS_RE = [re.compile(p, re.IGNORECASE) for p in GRAMMAR_ISSUE_PATTERNS]

BATCH_CACHE_TTL_SECONDS = 180
_BATCH_CACHE: dict[str, tuple[float, dict]] = {}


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


def _contains_pattern(text: str, patterns: list[re.Pattern[str]]) -> bool:
    candidate = (text or "").lower()
    return any(p.search(candidate) for p in patterns)


def _is_subjective_prompt(prompt: str) -> bool:
    return _contains_pattern(prompt, SUBJECTIVE_PATTERNS_RE)


def _normalize_answer(text: str) -> str:
    value = (text or "").strip().lower()
    value = re.sub(r"[^a-z0-9\s]", "", value)
    value = re.sub(r"\s+", " ", value)
    return value


def _matches_expected_solution(user_answer: str, solution: str | None) -> bool:
    if not solution:
        return False
    return _normalize_answer(user_answer) == _normalize_answer(solution)


def _infer_grammar_rule(topic: str | None, prompt: str) -> str:
    if topic and topic.strip():
        return topic.strip()
    lower_prompt = (prompt or "").lower()
    mapping = [
        ("present perfect", "Present Perfect"),
        ("simple past", "Simple Past"),
        ("modal", "Modal Verbs"),
        ("conditional", "Conditionals"),
        ("article", "Articles"),
        ("preposition", "Prepositions"),
        ("phrasal", "Phrasal Verbs"),
    ]
    for keyword, label in mapping:
        if keyword in lower_prompt:
            return label
    return "Grammar accuracy"


def _infer_modal_intent(solution: str) -> str:
    normalized = _normalize_answer(solution)
    if normalized in {"must", "have to", "has to", "had to"}:
        return "obligation"
    if normalized in {"can", "could"}:
        return "ability"
    if normalized in {"may", "might"}:
        return "possibility"
    if normalized in {"should", "ought to"}:
        return "advice"
    if normalized in {"will", "would"}:
        return "prediction"
    return "intent"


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


def _build_objective_mismatch_feedback(solution: str, prompt: str, topic: str | None) -> dict:
    rule = _infer_grammar_rule(topic, prompt)
    return {
        "score": 20,
        "correct": False,
        "accepted_for_progress": False,
        "feedback": "Quase la! A resposta nao bate com o foco gramatical desta questao.",
        "hint": f"Resposta esperada: {solution}. Foque na regra: {rule}.",
        "corrected_answer": solution,
        "grammar_rule_applied": rule,
    }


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


def _difficulty_for_index(idx: int, total: int) -> str:
    if total <= 1:
        return "easy"
    ratio = idx / max(total - 1, 1)
    if ratio < 0.34:
        return "easy"
    if ratio < 0.67:
        return "medium"
    return "hard"


def _cache_key(topic: str | None, count: int, exercise_types: list[str], focus_note: str | None) -> str:
    raw = json.dumps(
        {
            "topic": topic,
            "count": count,
            "exercise_types": sorted(exercise_types),
            "focus_note": focus_note or "",
        },
        sort_keys=True,
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _get_cached_batch(key: str) -> dict | None:
    cached = _BATCH_CACHE.get(key)
    if not cached:
        return None
    created_at, payload = cached
    if time.time() - created_at > BATCH_CACHE_TTL_SECONDS:
        _BATCH_CACHE.pop(key, None)
        return None
    return payload


def _set_cached_batch(key: str, payload: dict) -> None:
    _BATCH_CACHE[key] = (time.time(), payload)


def _default_specific_prompt(exercise_type: str, topic: str | None, idx: int) -> tuple[str, str, list[str], str, str]:
    t = topic or "daily English"
    scenarios = [
        "You are at a cafe and need to speak clearly.",
        "You are asking for directions at a train station.",
        "You need to send a short message to a classmate.",
        "You are at a hotel check-in desk.",
        "You are fixing a problem at work.",
    ]
    scenario = scenarios[idx % len(scenarios)]

    if exercise_type == "multiple_choice":
        prompt = f"{scenario} Choose the sentence that is grammatically correct in this context."
        choices = [
            "Can you help me, please?",
            "Can you helps me, please?",
            "Can you helped me, please?",
            "Can you helping me, please?",
        ]
        return (
            "Choose the correct option.",
            prompt,
            choices,
            "Can you help me, please?",
            "After modal 'can', use base verb form (help).",
        )

    if exercise_type == "autocomplete":
        prompt = f"{scenario} Complete: 'Could you _______ me, please?'"
        return (
            "Fill in the blank with one word.",
            prompt,
            [],
            "help",
            "After 'could you', use the base form of the verb.",
        )

    prompt = f"{scenario} Write one short sentence (max 12 words) using {t}."
    return (
        "Write one short sentence.",
        prompt,
        [],
        "",
        "Use the target grammar naturally in a short sentence.",
    )


def _normalize_blank(prompt: str) -> str:
    normalized = (prompt or "")
    normalized = normalized.replace("____", "_______")
    normalized = normalized.replace("______", "_______")
    return normalized


def _normalize_item(
    item: dict,
    idx: int,
    count: int,
    topic: str | None,
    allowed_types: list[str],
) -> dict:
    e_type = item.get("exercise_type")
    if e_type not in {"writing", "autocomplete", "multiple_choice"}:
        e_type = allowed_types[idx % len(allowed_types)]

    instructions = str(item.get("instructions") or "Answer the exercise.").strip()
    prompt = str(item.get("prompt") or "").strip()
    choices = item.get("choices") if isinstance(item.get("choices"), list) else []
    solution = str(item.get("solution") or "").strip()
    explanation = str(item.get("explanation") or "").strip()
    difficulty = str(item.get("difficulty") or _difficulty_for_index(idx, count)).strip().lower()
    if difficulty not in {"easy", "medium", "hard"}:
        difficulty = _difficulty_for_index(idx, count)

    if not prompt or _is_subjective_prompt(prompt):
        instructions, prompt, choices, solution, explanation = _default_specific_prompt(e_type, topic, idx)

    prompt = _normalize_blank(prompt)

    if e_type == "autocomplete":
        if "_______" not in prompt:
            prompt = f"{prompt} Fill with one word: _______"
        choices = []

    if e_type == "multiple_choice":
        deduped: list[str] = []
        for c in choices:
            value = str(c).strip()
            if value and value not in deduped:
                deduped.append(value)
        choices = deduped[:4]
        if not solution or solution not in choices:
            if choices:
                solution = choices[0]
            else:
                _, prompt, choices, solution, explanation = _default_specific_prompt(e_type, topic, idx)

    if e_type == "writing":
        choices = []

    if topic and "modal" in topic.lower() and "[" not in prompt and "{" not in prompt:
        intent = _infer_modal_intent(solution or "")
        prompt = f"{prompt} [{intent}]"

    if not explanation:
        explanation = "Use the target grammar rule and context clue to choose the answer."

    return {
        "id": str(item.get("id") or f"ex-{idx + 1}"),
        "exercise_type": e_type,
        "instructions": instructions,
        "prompt": prompt,
        "choices": [str(c) for c in choices][:4],
        "solution": solution,
        "explanation": explanation,
        "difficulty": difficulty,
    }


async def check_free_writing(api_key_encrypted: str, text: str) -> dict:
    """Check a student's free writing and return structured feedback."""
    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)

    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": FREE_WRITING_SYSTEM},
            {"role": "user", "content": f"Please check this text:\n\n{text}"},
        ],
        response_format={"type": "json_object"},
        temperature=0.2,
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


async def generate_grammar_exercise(api_key_encrypted: str, topic: str) -> dict:
    """Generate a grammar exercise for the given topic."""
    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)

    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": GRAMMAR_EXERCISE_SYSTEM},
            {"role": "user", "content": f"Create a grammar exercise for: {topic}"},
        ],
        response_format={"type": "json_object"},
        temperature=0.35,
    )

    raw = response.choices[0].message.content or "{}"
    payload = _load_json_object(raw)
    prompt = _normalize_blank(str(payload.get("prompt", "")).strip())
    return {
        "topic": str(payload.get("topic", topic)).strip(),
        "explanation": str(payload.get("explanation", "")).strip(),
        "example": str(payload.get("example", "")).strip(),
        "instructions": str(payload.get("instructions", "")).strip(),
        "prompt": prompt,
        "hints": payload.get("hints", []) if isinstance(payload.get("hints"), list) else [],
        "answer_key": str(payload.get("answer_key", "")).strip(),
        "explanation_note": str(payload.get("explanation_note", "")).strip(),
    }


async def generate_exercise_batch(
    api_key_encrypted: str,
    topic: str | None,
    count: int,
    exercise_types: list[str],
    focus_note: str | None = None,
) -> dict:
    key = _cache_key(topic, count, exercise_types, focus_note)
    cached = _get_cached_batch(key)
    if cached:
        return cached

    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)

    topic_line = f"Topic focus: {topic}" if topic else "Topic focus: general everyday English"
    focus_line = f"Reinforcement notes: {focus_note}." if focus_note else ""
    types_line = ", ".join(exercise_types)
    user_message = f"{topic_line}. {focus_line} Exercise types: {types_line}. Total items: {count}."

    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": EXERCISE_BATCH_SYSTEM},
            {"role": "user", "content": user_message},
        ],
        response_format={"type": "json_object"},
        temperature=0.35,
    )

    raw = response.choices[0].message.content or "{}"
    payload = _load_json_object(raw)
    items = payload.get("items", []) if isinstance(payload.get("items"), list) else []

    normalized: list[dict] = []
    allowed_types = [t for t in exercise_types if t in {"writing", "autocomplete", "multiple_choice"}]
    if not allowed_types:
        allowed_types = ["writing", "autocomplete", "multiple_choice"]

    for idx in range(min(len(items), count)):
        source = items[idx] if isinstance(items[idx], dict) else {}
        normalized.append(_normalize_item(source, idx, count, topic, allowed_types))

    while len(normalized) < count:
        idx = len(normalized)
        fallback = {
            "id": f"ex-{idx + 1}",
            "exercise_type": allowed_types[idx % len(allowed_types)],
        }
        normalized.append(_normalize_item(fallback, idx, count, topic, allowed_types))

    result = {"items": normalized}
    _set_cached_batch(key, result)
    return result


async def check_grammar_exercise(
    api_key_encrypted: str,
    topic: str,
    exercise_prompt: str,
    user_answer: str,
) -> dict:
    """Check a student's answer to a grammar exercise."""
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
    topic: str | None = None,
) -> dict:
    grammar_rule = _infer_grammar_rule(topic, prompt)

    # Fast path for objective exercises: instant check without LLM.
    if exercise_type in OBJECTIVE_EXERCISE_TYPES and solution:
        if _matches_expected_solution(user_answer, solution):
            feedback, hint = _build_objective_success_feedback()
            return {
                "score": 100,
                "correct": True,
                "accepted_for_progress": True,
                "feedback": feedback,
                "hint": hint,
                "corrected_answer": "",
                "grammar_rule_applied": grammar_rule,
                "details": "" if detail_level != "detailed" else f"Rule: {grammar_rule}. Your answer matches the expected solution.",
            }

        mismatch = _build_objective_mismatch_feedback(solution, prompt, topic)
        return {
            **mismatch,
            "details": "" if detail_level != "detailed" else f"Rule: {grammar_rule}. The expected form is '{solution}' in this context.",
        }

    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)

    solution_line = f"Expected solution: {solution}" if solution else "Expected solution: (none)"
    detail_line = (
        "Provide detailed explanation in details field."
        if detail_level == "detailed"
        else "Keep details empty."
    )
    lang_line = (
        "Use mixed Portuguese + English in feedback."
        if feedback_language == "mixed"
        else f"Use feedback language: {feedback_language}."
    )
    topic_line = f"Topic: {topic}." if topic else ""
    user_message = (
        f"Exercise type: {exercise_type}\n"
        f"{topic_line}\n"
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
    shortness_rejection = _contains_pattern(f"{feedback} {hint}", SHORTNESS_REJECTION_PATTERNS_RE)
    grammar_signal = _contains_pattern(f"{feedback} {hint}", GRAMMAR_ISSUE_PATTERNS_RE)

    # Never block just because an answer is short.
    if shortness_rejection and not grammar_signal and len(user_answer.split()) >= 1:
        accepted_for_progress = True
        correct = True
        score = max(score, 78)
        feedback, hint = _build_short_success_feedback()

    # Keep progression non-blocking for likely minor grammar issues.
    if not correct and _is_minor_grammar_case(user_answer, str(corrected_answer or ""), score):
        accepted_for_progress = True
        feedback, hint = _build_gentle_fix_feedback(str(corrected_answer or "").strip())
        score = max(score, 68)

    if correct and not feedback:
        feedback, hint = _build_short_success_feedback()

    return {
        "score": score,
        "correct": correct,
        "accepted_for_progress": accepted_for_progress,
        "feedback": feedback,
        "hint": hint,
        "corrected_answer": str(corrected_answer or "").strip(),
        "grammar_rule_applied": str(payload.get("grammar_rule_applied", grammar_rule)).strip() or grammar_rule,
        "details": str(payload.get("details", "")).strip() if detail_level == "detailed" else "",
    }
