import { useCallback, useEffect, useRef, useState } from "react";
import type { Segment } from "../../types";
import {
  getAllSegments,
  translateBatch,
  textToSpeech,
  getTrainingSession,
  updateTrainingSession,
  updateSettings,
  getElevenLabsVoices,
} from "../../api/client";
import { LANGUAGES, VOICES, ELEVENLABS_VOICES } from "../../types";
import WordPopover from "../WordPopover/WordPopover";

interface Props {
  documentId: string;
  targetLanguage: string;
  ttsVoice: string;
  ttsSpeed: number;
  elevenlabsActive: boolean;
  elevenlabsVoiceId: string;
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

function tryParseJsonArray(raw: string): [string, string][] | null {
  let cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    let parsed = JSON.parse(cleaned);
    if (typeof parsed === "string") parsed = JSON.parse(parsed);
    if (Array.isArray(parsed) && parsed.length > 0 && Array.isArray(parsed[0])) return parsed;
  } catch {}
  const m = cleaned.match(/\[\s*\[.*\]\s*\]/s);
  if (m) {
    try {
      const parsed = JSON.parse(m[0]);
      if (Array.isArray(parsed) && parsed.length > 0 && Array.isArray(parsed[0])) return parsed;
    } catch {}
  }
  return null;
}

function parseWordPairs(originalText: string, translatedText: string | undefined): ParseResult {
  const engWords = originalText.split(/\s+/).filter(Boolean);
  if (!translatedText) {
    const flatWords: FlatWord[] = engWords.map((w, i) => ({
      word: w, phrase: w, translation: "...", groupIndex: i, isLastInGroup: true,
    }));
    return { mode: "words", flatWords };
  }
  const parsed = tryParseJsonArray(translatedText);
  if (parsed) {
    const flatWords: FlatWord[] = [];
    let groupIndex = 0;
    let originalWordsCursor = 0;
    for (const [enPhrase, translation] of parsed) {
      const phraseWords = (enPhrase || "").split(/\s+/).filter(Boolean);
      if (phraseWords.length === 0) continue;
      for (let wi = 0; wi < phraseWords.length; wi++) {
        flatWords.push({
          word: phraseWords[wi], phrase: enPhrase, translation: translation || enPhrase || "",
          groupIndex, isLastInGroup: wi === phraseWords.length - 1,
        });
        originalWordsCursor++;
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
          word: engWords[i], phrase: engWords[i], translation: "", groupIndex: groupIndex++, isLastInGroup: true,
        });
      }
    }
    return { mode: "words", flatWords };
  }
  return { mode: "sentence", words: engWords, sentenceTranslation: translatedText };
}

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

export default function Training({ documentId, targetLanguage, ttsVoice, ttsSpeed, elevenlabsActive, elevenlabsVoiceId }: Props) {
  const [segments, setSegments] = useState<Segment[]>([]);
  const [total, setTotal] = useState(0);
  const [language, setLanguage] = useState(targetLanguage);
  const [playing, setPlaying] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [activeWordIndex, setActiveWordIndex] = useState(-1);
  const [loading, setLoading] = useState(true);
  const [resumeIndex, setResumeIndex] = useState(0);
  const [error, setError] = useState("");
  const [popover, setPopover] = useState<{ word: string; x: number; y: number } | null>(null);
  const [progressHover, setProgressHover] = useState<number | null>(null);
  const [voice, setVoice] = useState(elevenlabsActive ? elevenlabsVoiceId : ttsVoice);
  const [speed, setSpeed] = useState(ttsSpeed);
  const [speedDraft, setSpeedDraft] = useState(ttsSpeed);
  const [showSettings, setShowSettings] = useState(false);
  const [elVoices, setElVoices] = useState<{ id: string; name: string; gender: string; accent: string }[] | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const segmentRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const playingRef = useRef(false);
  const voiceRef = useRef(elevenlabsActive ? elevenlabsVoiceId : ttsVoice);
  const speedRef = useRef(ttsSpeed);

  // Track which segment IDs already have a translation request in-flight or completed for current language
  const translatedIdsRef = useRef<Set<string>>(new Set());
  // Debounce timer for batch translation
  const translateTimerRef = useRef<number | null>(null);
  const translateQueueRef = useRef<Set<number>>(new Set());

  const clearTimer = () => {
    if (timerRef.current !== null) { clearInterval(timerRef.current); timerRef.current = null; }
  };

  const clearTtsCache = () => {
    ttsCacheRef.current.forEach((url) => URL.revokeObjectURL(url));
    ttsCacheRef.current.clear();
  };

  useEffect(() => { voiceRef.current = voice; }, [voice]);
  useEffect(() => { speedRef.current = speed; }, [speed]);

  useEffect(() => { clearTtsCache(); }, [voice, speed]);

  // Fetch dynamic ElevenLabs voices
  useEffect(() => {
    if (!elevenlabsActive) return;
    getElevenLabsVoices()
      .then((voices) => setElVoices(voices))
      .catch(() => setElVoices(null));
  }, [elevenlabsActive]);

  const handleVoiceChange = (newVoice: string) => {
    setVoice(newVoice);
    if (elevenlabsActive) {
      updateSettings({ elevenlabs_voice_id: newVoice }).catch(() => {});
    } else {
      updateSettings({ tts_voice: newVoice }).catch(() => {});
    }
  };

  const handleSpeedCommit = (newSpeed: number) => {
    setSpeed(newSpeed);
    updateSettings({ tts_speed: newSpeed }).catch(() => {});
  };

  const prefetchTts = (segs: Segment[], index: number) => {
    if (index >= segs.length) return;
    const seg = segs[index];
    const cacheKey = String(seg.id);
    if (ttsCacheRef.current.has(cacheKey)) return;
    textToSpeech(seg.original_text, voiceRef.current, speedRef.current)
      .then((blob) => {
        if (!ttsCacheRef.current.has(cacheKey)) {
          ttsCacheRef.current.set(cacheKey, URL.createObjectURL(blob));
        }
      })
      .catch(() => {});
  };

  // ---------- Lazy translation via IntersectionObserver ----------

  const flushTranslateQueue = useCallback(() => {
    const queue = Array.from(translateQueueRef.current);
    translateQueueRef.current.clear();
    if (queue.length === 0) return;

    // Batch in groups of 20
    for (let i = 0; i < queue.length; i += 20) {
      const batch = queue.slice(i, i + 20);
      translateBatch(batch, language)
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
    }
  }, [language]);

  const queueTranslation = useCallback(
    (segmentId: number) => {
      const key = `${segmentId}:${language}`;
      if (translatedIdsRef.current.has(key)) return;
      translatedIdsRef.current.add(key);
      translateQueueRef.current.add(segmentId);

      if (translateTimerRef.current !== null) clearTimeout(translateTimerRef.current);
      translateTimerRef.current = window.setTimeout(flushTranslateQueue, 300);
    },
    [language, flushTranslateQueue]
  );

  // Set up IntersectionObserver to trigger lazy translation
  useEffect(() => {
    if (segments.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const idx = Number(entry.target.getAttribute("data-seg-index"));
          if (isNaN(idx)) return;
          const seg = segments[idx];
          if (!seg) return;
          if (!seg.translations.some((t) => t.language_code === language)) {
            queueTranslation(seg.id);
          }
        });
      },
      { rootMargin: "200px 0px" }
    );

    segmentRefs.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [segments, language, queueTranslation]);

  // ---------- Load all segments on mount ----------

  useEffect(() => {
    setLoading(true);
    Promise.all([
      getAllSegments(documentId),
      getTrainingSession(documentId),
    ])
      .then(([data, session]) => {
        setSegments(data.segments);
        setTotal(data.total);
        const pos = Math.min(session.last_segment_position, data.segments.length - 1);
        setResumeIndex(Math.max(0, pos));
        setLoading(false);

        // Prefetch TTS for the resume segment and next
        prefetchTts(data.segments, pos);
        prefetchTts(data.segments, pos + 1);

        // Auto-scroll to saved position after DOM renders
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const el = segmentRefs.current.get(Math.max(0, pos));
            if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
          });
        });
      })
      .catch((e) => {
        setError(e.message);
        setLoading(false);
      });
  }, [documentId]);

  // When language changes, reset translation tracking so visible segments get re-translated
  useEffect(() => {
    translatedIdsRef.current.clear();
    translateQueueRef.current.clear();
    segments.forEach((seg) => {
      if (seg.translations.some((t) => t.language_code === language)) {
        translatedIdsRef.current.add(`${seg.id}:${language}`);
      }
    });
  }, [language]);

  useEffect(() => {
    return () => { clearTimer(); clearTtsCache(); };
  }, []);

  // ---------- Keyboard shortcuts ----------

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === "Space") {
        e.preventDefault();
        if (playingRef.current) {
          stopPlayback();
        } else {
          playAll();
        }
      } else if (e.code === "Escape") {
        if (playingRef.current) { e.preventDefault(); stopPlayback(); }
      } else if (e.code === "ArrowDown" && !playingRef.current) {
        e.preventDefault();
        setResumeIndex((prev) => {
          const next = Math.min(prev + 1, segments.length - 1);
          const el = segmentRefs.current.get(next);
          if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
          return next;
        });
      } else if (e.code === "ArrowUp" && !playingRef.current) {
        e.preventDefault();
        setResumeIndex((prev) => {
          const next = Math.max(prev - 1, 0);
          const el = segmentRefs.current.get(next);
          if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
          return next;
        });
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [segments.length]);

  // ---------- Progress & playback ----------

  const saveProgress = async (position: number) => {
    try { await updateTrainingSession(documentId, position); } catch {}
  };

  const stopPlayback = () => {
    const savedIdx = activeIndex >= 0 ? activeIndex : resumeIndex;
    abortRef.current = true;
    setPlaying(false);
    playingRef.current = false;
    clearTimer();
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    setActiveIndex(-1);
    setActiveWordIndex(-1);
    setResumeIndex(savedIdx);
    saveProgress(savedIdx);
  };

  const getTtsUrl = async (seg: Segment): Promise<string> => {
    const cacheKey = String(seg.id);
    const cached = ttsCacheRef.current.get(cacheKey);
    if (cached) return cached;
    const blob = await textToSpeech(seg.original_text, voiceRef.current, speedRef.current);
    const url = URL.createObjectURL(blob);
    ttsCacheRef.current.set(cacheKey, url);
    return url;
  };

  const playAll = async () => {
    if (playing) { stopPlayback(); return; }

    setPlaying(true);
    playingRef.current = true;
    setError("");
    abortRef.current = false;

    for (let i = resumeIndex; i < segments.length; i++) {
      if (abortRef.current) break;
      setActiveIndex(i);
      setActiveWordIndex(-1);
      setResumeIndex(i);

      const el = segmentRefs.current.get(i);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });

      try {
        const url = await getTtsUrl(segments[i]);
        if (abortRef.current) break;

        prefetchTts(segments, i + 1);
        if (i + 2 < segments.length) prefetchTts(segments, i + 2);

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
          audio.onended = () => { clearTimer(); setActiveWordIndex(engWords.length - 1); resolve(); };
          audio.onerror = () => { clearTimer(); reject(new Error("Audio playback failed")); };
          audio.load();
        });
      } catch (e: any) {
        clearTimer();
        setError(e?.message || "TTS playback failed");
        break;
      }
    }

    setPlaying(false);
    playingRef.current = false;
    setActiveIndex(-1);
    setActiveWordIndex(-1);
    clearTimer();
    audioRef.current = null;

    if (!abortRef.current) {
      setResumeIndex(0);
      saveProgress(0);
    }
  };

  const handleWordClick = (e: React.MouseEvent, phrase: string) => {
    e.stopPropagation();
    const clean = phrase.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "");
    if (!clean) return;
    setPopover({ word: clean, x: e.clientX, y: e.clientY });
  };

  const handleSegmentClick = (idx: number) => {
    if (!playing) {
      setResumeIndex(idx);
      saveProgress(idx);
    }
  };

  const handleProgressBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (playing || total === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetIdx = Math.round(fraction * (total - 1));
    setResumeIndex(targetIdx);
    saveProgress(targetIdx);
    const el = segmentRefs.current.get(targetIdx);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleProgressBarHover = (e: React.MouseEvent<HTMLDivElement>) => {
    if (total === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setProgressHover(Math.round(fraction * (total - 1)));
  };

  // ---------- Segment rendering ----------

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
        data-seg-index={idx}
        ref={(el) => { if (el) segmentRefs.current.set(idx, el); else segmentRefs.current.delete(idx); }}
        onClick={() => handleSegmentClick(idx)}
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
        {/* Segment position indicator */}
        <span className="absolute top-3 left-4 text-xs text-gray-300 font-mono select-none pointer-events-none">
          {idx + 1}/{total}
        </span>

        {/* Resume position indicator */}
        {!playing && idx === resumeIndex && (
          <span className="absolute top-3 right-4 text-xs text-blue-400 font-medium select-none pointer-events-none">
            ▶ resume
          </span>
        )}

        <div className="flex flex-wrap gap-x-6 gap-y-5 items-start mt-4">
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

  // ---------- Render ----------

  const progressFraction = total > 1 ? resumeIndex / (total - 1) : 0;
  const activeSegmentLabel = playing && activeIndex >= 0
    ? `Playing ${activeIndex + 1} / ${total}`
    : `Segment ${resumeIndex + 1} / ${total}`;

  return (
    <div>
      {error && (
        <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError("")} className="text-red-400 hover:text-red-600 ml-4">✕</button>
        </div>
      )}

      {/* Sticky controls */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-gray-100 -mx-6 px-6 pt-4 pb-2 mb-6">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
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
              onClick={() => setShowSettings((s) => !s)}
              className={`w-10 h-10 flex items-center justify-center rounded-full border transition ${
                showSettings ? "bg-gray-100 border-gray-300" : "border-gray-200 hover:bg-gray-50"
              }`}
              title="TTS Settings"
            >
              ⚙️
            </button>
            <span className="text-sm text-gray-500 font-medium tabular-nums">{activeSegmentLabel}</span>
          </div>
          <div className="flex items-center gap-3">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="text-sm border border-gray-200 rounded-full px-4 py-2 focus:outline-none focus:ring-2 focus:ring-gray-300"
            >
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </div>
        </div>

        {showSettings && (
          <div className="flex items-center gap-6 mb-3 px-3 py-2.5 bg-gray-50 rounded-xl">
            <label className="flex items-center gap-2 text-sm text-gray-600">
              Voice
              <select
                value={voice}
                onChange={(e) => handleVoiceChange(e.target.value)}
                className="text-sm border border-gray-200 rounded-full px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-gray-300"
              >
                {elevenlabsActive
                  ? (elVoices || ELEVENLABS_VOICES.map((v) => ({ id: v.id, name: v.name, gender: "", accent: "" }))).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}{v.gender || v.accent ? ` (${[v.gender, v.accent].filter(Boolean).join(", ")})` : ""}
                      </option>
                    ))
                  : VOICES.map((v) => <option key={v} value={v}>{v.charAt(0).toUpperCase() + v.slice(1)}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-600">
              Speed
              <input
                type="range"
                min={0.5}
                max={1.5}
                step={0.05}
                value={speedDraft}
                onChange={(e) => setSpeedDraft(Number(e.target.value))}
                onPointerUp={() => handleSpeedCommit(speedDraft)}
                className="w-28 accent-gray-700"
              />
              <span className="text-xs tabular-nums w-10 text-center">{speedDraft.toFixed(2)}×</span>
            </label>
          </div>
        )}

        {/* Clickable progress bar */}
        <div
          className="relative h-2 bg-gray-100 rounded-full cursor-pointer group"
          onClick={handleProgressBarClick}
          onMouseMove={handleProgressBarHover}
          onMouseLeave={() => setProgressHover(null)}
          title={progressHover !== null ? `Segment ${progressHover + 1} / ${total}` : undefined}
        >
          <div
            className="absolute top-0 left-0 h-full bg-blue-400 rounded-full transition-all duration-300"
            style={{ width: `${progressFraction * 100}%` }}
          />
          {progressHover !== null && total > 1 && (
            <div
              className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-blue-300 rounded-full opacity-60 pointer-events-none"
              style={{ left: `${(progressHover / (total - 1)) * 100}%`, transform: "translate(-50%, -50%)" }}
            />
          )}
          {total > 1 && (
            <div
              className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 bg-blue-500 rounded-full shadow-sm border-2 border-white transition-all duration-300 pointer-events-none"
              style={{ left: `${progressFraction * 100}%`, transform: "translate(-50%, -50%)" }}
            />
          )}
        </div>

        {/* Keyboard shortcuts hint */}
        <div className="mt-1.5 text-xs text-gray-300 select-none">
          <span className="hidden md:inline">Space: play/pause · Esc: stop · ↑↓: navigate segments</span>
        </div>
      </div>

      {/* Segments list — continuous scroll */}
      {loading ? (
        <div className="text-center py-20 text-gray-400 text-lg">Loading segments...</div>
      ) : segments.length === 0 ? (
        <div className="text-center py-20 text-gray-400 text-lg">No segments found.</div>
      ) : (
        <div className="space-y-6">
          {segments.map((seg, idx) => renderSegment(seg, idx))}
        </div>
      )}

      {popover && (
        <WordPopover
          word={popover.word}
          voice={voice}
          speed={speed}
          position={{ x: popover.x, y: popover.y }}
          onClose={() => setPopover(null)}
        />
      )}
    </div>
  );
}
