from sqlalchemy import select

from app.models.document import SegmentTranslation


class FakeTranslationProvider:
    def __init__(self):
        self.batch_calls: list[tuple[list[str], str]] = []
        self.word_calls: list[tuple[str, str, str]] = []

    async def translate(self, text: str, language_code: str) -> str:
        return f"{language_code}:{text}"

    async def translate_batch(self, texts: list[str], language_code: str) -> list[str]:
        self.batch_calls.append((texts, language_code))
        return [f"{language_code}:{text}" for text in texts]

    async def translate_word_with_context(self, phrase: str, context: str, language_code: str) -> dict:
        self.word_calls.append((phrase, context, language_code))
        return {
            "contextual": f"{phrase}-{language_code}",
            "alternatives": [f"alt-1-{phrase}", f"alt-2-{phrase}"],
        }


async def test_translate_segment_uses_existing_cached_translation(client, db_session, create_text_document, monkeypatch):
    _, segments = await create_text_document()
    translation = SegmentTranslation(
        segment_id=segments[0].id,
        language_code="pt-BR",
        translated_text="Primeiro paragrafo",
    )
    db_session.add(translation)
    await db_session.commit()

    def fail_provider(*args, **kwargs):
        raise AssertionError("provider should not be called when translation is cached")

    monkeypatch.setattr("app.routers.translation.get_translation_provider", fail_provider)

    response = await client.post(
        "/api/translate",
        json={"segment_id": segments[0].id, "language_code": "pt-BR"},
    )

    assert response.status_code == 200
    assert response.json()["translated_text"] == "Primeiro paragrafo"


async def test_translate_batch_creates_missing_translations(client, db_session, create_text_document, persist_settings, monkeypatch):
    provider = FakeTranslationProvider()
    await persist_settings(openai_api_key="sk-test-openai")
    _, segments = await create_text_document(text="Alpha paragraph.\n\nBeta paragraph.")

    monkeypatch.setattr(
        "app.routers.translation.get_translation_provider",
        lambda provider_name, api_key: provider,
    )

    response = await client.post(
        "/api/translate/batch",
        json={"segment_ids": [segments[0].id, segments[1].id], "language_code": "es"},
    )

    assert response.status_code == 200
    payload = response.json()["translations"]
    assert [item["translated_text"] for item in payload] == [
        "es:Alpha paragraph.",
        "es:Beta paragraph.",
    ]
    assert provider.batch_calls == [(["Alpha paragraph.", "Beta paragraph."], "es")]

    persisted = await db_session.execute(
        select(SegmentTranslation)
        .where(SegmentTranslation.language_code == "es")
        .order_by(SegmentTranslation.segment_id)
    )
    assert [item.translated_text for item in persisted.scalars().all()] == [
        "es:Alpha paragraph.",
        "es:Beta paragraph.",
    ]


async def test_translate_word_returns_contextual_translation(client, create_text_document, persist_settings, monkeypatch):
    provider = FakeTranslationProvider()
    await persist_settings(openai_api_key="sk-test-openai")
    _, segments = await create_text_document(text="Learning English every day.")

    monkeypatch.setattr(
        "app.routers.translation.get_translation_provider",
        lambda provider_name, api_key: provider,
    )

    response = await client.post(
        "/api/translate/word",
        json={
            "phrase": "learning",
            "context": segments[0].original_text,
            "language_code": "pt-BR",
        },
    )

    assert response.status_code == 200
    assert response.json() == {
        "phrase": "learning",
        "contextual": "learning-pt-BR",
        "alternatives": ["alt-1-learning", "alt-2-learning"],
    }
    assert provider.word_calls == [(
        "learning",
        "Learning English every day.",
        "pt-BR",
    )]


async def test_translate_segment_creates_new_translation(client, db_session, create_text_document, persist_settings, monkeypatch):
    provider = FakeTranslationProvider()
    await persist_settings(openai_api_key="sk-test-openai")
    _, segments = await create_text_document(text="Translate me please.")

    monkeypatch.setattr(
        "app.routers.translation.get_translation_provider",
        lambda provider_name, api_key: provider,
    )

    response = await client.post(
        "/api/translate",
        json={"segment_id": segments[0].id, "language_code": "fr"},
    )

    assert response.status_code == 200
    assert response.json()["translated_text"] == "fr:Translate me please."

    stored = await db_session.execute(
        select(SegmentTranslation).where(
            SegmentTranslation.segment_id == segments[0].id,
            SegmentTranslation.language_code == "fr",
        )
    )
    assert stored.scalar_one().translated_text == "fr:Translate me please."