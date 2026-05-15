async def test_check_writing_requires_openai_key(client):
    response = await client.post(
        "/api/writing/check",
        json={"text": "This text is long enough for validation."},
    )

    assert response.status_code == 400
    assert "OpenAI API key not configured" in response.json()["detail"]


async def test_check_writing_persists_attempt_and_history(client, persist_settings, monkeypatch):
    await persist_settings(openai_api_key="sk-test-openai")

    async def fake_check_free_writing(api_key_encrypted: str, text: str) -> dict:
        assert text == "Yesterday I go to the market and buy apples."
        return {
            "score": 78,
            "overall": "Good attempt with one tense issue.",
            "errors": [
                {
                    "original": "go",
                    "corrected": "went",
                    "explanation": "Use simple past for yesterday.",
                }
            ],
            "strengths": ["Clear message"],
            "tips": ["Review irregular verbs"],
        }

    monkeypatch.setattr("app.routers.writing.check_free_writing", fake_check_free_writing)

    response = await client.post(
        "/api/writing/check",
        json={"text": "Yesterday I go to the market and buy apples."},
    )

    assert response.status_code == 200
    assert response.json()["score"] == 78

    history = await client.get("/api/writing/history")
    assert history.status_code == 200
    payload = history.json()
    assert payload["total"] == 1
    assert payload["items"][0]["session_type"] == "free"
    assert payload["items"][0]["exercise_type"] == "free_writing"


async def test_exercise_batch_and_check_item_are_saved(client, persist_settings, monkeypatch):
    await persist_settings(openai_api_key="sk-test-openai")

    async def fake_generate_exercise_batch(api_key_encrypted, topic, count, exercise_types):
        assert topic == "Simple Past"
        assert count == 10
        assert exercise_types == ["writing"]
        return {
            "items": [
                {
                    "id": "ex-1",
                    "exercise_type": "writing",
                    "instructions": "Write a sentence in the simple past.",
                    "prompt": "Describe what you did yesterday.",
                    "choices": [],
                    "solution": None,
                    "explanation": "Use a past-tense verb.",
                    "difficulty": "easy",
                }
            ]
        }

    async def fake_check_exercise_item(api_key_encrypted, exercise_type, prompt, user_answer, solution, detail_level, feedback_language, topic):
        assert exercise_type == "writing"
        assert topic == "Simple Past"
        return {
            "score": 91,
            "correct": True,
            "accepted_for_progress": True,
            "feedback": "Nice sentence.",
            "hint": "",
            "corrected_answer": "I visited my friend yesterday.",
            "grammar_rule_applied": "simple past",
            "details": "You used the past tense correctly.",
        }

    monkeypatch.setattr("app.routers.writing.generate_exercise_batch", fake_generate_exercise_batch)
    monkeypatch.setattr("app.routers.writing.check_exercise_item", fake_check_exercise_item)

    batch = await client.post(
        "/api/writing/exercises/batch",
        json={"topic": "Simple Past", "count": 10, "exercise_types": ["writing"]},
    )
    assert batch.status_code == 200
    assert batch.json()["total"] == 1

    checked = await client.post(
        "/api/writing/exercises/check",
        json={
            "exercise_type": "writing",
            "topic": "Simple Past",
            "prompt": "Describe what you did yesterday.",
            "user_answer": "I visit my friend yesterday.",
            "solution": None,
            "detail_level": "detailed",
            "feedback_language": "mixed",
        },
    )
    assert checked.status_code == 200
    assert checked.json()["accepted_for_progress"] is True

    history = await client.get("/api/writing/history?topic=Simple%20Past")
    assert history.status_code == 200
    assert history.json()["total"] == 1
    assert history.json()["items"][0]["grammar_topic"] == "Simple Past"


async def test_reinforcement_requires_previous_mistakes(client, persist_settings):
    await persist_settings(openai_api_key="sk-test-openai")

    response = await client.post(
        "/api/writing/reinforce",
        json={"count": 12, "exercise_types": ["writing", "autocomplete"]},
    )

    assert response.status_code == 400
    assert "No mistakes found yet" in response.json()["detail"]