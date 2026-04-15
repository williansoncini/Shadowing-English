"""Conversation router — AI tutor chat endpoint."""

import io

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from openai import AsyncOpenAI

from app.database import get_db
from app.models.document import Document, DocumentSegment
from app.models.settings import UserSettings
from app.schemas.schemas import ConversationRequest, ConversationResponse
from app.services.ai_tutor import chat_with_tutor
from app.services.encryption import decrypt_value

router = APIRouter()


async def _get_settings(db: AsyncSession) -> UserSettings:
    result = await db.execute(select(UserSettings).limit(1))
    s = result.scalar_one_or_none()
    if not s:
        s = UserSettings()
        db.add(s)
        await db.commit()
        await db.refresh(s)
    return s


@router.post("", response_model=ConversationResponse)
async def converse(body: ConversationRequest, db: AsyncSession = Depends(get_db)):
    s = await _get_settings(db)

    if not s.openai_api_key:
        raise HTTPException(400, "OpenAI API key not configured. Go to Settings to add your key.")

    document_title: str | None = None
    document_preview: str | None = None

    if body.document_id:
        result = await db.execute(
            select(Document).where(Document.id == body.document_id)
        )
        doc = result.scalar_one_or_none()
        if doc:
            document_title = doc.title
            # Grab first few segments as context
            seg_result = await db.execute(
                select(DocumentSegment)
                .where(DocumentSegment.document_id == body.document_id)
                .order_by(DocumentSegment.position)
                .limit(5)
            )
            segments = seg_result.scalars().all()
            document_preview = " ".join(seg.original_text for seg in segments)

    # Trim to last 10 messages to cap token usage (keep context window small)
    raw_messages = [{"role": m.role, "content": m.content} for m in body.messages]
    messages = raw_messages[-10:]

    response_text = await chat_with_tutor(
        api_key_encrypted=s.openai_api_key,
        messages=messages,
        document_title=document_title,
        document_preview=document_preview,
    )

    return ConversationResponse(response=response_text)


@router.post("/transcribe")
async def transcribe_audio(audio: UploadFile = File(...), db: AsyncSession = Depends(get_db)):
    """Transcribe audio using OpenAI Whisper."""
    s = await _get_settings(db)

    if not s.openai_api_key:
        raise HTTPException(400, "OpenAI API key not configured. Go to Settings to add your key.")

    content = await audio.read()
    if len(content) < 80:
        raise HTTPException(400, "Audio file too small — please speak for at least a second.")
    if len(content) > 25 * 1024 * 1024:
        raise HTTPException(400, "Audio file too large (max 25 MB).")

    api_key = decrypt_value(s.openai_api_key)
    client = AsyncOpenAI(api_key=api_key)

    # Determine filename extension from content type
    content_type = audio.content_type or "audio/webm"
    if "mp4" in content_type:
        ext = "mp4"
    elif "ogg" in content_type:
        ext = "ogg"
    elif "wav" in content_type:
        ext = "wav"
    else:
        ext = "webm"

    audio_file = (f"recording.{ext}", io.BytesIO(content), content_type)

    try:
        transcript = await client.audio.transcriptions.create(
            model="whisper-1",
            file=audio_file,
            language="en",
        )
    except Exception as e:
        raise HTTPException(500, f"Transcription failed: {str(e)}")

    return {"text": transcript.text.strip()}
