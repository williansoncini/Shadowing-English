import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class DocumentOut(BaseModel):
    id: uuid.UUID
    title: str
    original_filename: str | None
    content_type: str
    created_at: datetime
    updated_at: datetime
    segment_count: int = 0
    progress: int = 0

    model_config = {"from_attributes": True}


class SegmentTranslationOut(BaseModel):
    id: int
    language_code: str
    translated_text: str

    model_config = {"from_attributes": True}


class SegmentOut(BaseModel):
    id: int
    position: int
    original_text: str
    translations: list[SegmentTranslationOut] = []

    model_config = {"from_attributes": True}


class DocumentDetailOut(BaseModel):
    id: uuid.UUID
    title: str
    original_filename: str | None
    content_type: str
    created_at: datetime
    updated_at: datetime
    segment_count: int = 0

    model_config = {"from_attributes": True}


class SegmentsPaginatedOut(BaseModel):
    segments: list[SegmentOut]
    total: int
    offset: int
    limit: int


class TextUpload(BaseModel):
    title: str = Field(..., min_length=1, max_length=500)
    text: str = Field(..., min_length=1)


class GenerateContentRequest(BaseModel):
    topic: str | None = Field(None, max_length=500)
    word_count: int | None = Field(None)
    difficulty: str = Field("intermediate", pattern=r"^(beginner|intermediate|advanced)$")

    @property
    def is_random(self) -> bool:
        return self.topic is None and self.word_count is None


class TranslateRequest(BaseModel):
    segment_id: int
    language_code: str = Field(..., pattern=r"^[a-z]{2}(-[A-Z]{2})?$")


class TranslateResponse(BaseModel):
    segment_id: int
    language_code: str
    translated_text: str


class BatchTranslateRequest(BaseModel):
    segment_ids: list[int] = Field(..., min_length=1, max_length=50)
    language_code: str = Field(..., pattern=r"^[a-z]{2}(-[A-Z]{2})?$")


class BatchTranslateResponse(BaseModel):
    translations: list[TranslateResponse]


class WordTranslateRequest(BaseModel):
    phrase: str = Field(..., min_length=1, max_length=200)
    context: str = Field(..., min_length=1, max_length=2000)
    language_code: str = Field(..., pattern=r"^[a-z]{2}(-[A-Z]{2})?$")


class WordTranslateResponse(BaseModel):
    phrase: str
    contextual: str
    alternatives: list[str]


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4096)
    voice: str | None = None
    speed: float | None = Field(None, ge=0.5, le=1.5)


class TTSWordRequest(BaseModel):
    word: str = Field(..., min_length=1, max_length=100)
    voice: str | None = None
    speed: float | None = Field(None, ge=0.5, le=1.5)


class TrainingSessionOut(BaseModel):
    document_id: uuid.UUID
    last_segment_position: int
    total_segments: int = 0

    model_config = {"from_attributes": True}


class TrainingSessionUpdate(BaseModel):
    last_segment_position: int = Field(..., ge=0)


class UserSettingsOut(BaseModel):
    id: int
    openai_api_key_set: bool = False
    elevenlabs_api_key_set: bool = False
    elevenlabs_voice_id: str
    tts_voice: str
    tts_speed: float
    segment_pause: float
    tts_expressive: bool
    display_mode: str
    display_count: int
    writing_submit_mode: str
    target_language: str
    translation_provider: str

    model_config = {"from_attributes": True}


class UserSettingsUpdate(BaseModel):
    openai_api_key: str | None = None
    elevenlabs_api_key: str | None = None
    elevenlabs_voice_id: str | None = None
    tts_voice: str | None = None
    tts_speed: float | None = Field(None, ge=0.5, le=1.5)
    segment_pause: float | None = Field(None, ge=0.0, le=3.0)
    tts_expressive: bool | None = None
    display_mode: str | None = None
    display_count: int | None = Field(None, ge=1, le=50)
    writing_submit_mode: str | None = Field(None, pattern=r"^(enter|ctrl_enter)$")
    target_language: str | None = None
    translation_provider: str | None = None


# ---------------------------------------------------------------------------
# Conversation (AI Tutor)
# ---------------------------------------------------------------------------

class ChatMessage(BaseModel):
    role: str = Field(..., pattern=r"^(user|assistant)$")
    content: str = Field(..., min_length=1, max_length=4000)


class ConversationRequest(BaseModel):
    document_id: uuid.UUID | None = None
    message: str = Field(..., min_length=1, max_length=4000)


class ConversationResponse(BaseModel):
    response: str
    suggestions: list[str] = []


class ConversationHistoryOut(BaseModel):
    document_id: uuid.UUID | None = None
    summary: str = ""
    messages: list[ChatMessage] = []


# ---------------------------------------------------------------------------
# Writing Practice
# ---------------------------------------------------------------------------

class WriteCheckRequest(BaseModel):
    text: str = Field(..., min_length=10, max_length=5000)


class WritingErrorOut(BaseModel):
    original: str
    corrected: str
    explanation: str


class WritingFeedbackOut(BaseModel):
    score: int
    overall: str
    errors: list[WritingErrorOut] = []
    strengths: list[str] = []
    tips: list[str] = []


class GrammarExerciseRequest(BaseModel):
    topic: str = Field(..., min_length=2, max_length=100)


class GrammarExerciseOut(BaseModel):
    topic: str
    explanation: str
    example: str
    instructions: str
    prompt: str
    hints: list[str] = []
    answer_key: str = ""
    explanation_note: str = ""


class ExerciseCheckRequest(BaseModel):
    topic: str = Field(..., min_length=2, max_length=100)
    exercise_prompt: str = Field(..., min_length=5, max_length=2000)
    user_answer: str = Field(..., min_length=5, max_length=5000)


class GrammarErrorOut(BaseModel):
    original: str
    corrected: str
    explanation: str


class ExerciseFeedbackOut(BaseModel):
    score: int
    correct: bool
    feedback: str
    corrected_version: str = ""
    grammar_errors: list[GrammarErrorOut] = []
    well_done: list[str] = []


class ExerciseBatchRequest(BaseModel):
    topic: str | None = Field(None, max_length=100)
    count: int = Field(12, ge=10, le=20)
    exercise_types: list[str] = Field(default=["writing", "autocomplete", "multiple_choice"], min_length=1, max_length=3)


class ExerciseItemOut(BaseModel):
    id: str
    exercise_type: str = Field(..., pattern=r"^(writing|autocomplete|multiple_choice)$")
    instructions: str
    prompt: str
    choices: list[str] = []
    solution: str | None = None
    explanation: str = ""
    difficulty: str = Field("medium", pattern=r"^(easy|medium|hard)$")


class ExerciseBatchOut(BaseModel):
    topic: str | None = None
    items: list[ExerciseItemOut]
    total: int


class ExerciseItemCheckRequest(BaseModel):
    exercise_type: str = Field(..., pattern=r"^(writing|autocomplete|multiple_choice)$")
    topic: str | None = Field(None, max_length=100)
    prompt: str = Field(..., min_length=5, max_length=2000)
    user_answer: str = Field(..., min_length=1, max_length=5000)
    solution: str | None = None
    detail_level: str = Field("short", pattern=r"^(short|detailed)$")
    feedback_language: str = Field("mixed", max_length=30)


class ExerciseItemFeedbackOut(BaseModel):
    score: int
    correct: bool
    accepted_for_progress: bool = False
    feedback: str
    hint: str = ""
    corrected_answer: str = ""
    grammar_rule_applied: str = ""
    details: str = ""


class WritingAttemptOut(BaseModel):
    id: uuid.UUID
    session_key: str
    session_type: str
    exercise_type: str | None = None
    grammar_topic: str | None = None
    score: int | None = None
    is_correct: bool | None = None
    accepted_for_progress: bool | None = None
    error_types: str | None = None
    user_answer: str | None = None
    expected_answer: str | None = None
    corrected_answer: str | None = None
    created_at: datetime


class WritingHistoryOut(BaseModel):
    items: list[WritingAttemptOut]
    total: int


class ReinforcementSummaryOut(BaseModel):
    topic: str
    mistakes: int


class ReinforcementRequest(BaseModel):
    count: int = Field(12, ge=6, le=20)
    exercise_types: list[str] = Field(default=["writing", "autocomplete", "multiple_choice"], min_length=1, max_length=3)


class ReinforcementBatchOut(BaseModel):
    topic: str
    items: list[ExerciseItemOut]
    total: int
    error_pool_size: int
    summary: list[ReinforcementSummaryOut] = []
