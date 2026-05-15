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


async def test_document_detail_segments_delete_and_training_defaults(client, db_session, create_text_document):
    document, segments = await create_text_document(
        text="First paragraph.\n\nSecond paragraph.",
        title="CRUD doc",
    )

    detail = await client.get(f"/api/documents/{document.id}")
    assert detail.status_code == 200
    assert detail.json()["segment_count"] == 2

    training = await client.get(f"/api/training/{document.id}")
    assert training.status_code == 200
    assert training.json()["last_segment_position"] == 0
    assert training.json()["total_segments"] == 2

    segments_response = await client.get(f"/api/documents/{document.id}/segments?offset=0&limit=1")
    assert segments_response.status_code == 200
    assert segments_response.json()["total"] == 2
    assert len(segments_response.json()["segments"]) == 1
    assert segments_response.json()["segments"][0]["id"] == segments[0].id

    deleted = await client.delete(f"/api/documents/{document.id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"ok": True}

    not_found = await client.get(f"/api/documents/{document.id}")
    assert not_found.status_code == 404


async def test_upload_document_rejects_invalid_inputs(client):
    empty = await client.post("/api/documents/upload")
    assert empty.status_code == 400
    assert "Provide a file or text" in empty.json()["detail"]

    invalid_file = await client.post(
        "/api/documents/upload",
        data={"title": "Bad file"},
        files={"file": ("notes.txt", b"plain text", "text/plain")},
    )
    assert invalid_file.status_code == 400
    assert "Only PDF files are accepted" in invalid_file.json()["detail"]