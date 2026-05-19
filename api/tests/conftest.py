import os
import uuid

os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ["ENCRYPTION_KEY"] = "C9bnwwEAaU-P_hU-hJLEqqciKlnAZ0PetcPBlNk2JQQ="
os.environ["CORS_ORIGINS"] = "http://localhost:5173"
os.environ["TRUSTED_HOSTS"] = "testserver,localhost,127.0.0.1"
os.environ["UPLOAD_DIR"] = ".test_uploads"

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.database import get_db
from app.main import app
from app.models.document import Base, Document, DocumentSegment, TrainingSession
from app.models.document import Document  # noqa: F401
from app.models.document import DocumentSegment  # noqa: F401
from app.models.document import SegmentTranslation  # noqa: F401
from app.models.document import TrainingSession  # noqa: F401
from app.models.settings import UserSettings  # noqa: F401
from app.models.settings import UserSettings
from app.services.encryption import encrypt_value

engine = create_async_engine(
    os.environ["DATABASE_URL"],
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


@pytest_asyncio.fixture(autouse=True)
async def reset_database():
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)
    yield


@pytest_asyncio.fixture
async def db_session() -> AsyncSession:
    async with TestingSessionLocal() as session:
        yield session


@pytest_asyncio.fixture
async def client():
    async def override_get_db():
        async with TestingSessionLocal() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)

    async with AsyncClient(transport=transport, base_url="http://testserver") as test_client:
        yield test_client

    app.dependency_overrides.clear()


@pytest_asyncio.fixture
async def persist_settings(db_session: AsyncSession):
    async def _persist_settings(
        *,
        openai_api_key: str | None = None,
        elevenlabs_api_key: str | None = None,
        translation_provider: str = "openai",
        tts_voice: str = "alloy",
        tts_speed: float = 1.0,
        writing_submit_mode: str = "enter",
        elevenlabs_voice_id: str = "21m00Tcm4TlvDq8ikWAM",
    ) -> UserSettings:
        result = await db_session.execute(select(UserSettings).limit(1))
        settings_row = result.scalar_one_or_none()
        if not settings_row:
            settings_row = UserSettings()
            db_session.add(settings_row)
            await db_session.flush()

        settings_row.openai_api_key = encrypt_value(openai_api_key) if openai_api_key else None
        settings_row.elevenlabs_api_key = encrypt_value(elevenlabs_api_key) if elevenlabs_api_key else None
        settings_row.translation_provider = translation_provider
        settings_row.tts_voice = tts_voice
        settings_row.tts_speed = tts_speed
        settings_row.writing_submit_mode = writing_submit_mode
        settings_row.elevenlabs_voice_id = elevenlabs_voice_id

        await db_session.commit()
        await db_session.refresh(settings_row)
        return settings_row

    return _persist_settings


@pytest_asyncio.fixture
async def create_text_document(client, db_session: AsyncSession):
    async def _create_text_document(
        text: str = "First paragraph.\n\nSecond paragraph.",
        title: str = "Sample document",
        progress: int | None = None,
    ) -> tuple[Document, list[DocumentSegment]]:
        response = await client.post(
            "/api/documents/upload/text",
            json={"title": title, "text": text},
        )
        response.raise_for_status()
        doc_id = uuid.UUID(response.json()["id"])

        result = await db_session.execute(select(Document).where(Document.id == doc_id))
        document = result.scalar_one()

        segments_result = await db_session.execute(
            select(DocumentSegment)
            .where(DocumentSegment.document_id == doc_id)
            .order_by(DocumentSegment.position)
        )
        segments = list(segments_result.scalars().all())

        if progress is not None:
            training = TrainingSession(document_id=doc_id, last_segment_position=progress)
            db_session.add(training)
            await db_session.commit()

        return document, segments

    return _create_text_document 