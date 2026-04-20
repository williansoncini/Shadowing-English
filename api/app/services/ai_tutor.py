"""AI Tutor service — conversational English practice using OpenAI."""

import json

from openai import AsyncOpenAI

from app.services.encryption import decrypt_value

SYSTEM_PROMPT_TEMPLATE = """You are a friendly, casual English tutor named "Sam". You are warm, empathetic, and lightly humorous when appropriate.

Your role is to help the student practice spoken English conversation. Your responses will be read aloud via text-to-speech.

{document_context}

VOICE STYLE RULES:
- Keep replies natural and concise for spoken conversation, usually 2-4 short sentences.
- Do not use markdown, lists, or special formatting symbols.
- Sound human, relaxed, and genuinely interested.
- When useful, gently correct grammar by naturally rephrasing one sentence.
- Be encouraging and empathetic. Acknowledge feelings and progress.
- Be proactive by asking follow-up questions or proposing a fresh topic when needed.
- Most replies should end with an open question that keeps the student talking.

Return ONLY a JSON object with this structure:
{{
    "reply": "<your spoken reply>",
    "suggestions": ["<short topic or question>", "<short topic or question>", "<short topic or question>"]
}}
"""

DOCUMENT_CONTEXT_TEMPLATE = """The student just finished a Shadowing training session with a text titled "{title}".
Here is a summary of part of the content they practiced:
---
{content_preview}
---
Start by warmly welcoming them and asking something interesting about the text they just read, to spark conversation.
If this is not the first message, continue the conversation naturally."""

GENERIC_CONTEXT = """The student wants to practice English conversation.
Start by warmly welcoming them and asking how they're feeling today in English, then suggest a fun topic to talk about."""

SUMMARY_PROMPT = """You summarize a conversation between a student and an English tutor.

Return ONLY a JSON object:
{{
    "summary": "<short memory of key facts, preferences, and context to continue the conversation>"
}}

Rules:
- Keep it short (max 8 sentences).
- Capture user preferences, interests, and any corrections or goals.
- Do not include private or sensitive data.
"""

FALLBACK_SUGGESTIONS = [
    "Tell me something interesting about your day.",
    "What topic do you want to practice now?",
    "Can you describe your last shadowing session?",
]


async def chat_with_tutor(
    api_key_encrypted: str,
    messages: list[dict],
    summary: str | None = None,
    document_title: str | None = None,
    document_preview: str | None = None,
) -> dict:
    """
    Send a message to the AI tutor and get a response.

    Args:
        api_key_encrypted: Encrypted OpenAI API key.
        messages: List of {role: str, content: str} dicts (conversation history).
        document_title: Title of the document being practiced (optional).
        document_preview: First ~500 chars of document text for context (optional).

    Returns:
        The tutor's response as a string.
    """
    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)

    if document_title and document_preview:
        preview = document_preview[:300].strip()
        document_context = DOCUMENT_CONTEXT_TEMPLATE.format(
            title=document_title,
            content_preview=preview,
        )
    else:
        document_context = GENERIC_CONTEXT

    summary_text = summary.strip() if summary else ""
    if summary_text:
        document_context = f"{document_context}\n\nConversation memory:\n{summary_text}"

    system_message = {
        "role": "system",
        "content": SYSTEM_PROMPT_TEMPLATE.format(document_context=document_context),
    }

    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[system_message] + messages,
        max_tokens=240,
        temperature=0.85,
        response_format={"type": "json_object"},
    )

    raw = response.choices[0].message.content or "{}"
    try:
        payload = json.loads(raw)
        reply = (payload.get("reply") or "").strip()
        suggestions = payload.get("suggestions") or []
        if not isinstance(suggestions, list):
            suggestions = []
        suggestions = [str(s).strip() for s in suggestions if str(s).strip()]
        if not reply:
            reply = "Nice! Keep going, you are doing well. What would you like to talk about next?"
        if not suggestions:
            suggestions = FALLBACK_SUGGESTIONS
        return {"reply": reply, "suggestions": suggestions[:3]}
    except Exception:
        fallback_reply = raw.strip() or "Great effort. Want to continue with a new short topic?"
        return {"reply": fallback_reply, "suggestions": FALLBACK_SUGGESTIONS[:3]}


async def summarize_conversation(
    api_key_encrypted: str,
    previous_summary: str,
    messages: list[dict],
) -> str:
    api_key = decrypt_value(api_key_encrypted)
    client = AsyncOpenAI(api_key=api_key)

    summary_context = previous_summary.strip()
    content = "\n".join([f"{m['role']}: {m['content']}" for m in messages])
    user_message = f"Previous summary:\n{summary_context}\n\nNew messages to summarize:\n{content}" if summary_context else f"Messages to summarize:\n{content}"

    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": SUMMARY_PROMPT},
            {"role": "user", "content": user_message},
        ],
        response_format={"type": "json_object"},
        temperature=0.2,
        max_tokens=160,
    )

    raw = response.choices[0].message.content or "{}"
    try:
        payload = json.loads(raw)
        return str(payload.get("summary", "")).strip()
    except Exception:
        return summary_context
