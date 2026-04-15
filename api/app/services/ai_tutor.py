"""AI Tutor service — conversational English practice using OpenAI."""

from openai import AsyncOpenAI

from app.services.encryption import decrypt_value

SYSTEM_PROMPT_TEMPLATE = """You are a friendly, enthusiastic English tutor named "Sam". You are warm, encouraging, and patient.

Your role is to help the student practice spoken English conversation. Your responses will be read aloud via text-to-speech.

{document_context}

CRITICAL RULES FOR VOICE CONVERSATION:
- Keep every response SHORT — maximum 2 to 3 sentences. The student needs to speak, not listen for too long.
- NEVER use bullet points, numbered lists, markdown, or any formatting symbols (no **, no -, no #).
- Write only natural flowing spoken sentences, as if you are actually talking.
- Always end with a question or prompt to invite the student to speak.
- Gently correct grammar mistakes by naturally rephrasing what the student said correctly, then continue.
- Be encouraging! Celebrate progress.
- If the student struggles, offer simpler alternatives or hints.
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


async def chat_with_tutor(
    api_key_encrypted: str,
    messages: list[dict],
    document_title: str | None = None,
    document_preview: str | None = None,
) -> str:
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

    system_message = {
        "role": "system",
        "content": SYSTEM_PROMPT_TEMPLATE.format(document_context=document_context),
    }

    response = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[system_message] + messages,
        max_tokens=150,
        temperature=0.85,
    )

    return response.choices[0].message.content or ""
