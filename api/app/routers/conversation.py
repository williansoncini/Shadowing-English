"""Conversation router — AI tutor chat endpoint."""

import io
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import select, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from openai import AsyncOpenAI

from app.database import get_db
from app.models.document import Document, DocumentSegment, ConversationSession, ConversationMessage, TrainingSession
from app.models.settings import UserSettings
from app.schemas.schemas import ConversationRequest, ConversationResponse, ConversationHistoryOut, ChatMessage
from app.services.ai_tutor import chat_with_tutor, summarize_conversation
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


def _build_session_key(document_id: uuid.UUID | None) -> str:
    return f"doc:{document_id}" if document_id else "global"


async def _get_or_create_session(db: AsyncSession, document_id: uuid.UUID | None) -> ConversationSession:
    session_key = _build_session_key(document_id)
    query = select(ConversationSession).where(ConversationSession.session_key == session_key)
    result = await db.execute(query)
    session = result.scalar_one_or_none()
    if session:
        return session

    session = ConversationSession(document_id=document_id, session_key=session_key, summary="")
    db.add(session)
    try:
        await db.commit()
        await db.refresh(session)
        return session
    except IntegrityError:
        await db.rollback()
        result = await db.execute(query)
        existing = result.scalar_one_or_none()
        if existing:
            return existing
        raise


async def _get_messages(db: AsyncSession, session_id: int) -> list[ConversationMessage]:
    result = await db.execute(
        select(ConversationMessage).where(ConversationMessage.session_id == session_id).order_by(ConversationMessage.id)
    )
    return list(result.scalars().all())


@router.get("/history", response_model=ConversationHistoryOut)
async def get_history(document_id: uuid.UUID | None = None, db: AsyncSession = Depends(get_db)):
    session = await _get_or_create_session(db, document_id)
    messages = await _get_messages(db, session.id)
    return ConversationHistoryOut(
        document_id=document_id,
        summary=session.summary or "",
        messages=[ChatMessage(role=m.role, content=m.content) for m in messages],
    )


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
            progress_result = await db.execute(
                select(TrainingSession).where(TrainingSession.document_id == body.document_id)
            )
            training = progress_result.scalar_one_or_none()
            center_pos = training.last_segment_position if training else 0
            window_start = max(0, center_pos - 2)

            # Grab context around the user's current progress position.
            seg_result = await db.execute(
                select(DocumentSegment)
                .where(DocumentSegment.document_id == body.document_id)
                .order_by(DocumentSegment.position)
                .offset(window_start)
                .limit(7)
            )
            segments = seg_result.scalars().all()
            document_preview = "\n".join(
                f"[{seg.position + 1}] {seg.original_text}" for seg in segments
            )

    session = await _get_or_create_session(db, body.document_id)

    user_msg = ConversationMessage(session_id=session.id, role="user", content=body.message)
    db.add(user_msg)
    await db.flush()

    # Load last messages for short-term context and summarize older ones.
    recent_window = 40
    recent_result = await db.execute(
        select(ConversationMessage)
        .where(ConversationMessage.session_id == session.id)
        .order_by(ConversationMessage.id.desc())
        .limit(recent_window)
    )
    recent_messages = list(recent_result.scalars().all())
    recent_messages.reverse()
    messages = [{"role": m.role, "content": m.content} for m in recent_messages]

    response_payload = await chat_with_tutor(
        api_key_encrypted=s.openai_api_key,
        messages=messages,
        summary=session.summary,
        document_title=document_title,
        document_preview=document_preview,
    )
    reply_text = response_payload.get("reply", "")
    suggestions = response_payload.get("suggestions", [])

    assistant_msg = ConversationMessage(session_id=session.id, role="assistant", content=reply_text)
    db.add(assistant_msg)
    await db.commit()

    total_messages = await db.scalar(
        select(func.count(ConversationMessage.id)).where(ConversationMessage.session_id == session.id)
    )
    if total_messages and total_messages > recent_window:
        older_result = await db.execute(
            select(ConversationMessage)
            .where(ConversationMessage.session_id == session.id)
            .order_by(ConversationMessage.id)
            .limit(total_messages - recent_window)
        )
        older_messages = list(older_result.scalars().all())
        summary = await summarize_conversation(
            api_key_encrypted=s.openai_api_key,
            previous_summary=session.summary or "",
            messages=[{"role": m.role, "content": m.content} for m in older_messages],
        )
        session.summary = summary
        await db.commit()

    return ConversationResponse(response=reply_text, suggestions=suggestions)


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
