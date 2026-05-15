from sqlalchemy import select

from app.models.settings import UserSettings
from app.services.encryption import decrypt_value


async def test_health_includes_security_headers(client):
    response = await client.get("/api/health")

    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"


async def test_update_settings_encrypts_keys_and_returns_flags_only(client, db_session):
    payload = {
        "openai_api_key": "sk-test-openai",
        "elevenlabs_api_key": "eleven-test-key",
        "tts_voice": "nova",
        "display_count": 3,
    }

    response = await client.put("/api/settings", json=payload)

    assert response.status_code == 200
    data = response.json()
    assert data["openai_api_key_set"] is True
    assert data["elevenlabs_api_key_set"] is True
    assert data["tts_voice"] == "nova"
    assert "openai_api_key" not in data
    assert "elevenlabs_api_key" not in data

    result = await db_session.execute(select(UserSettings).limit(1))
    settings_row = result.scalar_one()

    assert settings_row.openai_api_key != payload["openai_api_key"]
    assert settings_row.elevenlabs_api_key != payload["elevenlabs_api_key"]
    assert decrypt_value(settings_row.openai_api_key) == payload["openai_api_key"]
    assert decrypt_value(settings_row.elevenlabs_api_key) == payload["elevenlabs_api_key"]


async def test_get_settings_creates_default_record(client, db_session):
    response = await client.get("/api/settings")

    assert response.status_code == 200
    data = response.json()
    assert data["openai_api_key_set"] is False
    assert data["elevenlabs_api_key_set"] is False
    assert data["display_mode"] == "paragraphs"

    result = await db_session.execute(select(UserSettings).limit(1))
    assert result.scalar_one() is not None