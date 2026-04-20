from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.document import Base


class UserSettings(Base):
    __tablename__ = "user_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    openai_api_key: Mapped[str | None] = mapped_column(Text)  # encrypted
    elevenlabs_api_key: Mapped[str | None] = mapped_column(Text)  # encrypted
    elevenlabs_voice_id: Mapped[str] = mapped_column(String(50), default="21m00Tcm4TlvDq8ikWAM")
    tts_voice: Mapped[str] = mapped_column(String(20), default="alloy")
    tts_speed: Mapped[float] = mapped_column(Float, default=1.0)
    display_mode: Mapped[str] = mapped_column(String(20), default="paragraphs")
    display_count: Mapped[int] = mapped_column(Integer, default=5)
    writing_submit_mode: Mapped[str] = mapped_column(String(20), default="enter")
    target_language: Mapped[str] = mapped_column(String(10), default="pt-BR")
    translation_provider: Mapped[str] = mapped_column(String(20), default="openai")
    segment_pause: Mapped[float] = mapped_column(Float, default=0.5)
    tts_expressive: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
