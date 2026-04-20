"""Writing practice router - free writing feedback and grammar exercises."""

import json
import re
from collections import Counter
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.document import WritingSession
from app.models.settings import UserSettings
from app.schemas.schemas import (
    ExerciseBatchOut,
    ExerciseCheckRequest,
    ExerciseFeedbackOut,
    ExerciseItemCheckRequest,
    ExerciseItemFeedbackOut,
    ExerciseBatchRequest,
    GrammarExerciseOut,
    GrammarExerciseRequest,
    ReinforcementBatchOut,
    ReinforcementRequest,
    ReinforcementSummaryOut,
    WriteCheckRequest,
    WritingAttemptOut,
    WritingFeedbackOut,
    WritingHistoryOut,
)
from app.services.writing_checker import (
    check_exercise_item,
    check_free_writing,
    check_grammar_exercise,
    generate_exercise_batch,
    generate_grammar_exercise,
)

router = APIRouter()

ERROR_TAG_RULES = {
    "tense": ["tense", "past", "present", "future", "perfect", "continuous"],
    "agreement": ["agreement", "subject-verb", "is/are", "was/were"],
    "articles": ["article", "a/an", "the"],
    "prepositions": ["preposition", "in", "on", "at", "by", "with"],
    "modals": ["modal", "must", "may", "might", "should", "could", "can"],
    "word_order": ["word order", "order", "position"],
    "spelling": ["spelling", "typo"],
}


def _slug_topic(topic: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "_", topic.strip().lower())
    return cleaned.strip("_") or "general"


def _session_key(session_type: str, grammar_topic: str | None) -> str:
    if session_type == "grammar":
        if grammar_topic and grammar_topic.strip():
            return f"writing:grammar:{_slug_topic(grammar_topic)}"
        return "writing:grammar:general"
    return "writing:free"


def _extract_error_types(result: dict, topic: str | None, exercise_type: str | None) -> str | None:
    tags: set[str] = set()
    if topic:
        tags.add(_slug_topic(topic))
    if exercise_type:
        tags.add(exercise_type)

    text_parts: list[str] = []
    for key in ("feedback", "hint", "details", "overall"):
        value = result.get(key)
        if isinstance(value, str):
            text_parts.append(value.lower())

    errors = result.get("errors")
    if isinstance(errors, list):
        for item in errors:
            if isinstance(item, dict):
                text_parts.append(str(item.get("explanation", "")).lower())

    grammar_errors = result.get("grammar_errors")
    if isinstance(grammar_errors, list):
        for item in grammar_errors:
            if isinstance(item, dict):
                text_parts.append(str(item.get("explanation", "")).lower())

    merged_text = " ".join(text_parts)
    for tag, keywords in ERROR_TAG_RULES.items():
        if any(keyword in merged_text for keyword in keywords):
            tags.add(tag)

    if not tags:
        return None
    return ",".join(sorted(tags))


async def _require_openai_key(db: AsyncSession) -> str:
    result = await db.execute(select(UserSettings).limit(1))
    s = result.scalar_one_or_none()
    if not s or not s.openai_api_key:
        raise HTTPException(400, "OpenAI API key not configured. Go to Settings to add your key.")
    return s.openai_api_key


async def _save_attempt(
    db: AsyncSession,
    *,
    session_type: str,
    exercise_type: str | None,
    grammar_topic: str | None,
    exercise_prompt: str | None,
    user_text: str,
    expected_answer: str | None,
    user_answer: str | None,
    result: dict,
) -> None:
    score_raw = result.get("score")
    score = int(score_raw) if isinstance(score_raw, int | float) else None
    correct = result.get("correct")
    accepted = result.get("accepted_for_progress")

    is_correct: bool | None = bool(correct) if isinstance(correct, bool) else None
    accepted_for_progress: bool | None = bool(accepted) if isinstance(accepted, bool) else None

    if accepted_for_progress is None and is_correct is not None:
        accepted_for_progress = is_correct

    corrected_answer = str(result.get("corrected_answer") or result.get("corrected_version") or "").strip() or None
    error_types = _extract_error_types(result, grammar_topic, exercise_type)

    session = WritingSession(
        session_key=_session_key(session_type, grammar_topic),
        session_type=session_type,
        exercise_type=exercise_type,
        grammar_topic=grammar_topic,
        exercise_prompt=exercise_prompt,
        user_text=user_text,
        expected_answer=expected_answer,
        user_answer=user_answer,
        ai_feedback=json.dumps(result, ensure_ascii=True),
        score=score,
        is_correct=is_correct,
        accepted_for_progress=accepted_for_progress,
        error_types=error_types,
        corrected_answer=corrected_answer,
        resolved_at=datetime.now(timezone.utc) if is_correct else None,
    )
    db.add(session)
    await db.commit()


@router.post("/check", response_model=WritingFeedbackOut)
async def check_writing(body: WriteCheckRequest, db: AsyncSession = Depends(get_db)):
    api_key = await _require_openai_key(db)
    result = await check_free_writing(api_key, body.text)
    await _save_attempt(
        db,
        session_type="free",
        exercise_type="free_writing",
        grammar_topic=None,
        exercise_prompt="Free writing",
        user_text=body.text,
        expected_answer=None,
        user_answer=body.text,
        result=result,
    )
    return WritingFeedbackOut(**result)


@router.post("/exercise", response_model=GrammarExerciseOut)
async def get_exercise(body: GrammarExerciseRequest, db: AsyncSession = Depends(get_db)):
    api_key = await _require_openai_key(db)
    result = await generate_grammar_exercise(api_key, body.topic)
    return GrammarExerciseOut(**result)


@router.post("/exercise/check", response_model=ExerciseFeedbackOut)
async def check_exercise(body: ExerciseCheckRequest, db: AsyncSession = Depends(get_db)):
    api_key = await _require_openai_key(db)
    result = await check_grammar_exercise(
        api_key,
        body.topic,
        body.exercise_prompt,
        body.user_answer,
    )
    await _save_attempt(
        db,
        session_type="grammar",
        exercise_type="writing",
        grammar_topic=body.topic,
        exercise_prompt=body.exercise_prompt,
        user_text=body.user_answer,
        expected_answer=None,
        user_answer=body.user_answer,
        result=result,
    )
    return ExerciseFeedbackOut(**result)


@router.post("/exercises/batch", response_model=ExerciseBatchOut)
async def get_exercise_batch(body: ExerciseBatchRequest, db: AsyncSession = Depends(get_db)):
    api_key = await _require_openai_key(db)
    result = await generate_exercise_batch(api_key, body.topic, body.count, body.exercise_types)
    items = result.get("items", [])
    return ExerciseBatchOut(topic=body.topic, items=items, total=len(items))


@router.post("/exercises/check", response_model=ExerciseItemFeedbackOut)
async def check_exercise_item_answer(
    body: ExerciseItemCheckRequest, db: AsyncSession = Depends(get_db)
):
    api_key = await _require_openai_key(db)
    result = await check_exercise_item(
        api_key,
        body.exercise_type,
        body.prompt,
        body.user_answer,
        body.solution,
        body.detail_level,
        body.feedback_language,
        body.topic,
    )
    await _save_attempt(
        db,
        session_type="grammar",
        exercise_type=body.exercise_type,
        grammar_topic=body.topic,
        exercise_prompt=body.prompt,
        user_text=body.user_answer,
        expected_answer=body.solution,
        user_answer=body.user_answer,
        result=result,
    )
    return ExerciseItemFeedbackOut(**result)


@router.get("/history", response_model=WritingHistoryOut)
async def get_writing_history(
    limit: int = Query(50, ge=1, le=200),
    only_errors: bool = Query(False),
    topic: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
):
    base_filters = []
    if only_errors:
        base_filters.append(WritingSession.is_correct.is_(False))
    if topic:
        base_filters.append(WritingSession.grammar_topic == topic)

    query = select(WritingSession).order_by(desc(WritingSession.created_at)).limit(limit)
    if base_filters:
        query = query.where(*base_filters)

    count_query = select(func.count()).select_from(WritingSession)
    if base_filters:
        count_query = count_query.where(*base_filters)

    total_result = await db.execute(count_query)
    total = int(total_result.scalar() or 0)

    rows = await db.execute(query)
    items = rows.scalars().all()

    return WritingHistoryOut(
        total=total,
        items=[
            WritingAttemptOut(
                id=row.id,
                session_key=row.session_key,
                session_type=row.session_type,
                exercise_type=row.exercise_type,
                grammar_topic=row.grammar_topic,
                score=row.score,
                is_correct=row.is_correct,
                accepted_for_progress=row.accepted_for_progress,
                error_types=row.error_types,
                user_answer=row.user_answer,
                expected_answer=row.expected_answer,
                corrected_answer=row.corrected_answer,
                created_at=row.created_at,
            )
            for row in items
        ],
    )


@router.post("/reinforce", response_model=ReinforcementBatchOut)
async def generate_reinforcement_batch(
    body: ReinforcementRequest,
    db: AsyncSession = Depends(get_db),
):
    api_key = await _require_openai_key(db)

    recent_errors_query = (
        select(WritingSession)
        .where(WritingSession.session_type == "grammar", WritingSession.is_correct.is_(False))
        .order_by(desc(WritingSession.created_at))
        .limit(30)
    )
    recent_errors_result = await db.execute(recent_errors_query)
    recent_errors = recent_errors_result.scalars().all()

    if not recent_errors:
        raise HTTPException(400, "No mistakes found yet. Solve some exercises first to unlock reinforcement mode.")

    topic_counter = Counter(
        (row.grammar_topic or "General Grammar")
        for row in recent_errors
    )
    top_topics = topic_counter.most_common(5)

    summary = [
        ReinforcementSummaryOut(topic=topic_name, mistakes=count)
        for topic_name, count in top_topics
    ]

    primary_topic = top_topics[0][0]
    focus_topics = "; ".join(f"{name}: {count}" for name, count in top_topics)

    sample_lines: list[str] = []
    for row in recent_errors[:5]:
        expected = row.expected_answer or "(open answer)"
        sample_lines.append(f"Prompt: {row.exercise_prompt} | User: {row.user_answer} | Expected: {expected}")

    focus_note = (
        f"Weak topics by mistake count -> {focus_topics}. "
        f"Use these mistakes as guidance to create clearer prompts and hints. "
        f"Recent examples: {' || '.join(sample_lines)}"
    )

    generation_topic = None if primary_topic == "General Grammar" else primary_topic
    result = await generate_exercise_batch(
        api_key,
        generation_topic,
        body.count,
        body.exercise_types,
        focus_note=focus_note,
    )
    items = result.get("items", [])

    return ReinforcementBatchOut(
        topic=primary_topic,
        items=items,
        total=len(items),
        error_pool_size=len(recent_errors),
        summary=summary,
    )
