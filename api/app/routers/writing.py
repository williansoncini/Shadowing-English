"""Writing practice router — free writing feedback and grammar exercises."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.settings import UserSettings
from app.schemas.schemas import (
    WriteCheckRequest,
    WritingFeedbackOut,
    GrammarExerciseRequest,
    GrammarExerciseOut,
    ExerciseCheckRequest,
    ExerciseFeedbackOut,
    ExerciseBatchRequest,
    ExerciseBatchOut,
    ExerciseItemCheckRequest,
    ExerciseItemFeedbackOut,
)
from app.services.writing_checker import (
    check_free_writing,
    generate_grammar_exercise,
    check_grammar_exercise,
    generate_exercise_batch,
    check_exercise_item,
)

router = APIRouter()


async def _require_openai_key(db: AsyncSession) -> str:
    result = await db.execute(select(UserSettings).limit(1))
    s = result.scalar_one_or_none()
    if not s or not s.openai_api_key:
        raise HTTPException(400, "OpenAI API key not configured. Go to Settings to add your key.")
    return s.openai_api_key


@router.post("/check", response_model=WritingFeedbackOut)
async def check_writing(body: WriteCheckRequest, db: AsyncSession = Depends(get_db)):
    api_key = await _require_openai_key(db)
    result = await check_free_writing(api_key, body.text)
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
    )
    return ExerciseItemFeedbackOut(**result)
