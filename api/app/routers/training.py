import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.document import Document, DocumentSegment, TrainingSession
from app.schemas.schemas import TrainingSessionOut, TrainingSessionUpdate

router = APIRouter()


@router.get("/{doc_id}", response_model=TrainingSessionOut)
async def get_training_session(doc_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    doc = await db.get(Document, doc_id)
    if not doc:
        raise HTTPException(404, "Document not found")

    result = await db.execute(
        select(TrainingSession).where(TrainingSession.document_id == doc_id)
    )
    session = result.scalar_one_or_none()

    total = await db.scalar(
        select(func.count(DocumentSegment.id)).where(DocumentSegment.document_id == doc_id)
    )

    if not session:
        return TrainingSessionOut(
            document_id=doc_id, last_segment_position=0, total_segments=total or 0
        )

    return TrainingSessionOut(
        document_id=doc_id,
        last_segment_position=session.last_segment_position,
        total_segments=total or 0,
    )


@router.put("/{doc_id}", response_model=TrainingSessionOut)
async def update_training_session(
    doc_id: uuid.UUID, body: TrainingSessionUpdate, db: AsyncSession = Depends(get_db)
):
    doc = await db.get(Document, doc_id)
    if not doc:
        raise HTTPException(404, "Document not found")

    result = await db.execute(
        select(TrainingSession).where(TrainingSession.document_id == doc_id)
    )
    session = result.scalar_one_or_none()

    total = await db.scalar(
        select(func.count(DocumentSegment.id)).where(DocumentSegment.document_id == doc_id)
    )

    if session:
        session.last_segment_position = body.last_segment_position
    else:
        session = TrainingSession(
            document_id=doc_id, last_segment_position=body.last_segment_position
        )
        db.add(session)

    await db.commit()
    await db.refresh(session)

    return TrainingSessionOut(
        document_id=doc_id,
        last_segment_position=session.last_segment_position,
        total_segments=total or 0,
    )
