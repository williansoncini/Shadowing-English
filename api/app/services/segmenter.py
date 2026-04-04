import re

MAX_WORDS_PER_SEGMENT = 30


def segment_by_paragraphs(text: str) -> list[str]:
    paragraphs = re.split(r"\n\s*\n", text)
    result = []
    for p in paragraphs:
        cleaned = p.strip()
        if cleaned:
            result.append(cleaned)
    return result


def segment_by_sentences(text: str) -> list[str]:
    sentences = re.split(r"(?<=[.!?])\s+", text)
    result = []
    for s in sentences:
        cleaned = s.strip()
        if cleaned:
            result.append(cleaned)
    return result


def _split_long_segment(text: str) -> list[str]:
    """Split a segment that's too long into sentences, then merge short ones."""
    sentences = re.split(r"(?<=[.!?])\s+", text)
    result = []
    current: list[str] = []
    current_words = 0

    for sentence in sentences:
        s = sentence.strip()
        if not s:
            continue
        word_count = len(s.split())
        if current_words + word_count > MAX_WORDS_PER_SEGMENT and current:
            result.append(" ".join(current))
            current = [s]
            current_words = word_count
        else:
            current.append(s)
            current_words += word_count

    if current:
        result.append(" ".join(current))
    return result


def segment_text(text: str, mode: str = "paragraphs") -> list[str]:
    if mode == "sentences":
        raw = segment_by_sentences(text)
    else:
        raw = segment_by_paragraphs(text)

    # Split any segments that are too long into sentence-based chunks
    result = []
    for seg in raw:
        if len(seg.split()) > MAX_WORDS_PER_SEGMENT:
            result.extend(_split_long_segment(seg))
        else:
            result.append(seg)
    return result
