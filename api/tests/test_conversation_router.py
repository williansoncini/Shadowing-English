from sqlalchemy import select

from app.models.document import ConversationMessage


async def test_conversation_history_initializes_empty_session(client):
    response = await client.get("/api/conversation/history")

    assert response.status_code == 200
    assert response.json() == {
        "document_id": None,
        "summary": "",
        "messages": [],
    }


async def test_converse_saves_user_and_assistant_messages(client, db_session, create_text_document, persist_settings, monkeypatch):
    await persist_settings(openai_api_key="sk-test-openai")
    document, _ = await create_text_document(
        text="First segment.\n\nSecond segment.\n\nThird segment.",
        title="Conversation document",
        progress=1,
    )

    async def fake_chat_with_tutor(*, api_key_encrypted, messages, summary, document_title, document_preview):
        assert document_title == "Conversation document"
        assert "Second segment." in (document_preview or "")
        assert messages[-1]["content"] == "How can I practice better?"
        return {
            "reply": "Try summarizing the text aloud first.",
            "suggestions": ["Tell me the main idea", "What was difficult?", "Use one new word"],
        }

    monkeypatch.setattr("app.routers.conversation.chat_with_tutor", fake_chat_with_tutor)

    response = await client.post(
        "/api/conversation",
        json={"document_id": str(document.id), "message": "How can I practice better?"},
    )

    assert response.status_code == 200
    assert response.json()["response"] == "Try summarizing the text aloud first."

    stored = await db_session.execute(select(ConversationMessage).order_by(ConversationMessage.id))
    messages = list(stored.scalars().all())
    assert [message.role for message in messages] == ["user", "assistant"]
    assert [message.content for message in messages] == [
        "How can I practice better?",
        "Try summarizing the text aloud first.",
    ]


async def test_transcribe_audio_rejects_tiny_audio(client, persist_settings):
    await persist_settings(openai_api_key="sk-test-openai")

    response = await client.post(
        "/api/conversation/transcribe",
        files={"audio": ("tiny.webm", b"12345", "audio/webm")},
    )

    assert response.status_code == 400
    assert "Audio file too small" in response.json()["detail"]