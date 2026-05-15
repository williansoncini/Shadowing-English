async def test_text_to_speech_requires_any_tts_key(client):
    response = await client.post("/api/tts", json={"text": "Hello world"})

    assert response.status_code == 400
    assert "No TTS API key configured" in response.json()["detail"]


async def test_text_to_speech_returns_audio_response(client, persist_settings, monkeypatch):
    await persist_settings(openai_api_key="sk-test-openai", tts_voice="nova", tts_speed=1.25)

    async def fake_dispatch_tts(*, text, settings, speed=None, voice=None, expressive=None):
        assert text == "Hello world"
        assert settings.tts_voice == "nova"
        assert speed == 1.1
        assert voice == "echo"
        assert expressive is None
        return b"fake-mp3"

    monkeypatch.setattr("app.routers.tts.dispatch_tts", fake_dispatch_tts)

    response = await client.post(
        "/api/tts",
        json={"text": "Hello world", "voice": "echo", "speed": 1.1},
    )

    assert response.status_code == 200
    assert response.content == b"fake-mp3"
    assert response.headers["content-type"] == "audio/mpeg"


async def test_elevenlabs_voice_list_uses_cache(client, persist_settings, monkeypatch):
    await persist_settings(elevenlabs_api_key="eleven-test-key")
    calls = {"count": 0}

    async def fake_list_voices(api_key_encrypted: str):
        calls["count"] += 1
        return [{"id": "voice-1", "name": "Rachel", "category": "premade", "gender": "female", "accent": "us"}]

    monkeypatch.setattr("app.routers.tts.list_elevenlabs_voices", fake_list_voices)
    monkeypatch.setattr("app.routers.tts._voices_cache", {})

    first = await client.get("/api/tts/elevenlabs/voices")
    second = await client.get("/api/tts/elevenlabs/voices")

    assert first.status_code == 200
    assert second.status_code == 200
    assert first.json() == second.json()
    assert calls["count"] == 1