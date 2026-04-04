import { useCallback, useEffect, useRef, useState } from "react";
import type { Segment } from "../../types";
import {
  getSegments,
  translateBatch,
  textToSpeech,
  getTrainingSession,
  updateTrainingSession,
} from "../../api/client";
import { LANGUAGES } from "../../types";
import WordPopover from "../WordPopover/WordPopover";

const BATCH_SIZE = 20;

interface Props {
  documentId: string;
  displayCount: number;
  targetLanguage: string;
  segmentPause: number;
}

/** A single display token. Each token = one word in the original text,
 *  but may share a phrase (groupIndex) with adjacent tokens (phrasal verb). */
type FlatWord = {
  word: string;
  phrase: string;
  translation: string;
  groupIndex: number;
  isLastInGroup: boolean;
};

type ParseResult =
  | { mode: "words"; flatWords: FlatWord[] }
  | { mode: "sentence"; words: string[]; sentenceTranslation: string };

/** Try to extract and parse a JSON array from a string that may be wrapped in markdown or extra text. */
function tryParseJsonArray(raw: string): [string, string][] | null {
  let cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();

  try {
    let parsed = JSON.parse(cleaned);
    if (typeof parsed === "string") parsed = JSON.parse(parsed);
    if (Array.isArray(parsed) && parsed.length > 0 && Array.isArray(parsed[0])) {
      return parsed;
    }
  } catch {}

  const m = cleaned.match(/\[\s*\[.*\]\s*\]/s);
  if (m) {
    try {
      const parsed = JSON.parse(m[0]);
      if (Array.isArray(parsed) && parsed.length > 0 && Array.isArray(parsed[0])) {
        return parsed;
      }
    } catch {}
  }

  return null;
}

/** Parse translation into flat words, expanding multi-word phrases (phrasal verbs) into groups. */
function parseWordPairs(originalText: string, translatedText: string | undefined): ParseResult {
  const engWords = originalText.split(/\s+/).filter(Boolean);

  if (!translatedText) {
    const flatWords: FlatWord[] = engWords.map((w, i) => ({
      word: w,
      phrase: w,
      translation: "...",
      groupIndex: i,
      isLastInGroup: true,
    }));
    return { mode: "words", flatWords };
  }

  const parsed = tryParseJsonArray(translatedText);
  if (parsed) {
    const flatWords: FlatWord[] = [];
    let groupIndex = 0;

    for (const [enPhrase, translation] of parsed) {
      const phraseWords = (enPhrase || "").split(/\s+/).filter(Boolean);
      if (phraseWords.length === 0) continue;

      for (let wi = 0; wi < phraseWords.length; wi++) {
        flatWords.push({
          word: phraseWords[wi],
          phrase: enPhrase,
          translation: translation || enPhrase || "",
          groupIndex,
          isLastInGroup: wi === phraseWords.length - 1,
        });
      }
      groupIndex++;
    }

    const diff = Math.abs(flatWords.length - engWords.length);
    if (diff > Math.max(3, engWords.length * 0.3)) {
      return { mode: "sentence", words: engWords, sentenceTranslation: translatedText };
    }

    if (flatWords.length < engWords.length) {
      for (let i = flatWords.length; i < engWords.length; i++) {
        flatWords.push({
          word: engWords[i],
          phrase: engWords[i],
          translation: "",
          groupIndex: groupIndex++,
          isLastInGroup: true,
        });
      }
    }

    return { mode: "words", flatWords };
  }

  return { mode: "sentence", words: engWords, sentenceTranslation: translatedText };
}

/** Compute cumulative character boundaries for proportional word timing */
function buildWordTimings(words: string[], duration: number) {
  const totalChars = words.reduce((sum, w) => sum + w.length, 0);
  if (totalChars === 0) return [];
  let cumulative = 0;
  return words.map((w) => {
    const start = (cumulative / totalChars) * duration;
    cumulative += w.length;
    const end = (cumulative / totalChars) * duration;
    return { start, end };
  });
}

export default function Training({ documentId, segmentPause }: Props) {
  const [segments, setSegments] = useState<Segment[]>([]);
  const [total, setTotal] = useState(0);
  const [loadCursor, setLoadCursor] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [language, setLanguage] = useState("pt-BR");
  const [playing, setPlaying] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [activeWordIndex, setActiveWordIndex] = useState(-1);
  const [loading, setLoading] = useState(true);
  const [resumeIndex, setResumeIndex] = useState(0);
  const [error, setError] = useState("");
  const [popover, setPopover] = useState<{ word: string; x: number; y: number } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const segmentRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Mirrors of state for use inside async closures without stale captures
  const segmentsRef = useRef<Segment[]>([]);
  const loadCursorRef = useRef(0);
  const totalRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const languageRef = useRef("pt-BR");
  const resumeIndexRef = useRef(0);

  useEffect(() => { segmentsRef.current = segments; }, [segments]);
  useEffect(() => { loadCursorRef.current = loadCursor; }, [loadCursor]);
  useEffect(() => { totalRef.current = total; }, [total]);
  useEffect(() => { loadingMoreRef.current = loadingMore; }, [loadingMore]);
  useEffect(() => { resumeIndexRef.current = resumeIndex; }, [resumeIndex]);

  const sessionLoadedRef = useRef(false);

  // ───── helpers ─────────────────────────────────────────────────────────────

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const clearTtsCache = () => {
    ttsCacheRef.current.forEach((url) => URL.revokeObjectURL(url));
    ttsCacheRef.current.clear();
  };

  const prefetchTts = (segs: Segment[], index: number) => {
    if (index >= segs.length) return;
    const seg = segs[index];
    const key = String(seg.id);
    if (ttsCacheRef.current.has(key)) return;
    textToSpeech(seg.original_text)
      .then((blob) => {
        if (!ttsCacheRef.current.has(key)) {
          ttsCacheRef.current.set(key, URL.createObjectURL(blob));
        }
      })
      .catch(() => {});
  };

  const saveProgress = async (idx: number) => {
    const pos = segmentsRef.current[idx]?.position ?? 0;
    try { await updateTrainingSession(documentId, pos); } catch {}
  };

  /** Translate any segments in segs that don't yet have a translation for lang. */
  const batchTranslateNew = (segs: Segment[], lang: string) => {
    const untranslatedIds = segs
      .filter((seg) => !seg.translations.some((t) => t.language_code === lang))
      .map((seg) => seg.id);
    if (untranslatedIds.length === 0) return;

    // API allows max 50 per request — chunk if needed
    const chunks: number[][] = [];
    for (let i = 0; i < untranslatedIds.length; i += 50) {
      chunks.push(untranslatedIds.slice(i, i + 50));
    }

    chunks.forEach((chunk) => {
      translateBatch(chunk, lang)
        .then((results) => {
          setSegments((prev) =>
            prev.map((s) => {
              const tr = results.find((r) => r.segment_id === s.id);
              if (!tr) return s;
              if (s.translations.some((t) => t.language_code === tr.language_code)) return s;
              return {
                ...s,
                translations: [
                  ...s.translations,
                  { id: 0, language_code: tr.language_code, translated_text: tr.translated_text },
                ],
              };
            })
          );
        })
        .catch(() => {});
    });
  };

  // ───── load logic ───────────────────────────────────────────────────────────

  const loadMore = useCallback(async (): Promise<void> => {
    const cursor = loadCursorRef.current;
    const tot = totalRef.current;
    const lang = languageRef.current;
    if (cursor >= tot || loadingMoreRef.current) return;

    setLoadingMore(true);
    loadingMoreRef.current = true;
    try {
      const data = await getSegments(documentId, cursor, BATCH_SIZE, lang);
      const newSegs = data.segments;
      const existingIds = new Set(segmentsRef.current.map((s) => s.id));
      const unique = newSegs.filter((s) => !existingIds.has(s.id));

      const merged = [...segmentsRef.current, ...unique];
      segmentsRef.current = merged;
      setSegments(merged);

      const newCursor = cursor + newSegs.length;
      loadCursorRef.current = newCursor;
      setLoadCursor(newCursor);

      batchTranslateNew(unique, lang);
    } finally {
      setLoadingMore(false);
      loadingMoreRef.current = false;
    }
  }, [documentId]);

  const loadMoreRef = useRef(loadMore);
  useEffect(() => { loadMoreRef.current = loadMore; }, [loadMore]);

  const loadInitial = useCallback(
    async (sessionPos: number, lang: string) => {
      setLoading(true);
      clearTtsCache();
      segmentRefs.current.clear();
      const startOffset = Math.max(0, sessionPos - 3);
      try {
        const data = await getSegments(documentId, startOffset, BATCH_SIZE, lang);
        const segs = data.segments;
        segmentsRef.current = segs;
        setSegments(segs);
        setTotal(data.total);
        totalRef.current = data.total;
        const newCursor = startOffset + segs.length;
        loadCursorRef.current = newCursor;
        setLoadCursor(newCursor);

        const resumeIdx = Math.max(0, Math.min(sessionPos - startOffset, segs.length - 1));
        resumeIndexRef.current = resumeIdx;
        setResumeIndex(resumeIdx);

        batchTranslateNew(segs, lang);
        prefetchTts(segs, resumeIdx);
        prefetchTts(segs, resumeIdx + 1);
      } finally {
        setLoading(false);
      }
    },
    [documentId]
  );

  // Initial load — restore from training session
  useEffect(() => {
    getTrainingSession(documentId).then((session) => {
      const lang = languageRef.current;
      sessionLoadedRef.current = true;
      loadInitial(session.last_segment_position, lang);
    });
  }, [documentId, loadInitial]);

  // Language change — reload from current resume position with new language
  useEffect(() => {
    if (!sessionLoadedRef.current) return;
    languageRef.current = language;
    const currentPos = segmentsRef.current[resumeIndexRef.current]?.position ?? 0;
    setSegments([]);
    segmentsRef.current = [];
    loadInitial(currentPos, language);
  }, [language, loadInitial]);

  // IntersectionObserver — trigger load more when sentinel div becomes visible
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) loadMoreRef.current();
      },
      { rootMargin: "300px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loading]); // re-attach after initial load renders the sentinel

  useEffect(() => {
    return () => {
      clearTimer();
      clearTtsCache();
    };
  }, []);

  // ───── playback ─────────────────────────────────────────────────────────────

  const stopPlayback = () => {
    const savedIdx = activeIndex >= 0 ? activeIndex : resumeIndex;
    abortRef.current = true;
    setPlaying(false);
    clearTimer();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setActiveIndex(-1);
    setActiveWordIndex(-1);
    setResumeIndex(savedIdx);
    resumeIndexRef.current = savedIdx;
    saveProgress(savedIdx);
  };

  const getTtsUrl = async (seg: Segment): Promise<string> => {
    const key = String(seg.id);
    const cached = ttsCacheRef.current.get(key);
    if (cached) return cached;
    const blob = await textToSpeech(seg.original_text);
    const url = URL.createObjectURL(blob);
    ttsCacheRef.current.set(key, url);
    return url;
  };

  const playAll = async () => {
    if (playing) { stopPlayback(); return; }

    setPlaying(true);
    setError("");
    abortRef.current = false;

    let i = resumeIndexRef.current;

    while (true) {
      // If we've run out of loaded segments, try to load more
      if (i >= segmentsRef.current.length) {
        if (loadCursorRef.current < totalRef.current) {
          await loadMoreRef.current();
          if (i >= segmentsRef.current.length) break; // nothing new after load
        } else {
          break; // end of document
        }
      }

      if (abortRef.current) break;

      const seg = segmentsRef.current[i];
      setActiveIndex(i);
      setActiveWordIndex(-1);
      setResumeIndex(i);
      resumeIndexRef.current = i;

      const el = segmentRefs.current.get(i);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });

      // Pre-fetch the next segment
      prefetchTts(segmentsRef.current, i + 1);

      try {
        const url = await getTtsUrl(seg);
        if (abortRef.current) break;

        const audio = new Audio(url);
        audioRef.current = audio;
        const engWords = seg.original_text.split(/\s+/).filter(Boolean);

        await new Promise<void>((resolve, reject) => {
          audio.onloadedmetadata = () => {
            const dur = audio.duration;
            const engTimings = buildWordTimings(engWords, dur);

            clearTimer();
            timerRef.current = window.setInterval(() => {
              const ct = audio.currentTime;
              let ewi = engTimings.findIndex((t) => ct >= t.start && ct < t.end);
              if (ewi === -1 && ct >= dur && engTimings.length > 0) ewi = engTimings.length - 1;
              setActiveWordIndex(ewi);
            }, 50);

            audio.play().catch(reject);
          };
          audio.onended = () => {
            clearTimer();
            setActiveWordIndex(engWords.length - 1);
            resolve();
          };
          audio.onerror = () => {
            clearTimer();
            reject(new Error("Audio playback failed"));
          };
          audio.load();
        });

        if (abortRef.current) break;

        // Configurable pause between segments
        if (segmentPause > 0) {
          await new Promise((r) => setTimeout(r, segmentPause * 1000));
        }
      } catch (e: any) {
        clearTimer();
        setError(e?.message || "TTS playback failed");
        break;
      }

      i++;
    }

    setPlaying(false);
    setActiveIndex(-1);
    setActiveWordIndex(-1);
    clearTimer();
    audioRef.current = null;

    if (!abortRef.current) {
      setResumeIndex(0);
      resumeIndexRef.current = 0;
      saveProgress(0);
    }
  };

  const goToStart = () => {
    if (playing) return;
    setResumeIndex(0);
    resumeIndexRef.current = 0;
    saveProgress(0);
    const el = segmentRefs.current.get(0);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // ───── word click ────────────────────────────────────────────────────────────

  const handleWordClick = (e: React.MouseEvent, phrase: string) => {
    e.stopPropagation();
    const clean = phrase.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "");
    if (!clean) return;
    setPopover({ word: clean, x: e.clientX, y: e.clientY });
  };

  // ───── render segment ────────────────────────────────────────────────────────

  const renderSegment = (seg: Segment, idx: number) => {
    const translation = seg.translations.find((t) => t.language_code === language);
    const result = parseWordPairs(seg.original_text, translation?.translated_text);
    const isActive = idx === activeIndex;

    type PhraseGroup = { words: string[]; phrase: string; translation: string; firstFlatIdx: number; lastFlatIdx: number };
    const phraseGroups: PhraseGroup[] = [];
    if (result.mode === "words") {
      const gMap = new Map<number, PhraseGroup>();
      result.flatWords.forEach((fw, wi) => {
        if (!gMap.has(fw.groupIndex)) {
          gMap.set(fw.groupIndex, { words: [], phrase: fw.phrase, translation: fw.translation, firstFlatIdx: wi, lastFlatIdx: wi });
        }
        const g = gMap.get(fw.groupIndex)!;
        g.words.push(fw.word);
        g.lastFlatIdx = wi;
      });
      phraseGroups.push(...gMap.values());
    }

    return (
      <div
        key={seg.id}
        ref={(el) => {
          if (el) segmentRefs.current.set(idx, el);
          else segmentRefs.current.delete(idx);
        }}
        onClick={() => {
          if (!playing) {
            setResumeIndex(idx);
            resumeIndexRef.current = idx;
          }
        }}
        className={`relative rounded-2xl px-6 py-6 transition-all duration-500 ${
          isActive
            ? "bg-blue-50 ring-1 ring-blue-200 cursor-default"
            : playing
            ? "opacity-30 cursor-default"
            : idx === resumeIndex
            ? "bg-white shadow-sm ring-1 ring-blue-300 cursor-pointer"
            : "bg-white shadow-sm hover:shadow-md cursor-pointer"
        }`}
      >
        {!playing && idx === resumeIndex && (
          <span className="absolute top-3 right-4 text-xs text-blue-400 font-medium select-none pointer-events-none">
            ▶ resume
          </span>
        )}
        <div className="flex flex-wrap gap-x-6 gap-y-5 items-start">
          {result.mode === "words"
            ? phraseGroups.map((group, gi) => {
                const isActiveGroup = isActive && activeWordIndex >= group.firstFlatIdx && activeWordIndex <= group.lastFlatIdx;
                const isPastGroup = isActive && activeWordIndex >= 0 && activeWordIndex > group.lastFlatIdx;
                return (
                  <div key={gi} className="flex flex-col items-center gap-1 cursor-pointer" onClick={(e) => handleWordClick(e, group.phrase)}>
                    <span className={`text-xl md:text-2xl font-semibold text-center leading-tight rounded px-1 transition-colors duration-150 ${
                      isActiveGroup ? "bg-blue-500 text-white" : isPastGroup ? "text-gray-300" : "text-[#1a1a1a] hover:text-blue-600"
                    }`}>{group.words.join(" ")}</span>
                    <span className={`text-sm md:text-base text-center leading-tight transition-colors duration-150 ${
                      isActiveGroup ? "text-blue-500 font-medium" : isPastGroup ? "text-gray-300" : "text-[#9ca3af]"
                    }`}>{group.translation}</span>
                  </div>
                );
              })
            : result.words.map((word, wi) => {
                const isActiveWord = isActive && wi === activeWordIndex;
                const isPast = isActive && wi < activeWordIndex;
                return (
                  <div key={wi} className="flex flex-col items-center gap-1 cursor-pointer" onClick={(e) => handleWordClick(e, word)}>
                    <span className={`text-xl md:text-2xl font-semibold text-center leading-tight rounded px-1 transition-colors duration-150 ${
                      isActiveWord ? "bg-blue-500 text-white" : isPast ? "text-gray-300" : "text-[#1a1a1a] hover:text-blue-600"
                    }`}>{word}</span>
                  </div>
                );
              })}
        </div>
        {result.mode === "sentence" && result.sentenceTranslation && (
          <p className={`mt-4 text-base md:text-lg leading-relaxed transition-colors duration-150 ${isActive ? "text-blue-500" : "text-[#9ca3af]"}`}>
            {result.sentenceTranslation}
          </p>
        )}
      </div>
    );
  };

  // ───── JSX ───────────────────────────────────────────────────────────────────

  const hasMore = loadCursor < total;
  const activePos = activeIndex >= 0 ? (segmentsRef.current[activeIndex]?.position ?? 0) + 1 : null;

  return (
    <div>
      {error && (
        <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError("")} className="text-red-400 hover:text-red-600 ml-4">✕</button>
        </div>
      )}

      {/* Sticky controls bar */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-gray-100 -mx-6 px-6 py-4 mb-6 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={playAll}
            className={`px-6 py-3 text-base font-semibold rounded-full transition ${
              playing ? "bg-red-500 text-white hover:bg-red-600" : "bg-gray-900 text-white hover:bg-gray-800"
            }`}
          >
            {playing ? "⏹ Stop" : "▶ Play"}
          </button>
          <button
            onClick={goToStart}
            disabled={playing || resumeIndex === 0}
            title="Go back to the start"
            className="px-4 py-3 text-base border border-gray-200 rounded-full hover:bg-gray-50 disabled:opacity-30 transition"
          >
            ↑ Start
          </button>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-400">
            {activePos != null
              ? `Segment ${activePos} / ${total}`
              : `${segments.length} / ${total} loaded`}
          </span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="text-sm border border-gray-200 rounded-full px-4 py-2 focus:outline-none focus:ring-2 focus:ring-gray-300"
          >
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
        </div>
      </div>

      {/* Segments list */}
      {loading ? (
        <div className="text-center py-20 text-gray-400 text-lg">Loading segments...</div>
      ) : (
        <>
          <div className="space-y-8">
            {segments.map((seg, idx) => renderSegment(seg, idx))}
          </div>

          {/* Infinite scroll sentinel */}
          <div ref={sentinelRef} className="py-8 flex justify-center">
            {loadingMore && (
              <span className="text-sm text-gray-400">Loading more...</span>
            )}
            {!hasMore && segments.length > 0 && (
              <span className="text-sm text-gray-300">— End of document —</span>
            )}
          </div>
        </>
      )}

      {popover && (
        <WordPopover word={popover.word} position={{ x: popover.x, y: popover.y }} onClose={() => setPopover(null)} />
      )}
    </div>
  );
}
