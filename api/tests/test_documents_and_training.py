async def test_upload_text_creates_segments_and_lists_document(client):
    response = await client.post(
        "/api/documents/upload/text",
        json={
            "title": "Starter text",
            "text": "First paragraph for study.\n\nSecond paragraph for practice.",
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["title"] == "Starter text"
    assert payload["segment_count"] == 2

    doc_id = payload["id"]

    list_response = await client.get("/api/documents")
    assert list_response.status_code == 200
    listed = list_response.json()
    assert len(listed) == 1
    assert listed[0]["id"] == doc_id
    assert listed[0]["progress"] == 0

    segments_response = await client.get(f"/api/documents/{doc_id}/segments?offset=0&limit=10")
    assert segments_response.status_code == 200
    segments_payload = segments_response.json()
    assert segments_payload["total"] == 2
    assert [segment["original_text"] for segment in segments_payload["segments"]] == [
        "First paragraph for study.",
        "Second paragraph for practice.",
    ]


async def test_training_session_updates_progress_and_returns_totals(client):
    create_response = await client.post(
        "/api/documents/upload/text",
        json={
            "title": "Progress doc",
            "text": "One sentence here.\n\nAnother sentence there.",
        },
    )
    doc_id = create_response.json()["id"]

    update_response = await client.put(
        f"/api/training/{doc_id}",
        json={"last_segment_position": 1},
    )

    assert update_response.status_code == 200
    updated = update_response.json()
    assert updated["document_id"] == doc_id
    assert updated["last_segment_position"] == 1
    assert updated["total_segments"] == 2

    get_response = await client.get(f"/api/training/{doc_id}")
    assert get_response.status_code == 200
    assert get_response.json() == updated

    list_response = await client.get("/api/documents")
    assert list_response.status_code == 200
    assert list_response.json()[0]["progress"] == 1