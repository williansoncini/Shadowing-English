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

const GHOST_COUNT = 2; // how many segments to show as context above/below

interface Props {
  documentId: string;
  displayCount: number;
  targetLanguage: string;
  ttsVoice: string;
  ttsSpeedMode: "slow" | "normal" | "fast";
}


/** A single display token. Each token = one word in the original text,
 *  but may share a phrase (groupIndex) with adjacent tokens (phrasal verb). */
type FlatWord = {
  /** The single word as it appears in original_text (for timing/display) */
  word: string;
  /** The full phrase this word belongs to, e.g. "looking for" (sent to TTS on click) */
  phrase: string;
  /** Translation of the whole phrase */
  translation: string;
  /** Index of the phrase group this word belongs to */
  groupIndex: number;
  /** True only for the last word in the group (show translation label here) */
  isLastInGroup: boolean;
};

type ParseResult =
  | { mode: "words"; flatWords: FlatWord[] }
  | { mode: "sentence"; words: string[]; sentenceTranslation: string };

/** Try to extract and parse a JSON array from a string that may be wrapped in markdown or extra text. */
function tryParseJsonArray(raw: string): [string, string][] | null {
  // Strip markdown code block markers
  let cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();

  // Try direct parse
  try {
    let parsed = JSON.parse(cleaned);
    // Handle double-encoded strings
    if (typeof parsed === "string") parsed = JSON.parse(parsed);
    if (Array.isArray(parsed) && parsed.length > 0 && Array.isArray(parsed[0])) {
      return parsed;
    }
  } catch {}

  // Try extracting the outermost [...] via regex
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
    // No translation yet — each word is its own group, placeholder translation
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
    // Build FlatWord list from pairs, expanding multi-word EN phrases
    const flatWords: FlatWord[] = [];
    let groupIndex = 0;
    // Track which original words we've consumed to detect alignment issues
    let originalWordsCursor = 0;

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
        originalWordsCursor++;
      }
      groupIndex++;
    }

    // Safety check: if word count is a wild mismatch, fall back to 1:1 no-translation sentence mode
    const diff = Math.abs(flatWords.length - engWords.length);
    if (diff > Math.max(3, engWords.length * 0.3)) {
      return { mode: "sentence", words: engWords, sentenceTranslation: translatedText };
    }

    // If there are extra original words not covered (truncated pairs), append them ungrouped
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

  // Fallback: show English words clickable, full translation as sentence below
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

export default function Training({ documentId, displayCount, targetLanguage, ttsVoice, ttsSpeedMode }: Props) {
  const [segments, setSegments] = useState<Segment[]>([]);
  const [prevSegments, setPrevSegments] = useState<Segment[]>([]);
  const [nextSegments, setNextSegments] = useState<Segment[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [language, setLanguage] = useState(targetLanguage);
  const [playing, setPlaying] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [activeWordIndex, setActiveWordIndex] = useState(-1);
  const [loading, setLoading] = useState(true);
  const [isAnimating, setIsAnimating] = useState(false);
  const [resumeIndex, setResumeIndex] = useState(0);
  const [error, setError] = useState("");
  const [popover, setPopover] = useState<{ word: string; x: number; y: number } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const segmentRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const reelRef = useRef<HTMLDivElement | null>(null);
  const currentSectionRef = useRef<HTMLDivElement | null>(null);
  // Always points to the latest playAll — used to restart playback after auto-advance
  const playAllRef = useRef<() => void>(() => {});
  // Prevents language effect from triggering an extra load before session restores
  const sessionLoadedRef = useRef(false);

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

  /** Prefetch TTS for a segment by index (fire-and-forget, keyed by stable segment ID) */
  const prefetchTts = (segs: Segment[], index: number) => {
    if (index >= segs.length) return;
    const seg = segs[index];
    const cacheKey = String(seg.id);
    if (ttsCacheRef.current.has(cacheKey)) return;
    textToSpeech(seg.original_text, ttsVoice, ttsSpeedMode)
      .then((blob) => {
        if (!ttsCacheRef.current.has(cacheKey)) {
          ttsCacheRef.current.set(cacheKey, URL.createObjectURL(blob));
        }
      })
      .catch(() => {});
  };

  const loadSegments = useCallback(
    async (off: number) => {
      setLoading(true);
      try {
        // Fetch current page + ghost context pages in parallel
        const prevOff = Math.max(0, off - displayCount);
        const [data, prevData, nextData] = await Promise.all([
          getSegments(documentId, off, displayCount, language),
          off > 0
            ? getSegments(documentId, prevOff, displayCount, language).then((d) => {
                // Only show last GHOST_COUNT segments from prev page
                const all = d.segments;
                return { segments: all.slice(Math.max(0, all.length - GHOST_COUNT)) };
              })
            : Promise.resolve({ segments: [] }),
          getSegments(documentId, off + displayCount, GHOST_COUNT, language).catch(() => ({ segments: [] })),
        ]);

        setSegments(data.segments);
        setTotal(data.total);
        setOffset(off);
        setPrevSegments(prevData.segments);
        setNextSegments(data.total > off + displayCount ? nextData.segments : []);
        setLoading(false);

        // Eagerly prefetch TTS for first 2 segments in parallel
        prefetchTts(data.segments, 0);
        prefetchTts(data.segments, 1);

        // Batch translate untranslated segments (non-blocking)
        const allSegs = [...prevData.segments, ...data.segments, ...nextData.segments];
        const untranslatedIds = allSegs
          .filter((seg) => !seg.translations.some((t) => t.language_code === language))
          .map((seg) => seg.id);
        if (untranslatedIds.length > 0) {
          translateBatch(untranslatedIds, language)
            .then((results) => {
              const applyTranslations = (prev: Segment[]): Segment[] =>
                prev.map((s) => {
                  const tr = results.find((r) => r.segment_id === s.id);
                  if (!tr) return s;
                  return {
                    ...s,
                    translations: [
                      ...s.translations,
                      { id: 0, language_code: tr.language_code, translated_text: tr.translated_text },
                    ],
                  };
                });
              setSegments(applyTranslations);
              setPrevSegments(applyTranslations);
              setNextSegments(applyTranslations);
            })
            .catch(() => {});
        }
      } catch {
        setLoading(false);
      }
    },
    [documentId, displayCount, language]
  );

  useEffect(() => {
    getTrainingSession(documentId).then((session) => {
      const pos = session.last_segment_position;
      const startOffset = Math.floor(pos / displayCount) * displayCount;
      const startResumeIdx = Math.max(0, pos - startOffset);
      setResumeIndex(startResumeIdx);
      sessionLoadedRef.current = true;
      loadSegments(startOffset);
    });
  }, [documentId, displayCount]);

  useEffect(() => {
    if (!sessionLoadedRef.current) return;
    loadSegments(offset);
  }, [language]);

  useEffect(() => {
    return () => {
      clearTimer();
      clearTtsCache();
    };
  }, []);

  const saveProgress = async (pageOffset: number, resumeIdx = 0) => {
    try { await updateTrainingSession(documentId, pageOffset + resumeIdx); } catch {}
  };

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
    saveProgress(offset, savedIdx);
  };

  const animateAndNavigate = useCallback(
    async (direction: "next" | "prev", newOff: number, andPlay = false) => {
      if (isAnimating) return;
      if (playing) stopPlayback();
      setIsAnimating(true);

      const reel = reelRef.current;
      const current = currentSectionRef.current;
      if (reel && current) {
        const currentHeight = current.offsetHeight;
        const slideBy = direction === "next" ? -currentHeight : currentHeight;
        reel.style.transition = "transform 480ms cubic-bezier(0.4, 0, 0.2, 1)";
        reel.style.transform = `translateY(${slideBy}px)`;
        await new Promise((r) => setTimeout(r, 480));
        // Snap back instantly before swapping content
        reel.style.transition = "none";
        reel.style.transform = "translateY(0)";
      }

      await loadSegments(newOff);
      setResumeIndex(0);
      saveProgress(newOff, 0);

      // Re-enable transition after DOM settles, then optionally restart playback
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (reelRef.current) {
            reelRef.current.style.transition = "transform 480ms cubic-bezier(0.4, 0, 0.2, 1)";
          }
          setIsAnimating(false);
          if (andPlay && !abortRef.current) {
            // playAllRef.current always points to the latest playAll with fresh segments
            playAllRef.current();
          }
        });
      });
    },
    [isAnimating, playing, loadSegments]
  );

  const goNext = useCallback(() => {
    const next = offset + displayCount;
    if (next < total) animateAndNavigate("next", next);
  }, [offset, displayCount, total, animateAndNavigate]);

  const goPrev = useCallback(() => {
    const prev = Math.max(0, offset - displayCount);
    if (offset > 0) animateAndNavigate("prev", prev);
  }, [offset, displayCount, animateAndNavigate]);

  const getTtsUrl = async (seg: Segment): Promise<string> => {
    const cacheKey = String(seg.id);
    const cached = ttsCacheRef.current.get(cacheKey);
    if (cached) return cached;
    const blob = await textToSpeech(seg.original_text, ttsVoice, ttsSpeedMode);
    const url = URL.createObjectURL(blob);
    ttsCacheRef.current.set(cacheKey, url);
    return url;
  };

  const playAll = async () => {
    if (playing) { stopPlayback(); return; }

    setPlaying(true);
    setError("");
    abortRef.current = false;

    for (let i = resumeIndex; i < segments.length; i++) {
      if (abortRef.current) break;
      setActiveIndex(i);
      setActiveWordIndex(-1);
      setResumeIndex(i); // track live position so Stop saves progress correctly

      const el = segmentRefs.current.get(i);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });

      try {
        const url = await getTtsUrl(segments[i]);
        if (abortRef.current) break;

        // Prefetch next segment within this page
        prefetchTts(segments, i + 1);
        // When nearing end of page, pre-fetch the entire next page in background
        if (i >= segments.length - 2) {
          nextSegments.forEach((_, ni) => prefetchTts(nextSegments, ni));
        }

        const audio = new Audio(url);
        audioRef.current = audio;

        const engWords = segments[i].original_text.split(/\s+/).filter(Boolean);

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
      } catch (e: any) {
        clearTimer();
        setError(e?.message || "TTS playback failed");
        break;
      }
    }

    setPlaying(false);
    setActiveIndex(-1);
    setActiveWordIndex(-1);
    clearTimer();
    audioRef.current = null;

    // Auto-advance to next page and continue playing
    if (!abortRef.current && offset + displayCount < total) {
      await new Promise((r) => setTimeout(r, 600));
      if (!abortRef.current) {
        const newOff = offset + displayCount;
        animateAndNavigate("next", newOff, /* andPlay= */ true);
      }
    } else if (!abortRef.current) {
      // Reached end of document — reset resume to start of page
      setResumeIndex(0);
      saveProgress(offset, 0);
    }
  };

  // Keep playAllRef current so animateAndNavigate can call the latest playAll
  playAllRef.current = playAll;

  const handleWordClick = (e: React.MouseEvent, phrase: string) => {
    e.stopPropagation();
    // Strip leading/trailing punctuation but keep spaces (for phrasal verbs like "looking for")
    const clean = phrase.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "");
    if (!clean) return;
    setPopover({ word: clean, x: e.clientX, y: e.clientY });
  };

  /** Render a ghost (context) segment — simplified, no interaction */
  const renderGhostSegment = (seg: Segment) => {
    const translation = seg.translations.find((t) => t.language_code === language);
    const result = parseWordPairs(seg.original_text, translation?.translated_text);
    type PhraseGroup = { words: string[]; translation: string };
    const phraseGroups: PhraseGroup[] = [];
    if (result.mode === "words") {
      const gMap = new Map<number, PhraseGroup>();
      result.flatWords.forEach((fw) => {
        if (!gMap.has(fw.groupIndex)) gMap.set(fw.groupIndex, { words: [], translation: fw.translation });
        gMap.get(fw.groupIndex)!.words.push(fw.word);
      });
      phraseGroups.push(...gMap.values());
    }
    return (
      <div key={seg.id} className="rounded-2xl px-6 py-6 bg-white shadow-sm">
        <div className="flex flex-wrap gap-x-6 gap-y-5 items-start">
          {result.mode === "words"
            ? phraseGroups.map((group, gi) => (
                <div key={gi} className="flex flex-col items-center gap-1">
                  <span className="text-xl md:text-2xl font-semibold text-[#1a1a1a] text-center leading-tight">
                    {group.words.join(" ")}
                  </span>
                  <span className="text-sm md:text-base text-[#9ca3af] text-center leading-tight">
                    {group.translation}
                  </span>
                </div>
              ))
            : result.words.map((word, wi) => (
                <span key={wi} className="text-xl md:text-2xl font-semibold text-[#1a1a1a] leading-tight">
                  {word}
                </span>
              ))}
        </div>
        {result.mode === "sentence" && result.sentenceTranslation && (
          <p className="mt-4 text-base md:text-lg text-[#9ca3af] leading-relaxed">{result.sentenceTranslation}</p>
        )}
      </div>
    );
  };

  /** Render an active-page segment with full interactivity and playback highlighting */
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
        onClick={() => { if (!playing) setResumeIndex(idx); }}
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
        {/* Resume position indicator — shows which segment playback will start from */}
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

  return (
    <div>
      {error && (
        <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError("")} className="text-red-400 hover:text-red-600 ml-4">✕</button>
        </div>
      )}

      {/* Controls — sticky so they remain accessible while scrolling */}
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
          <button onClick={goPrev} disabled={offset === 0 || playing || isAnimating}
            className="px-4 py-3 text-base border border-gray-200 rounded-full hover:bg-gray-50 disabled:opacity-30 transition">←</button>
          <button onClick={goNext} disabled={offset + displayCount >= total || playing || isAnimating}
            className="px-4 py-3 text-base border border-gray-200 rounded-full hover:bg-gray-50 disabled:opacity-30 transition">→</button>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-400">
            {offset + 1}–{Math.min(offset + displayCount, total)} of {total}
          </span>
          <select value={language} onChange={(e) => setLanguage(e.target.value)}
            className="text-sm border border-gray-200 rounded-full px-4 py-2 focus:outline-none focus:ring-2 focus:ring-gray-300">
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
        </div>
      </div>

      {/* Reel viewport — mask fades top/bottom edges for scroll-window feel */}
      {loading ? (
        <div className="text-center py-20 text-gray-400 text-lg">Loading segments...</div>
      ) : (
        <div
          className="overflow-hidden"
          style={{
            WebkitMaskImage:
              prevSegments.length > 0 && nextSegments.length > 0
                ? "linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)"
                : prevSegments.length > 0
                ? "linear-gradient(to bottom, transparent 0%, black 14%, black 100%)"
                : nextSegments.length > 0
                ? "linear-gradient(to bottom, black 0%, black 86%, transparent 100%)"
                : "none",
            maskImage:
              prevSegments.length > 0 && nextSegments.length > 0
                ? "linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)"
                : prevSegments.length > 0
                ? "linear-gradient(to bottom, transparent 0%, black 14%, black 100%)"
                : nextSegments.length > 0
                ? "linear-gradient(to bottom, black 0%, black 86%, transparent 100%)"
                : "none",
          }}
        >
          {/* Reel — translates vertically during navigation animation */}
          <div ref={reelRef}>
            {/* Ghost: last segments of previous page */}
            {prevSegments.length > 0 && (
              <div className="space-y-8 mb-8 opacity-30 pointer-events-none select-none">
                {prevSegments.map(renderGhostSegment)}
              </div>
            )}

            {/* Current page — full interactivity */}
            <div ref={currentSectionRef} className="space-y-8">
              {segments.map((seg, idx) => renderSegment(seg, idx))}
            </div>

            {/* Ghost: first segments of next page */}
            {nextSegments.length > 0 && (
              <div className="space-y-8 mt-8 opacity-30 pointer-events-none select-none">
                {nextSegments.map(renderGhostSegment)}
              </div>
            )}
          </div>
        </div>
      )}

      {popover && (
        <WordPopover
          word={popover.word}
          voice={ttsVoice}
          speedMode={ttsSpeedMode}
          position={{ x: popover.x, y: popover.y }}
          onClose={() => setPopover(null)}
        />
      )}
    </div>
  );
}

