from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.document import DocumentSegment, SegmentTranslation
from app.models.settings import UserSettings
from app.schemas.schemas import (
    BatchTranslateRequest,
    BatchTranslateResponse,
    TranslateRequest,
    TranslateResponse,
    WordTranslateRequest,
    WordTranslateResponse,
)
from app.services.translation.factory import get_translation_provider

router = APIRouter()


@router.post("/translate", response_model=TranslateResponse)
async def translate_segment(body: TranslateRequest, db: AsyncSession = Depends(get_db)):
    # Check if translation already exists
    result = await db.execute(
        select(SegmentTranslation).where(
            SegmentTranslation.segment_id == body.segment_id,
            SegmentTranslation.language_code == body.language_code,
        )
    )
    existing = result.scalar_one_or_none()
    if existing:
        return TranslateResponse(
            segment_id=body.segment_id,
            language_code=body.language_code,
            translated_text=existing.translated_text,
        )

    # Get segment
    segment = await db.get(DocumentSegment, body.segment_id)
    if not segment:
        raise HTTPException(404, "Segment not found")

    # Get settings for API key and provider
    s_result = await db.execute(select(UserSettings).limit(1))
    settings = s_result.scalar_one_or_none()
    if not settings or not settings.openai_api_key:
        raise HTTPException(400, "OpenAI API key not configured. Go to Settings.")

    provider = get_translation_provider(settings.translation_provider, settings.openai_api_key)
    translated = await provider.translate(segment.original_text, body.language_code)

    translation = SegmentTranslation(
        segment_id=body.segment_id,
        language_code=body.language_code,
        translated_text=translated,
    )
    db.add(translation)
    await db.commit()

    return TranslateResponse(
        segment_id=body.segment_id,
        language_code=body.language_code,
        translated_text=translated,
    )


@router.post("/translate/batch", response_model=BatchTranslateResponse)
async def translate_batch(body: BatchTranslateRequest, db: AsyncSession = Depends(get_db)):
    # Get settings
    s_result = await db.execute(select(UserSettings).limit(1))
    settings = s_result.scalar_one_or_none()
    if not settings or not settings.openai_api_key:
        raise HTTPException(400, "OpenAI API key not configured. Go to Settings.")

    # Check which segments already have translations
    result = await db.execute(
        select(SegmentTranslation).where(
            SegmentTranslation.segment_id.in_(body.segment_ids),
            SegmentTranslation.language_code == body.language_code,
        )
    )
    existing = {t.segment_id: t for t in result.scalars().all()}

    # Collect segments that need translation
    need_translation: list[tuple[int, str]] = []  # (segment_id, text)
    for seg_id in body.segment_ids:
        if seg_id not in existing:
            segment = await db.get(DocumentSegment, seg_id)
            if segment:
                need_translation.append((seg_id, segment.original_text))

    # Batch translate via provider (single API call)
    responses: list[TranslateResponse] = []

    # Add existing translations to response
    for seg_id in body.segment_ids:
        if seg_id in existing:
            responses.append(TranslateResponse(
                segment_id=seg_id,
                language_code=body.language_code,
                translated_text=existing[seg_id].translated_text,
            ))

    if need_translation:
        provider = get_translation_provider(settings.translation_provider, settings.openai_api_key)
        texts = [t[1] for t in need_translation]
        translated_texts = await provider.translate_batch(texts, body.language_code)

        for (seg_id, _), translated in zip(need_translation, translated_texts):
            tr = SegmentTranslation(
                segment_id=seg_id,
                language_code=body.language_code,
                translated_text=translated,
            )
            db.add(tr)
            responses.append(TranslateResponse(
                segment_id=seg_id,
                language_code=body.language_code,
                translated_text=translated,
            ))

        await db.commit()

    return BatchTranslateResponse(translations=responses)


@router.post("/translate/word", response_model=WordTranslateResponse)
async def translate_word(body: WordTranslateRequest, db: AsyncSession = Depends(get_db)):
    """Return the best contextual translation plus two alternatives for a word/phrase."""
    s_result = await db.execute(select(UserSettings).limit(1))
    settings = s_result.scalar_one_or_none()
    if not settings or not settings.openai_api_key:
        raise HTTPException(400, "OpenAI API key not configured. Go to Settings.")

    provider = get_translation_provider(settings.translation_provider, settings.openai_api_key)
    result = await provider.translate_word_with_context(body.phrase, body.context, body.language_code)

    return WordTranslateResponse(
        phrase=body.phrase,
        contextual=result["contextual"],
        alternatives=result["alternatives"],
    )
