import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import settings
from app.database import get_db
from app.models.document import Document, DocumentSegment, TrainingSession
from app.models.settings import UserSettings
from app.schemas.schemas import (
    DocumentOut,
    DocumentDetailOut,
    GenerateContentRequest,
    SegmentOut,
    SegmentsPaginatedOut,
    TextUpload,
)
from app.services.content_generator import generate_content
from app.services.pdf_parser import extract_text_from_pdf
from app.services.segmenter import segment_text

router = APIRouter()

UPLOAD_DIR = Path(settings.upload_dir)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_CONTENT_TYPES = {"application/pdf"}
MAX_SIZE = settings.max_upload_size_mb * 1024 * 1024


@router.post("/upload", response_model=DocumentOut)
async def upload_document(
    file: UploadFile | None = File(None),
    title: str | None = Form(None),
    text: str | None = Form(None),
    db: AsyncSession = Depends(get_db),
):
    if file and text:
        raise HTTPException(400, "Provide either a file or text, not both")
    if not file and not text:
        raise HTTPException(400, "Provide a file or text")

    if file:
        if file.content_type not in ALLOWED_CONTENT_TYPES:
            raise HTTPException(400, "Only PDF files are accepted")
        content = await file.read()
        if len(content) > MAX_SIZE:
            raise HTTPException(400, f"File too large. Max {settings.max_upload_size_mb}MB")
        raw_text = extract_text_from_pdf(content)
        if not raw_text.strip():
            raise HTTPException(400, "Could not extract text from PDF")
        doc_title = title or file.filename or "Untitled"
        filename = file.filename
        content_type = "pdf"
        # Save PDF file
        file_path = UPLOAD_DIR / f"{uuid.uuid4()}_{filename}"
        file_path.write_bytes(content)
    else:
        raw_text = text
        doc_title = title or "Untitled"
        filename = None
        content_type = "text"

    doc = Document(
        title=doc_title,
        original_filename=filename,
        content_type=content_type,
        raw_text=raw_text,
    )
    db.add(doc)
    await db.flush()

    segments = segment_text(raw_text)
    for i, seg_text in enumerate(segments):
        seg = DocumentSegment(document_id=doc.id, position=i, original_text=seg_text)
        db.add(seg)

    await db.commit()
    await db.refresh(doc)

    return DocumentOut(
        id=doc.id,
        title=doc.title,
        original_filename=doc.original_filename,
        content_type=doc.content_type,
        created_at=doc.created_at,
        updated_at=doc.updated_at,
        segment_count=len(segments),
        progress=0,
    )


@router.post("/upload/text", response_model=DocumentOut)
async def upload_text(body: TextUpload, db: AsyncSession = Depends(get_db)):
    doc = Document(
        title=body.title,
        original_filename=None,
        content_type="text",
        raw_text=body.text,
    )
    db.add(doc)
    await db.flush()

    segments = segment_text(body.text)
    for i, seg_text in enumerate(segments):
        seg = DocumentSegment(document_id=doc.id, position=i, original_text=seg_text)
        db.add(seg)

    await db.commit()
    await db.refresh(doc)

    return DocumentOut(
        id=doc.id,
        title=doc.title,
        original_filename=doc.original_filename,
        content_type=doc.content_type,
        created_at=doc.created_at,
        updated_at=doc.updated_at,
        segment_count=len(segments),
        progress=0,
    )


@router.post("/generate", response_model=DocumentOut)
async def generate_document(body: GenerateContentRequest, db: AsyncSession = Depends(get_db)):
    # Fetch user settings to get the OpenAI API key
    result = await db.execute(select(UserSettings).limit(1))
    settings_row = result.scalar_one_or_none()
    if not settings_row or not settings_row.openai_api_key:
        raise HTTPException(400, "OpenAI API key is not configured. Please set it in Settings first.")

    try:
        title, generated_text = await generate_content(
            api_key_encrypted=settings_row.openai_api_key,
            topic=body.topic,
            word_count=body.word_count,
            difficulty=body.difficulty,
        )
    except Exception as e:
        raise HTTPException(502, f"Content generation failed: {str(e)}")

    doc = Document(
        title=title,
        original_filename=None,
        content_type="generated",
        raw_text=generated_text,
    )
    db.add(doc)
    await db.flush()

    segments = segment_text(generated_text)
    for i, seg_text in enumerate(segments):
        seg = DocumentSegment(document_id=doc.id, position=i, original_text=seg_text)
        db.add(seg)

    await db.commit()
    await db.refresh(doc)

    return DocumentOut(
        id=doc.id,
        title=doc.title,
        original_filename=doc.original_filename,
        content_type=doc.content_type,
        created_at=doc.created_at,
        updated_at=doc.updated_at,
        segment_count=len(segments),
        progress=0,
    )


@router.get("", response_model=list[DocumentOut])
async def list_documents(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Document).order_by(Document.created_at.desc())
    )
    docs = result.scalars().all()

    output = []
    for doc in docs:
        seg_count = await db.scalar(
            select(func.count(DocumentSegment.id)).where(DocumentSegment.document_id == doc.id)
        )
        session = await db.scalar(
            select(TrainingSession.last_segment_position).where(TrainingSession.document_id == doc.id)
        )
        output.append(
            DocumentOut(
                id=doc.id,
                title=doc.title,
                original_filename=doc.original_filename,
                content_type=doc.content_type,
                created_at=doc.created_at,
                updated_at=doc.updated_at,
                segment_count=seg_count or 0,
                progress=session or 0,
            )
        )
    return output


@router.get("/{doc_id}", response_model=DocumentDetailOut)
async def get_document(doc_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    doc = await db.get(Document, doc_id)
    if not doc:
        raise HTTPException(404, "Document not found")
    seg_count = await db.scalar(
        select(func.count(DocumentSegment.id)).where(DocumentSegment.document_id == doc.id)
    )
    return DocumentDetailOut(
        id=doc.id,
        title=doc.title,
        original_filename=doc.original_filename,
        content_type=doc.content_type,
        created_at=doc.created_at,
        updated_at=doc.updated_at,
        segment_count=seg_count or 0,
    )


@router.delete("/{doc_id}")
async def delete_document(doc_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    doc = await db.get(Document, doc_id)
    if not doc:
        raise HTTPException(404, "Document not found")
    await db.delete(doc)
    await db.commit()
    return {"ok": True}


@router.get("/{doc_id}/segments", response_model=SegmentsPaginatedOut)
async def get_segments(
    doc_id: uuid.UUID,
    offset: int = 0,
    limit: int = 0,
    language: str | None = None,
    db: AsyncSession = Depends(get_db),
):
    doc = await db.get(Document, doc_id)
    if not doc:
        raise HTTPException(404, "Document not found")

    total = await db.scalar(
        select(func.count(DocumentSegment.id)).where(DocumentSegment.document_id == doc_id)
    )

    query = (
        select(DocumentSegment)
        .where(DocumentSegment.document_id == doc_id)
        .options(selectinload(DocumentSegment.translations))
        .order_by(DocumentSegment.position)
    )
    if offset > 0:
        query = query.offset(offset)
    if limit > 0:
        query = query.limit(limit)
    result = await db.execute(query)
    segments = result.scalars().all()

    seg_out = []
    for seg in segments:
        translations = seg.translations
        if language:
            translations = [t for t in translations if t.language_code == language]
        seg_out.append(
            SegmentOut(
                id=seg.id,
                position=seg.position,
                original_text=seg.original_text,
                translations=[
                    {"id": t.id, "language_code": t.language_code, "translated_text": t.translated_text}
                    for t in translations
                ],
            )
        )

    return SegmentsPaginatedOut(segments=seg_out, total=total or 0, offset=offset, limit=limit)
