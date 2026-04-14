import { useEffect, useRef, useState } from "react";
import { wordToSpeech, translateWord } from "../../api/client";

interface Props {
  word: string;
  context: string;
  language: string;
  voice: string;
  speed: number;
  position: { x: number; y: number };
  onClose: () => void;
}

interface WordTranslation {
  contextual: string;
  alternatives: string[];
}

export default function WordPopover({ word, context, language, voice, speed, position, onClose }: Props) {
  const [audioLoading, setAudioLoading] = useState(false);
  const [translation, setTranslation] = useState<WordTranslation | null>(null);
  const [translationLoading, setTranslationLoading] = useState(true);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [onClose]);

  // Auto-play on mount — cancelled flag prevents double-play in React StrictMode
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const blob = await wordToSpeech(word, voice, speed);
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.play();
        audio.onended = () => URL.revokeObjectURL(url);
      } catch {
        // silently fail
      }
    };
    run();
    return () => { cancelled = true; };
  }, []);

  // Fetch translations on mount
  useEffect(() => {
    let cancelled = false;
    setTranslationLoading(true);
    translateWord(word, context, language)
      .then((result: { phrase: string; contextual: string; alternatives: string[] }) => {
        if (!cancelled) setTranslation(result);
      })
      .catch(() => {
        if (!cancelled) setTranslation(null);
      })
      .finally(() => {
        if (!cancelled) setTranslationLoading(false);
      });
    return () => { cancelled = true; };
  }, [word, context, language]);

  const playWord = async () => {
    if (audioLoading) return;
    setAudioLoading(true);
    try {
      const blob = await wordToSpeech(word, voice, speed);
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.play();
      audio.onended = () => URL.revokeObjectURL(url);
    } catch {
      // silently fail
    } finally {
      setAudioLoading(false);
    }
  };

  // Clamp popover to viewport
  const popoverWidth = 220;
  const left = Math.min(position.x, window.innerWidth - popoverWidth - 12);
  const top = position.y + 12;

  return (
    <div
      ref={ref}
      className="fixed z-50 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl overflow-hidden"
      style={{ left, top, width: popoverWidth }}
    >
      {/* Header */}
      <div className="px-4 pt-3 pb-2 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
        <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">{word}</span>
        <button
          onClick={playWord}
          disabled={audioLoading}
          className="text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition text-base leading-none"
          title="Listen"
        >
          {audioLoading ? "…" : "🔊"}
        </button>
      </div>

      {/* Translation options */}
      <div className="p-2 space-y-1">
        {translationLoading ? (
          <>
            {[0, 1, 2].map((i) => (
              <div key={i} className={`h-9 rounded-lg bg-gray-100 dark:bg-gray-800 animate-pulse ${i === 0 ? "opacity-100" : "opacity-60"}`} />
            ))}
          </>
        ) : translation ? (
          <>
            {/* Contextual (correct) translation */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800/60">
              <span className="text-green-600 dark:text-green-400 text-xs font-bold flex-shrink-0">✓</span>
              <span className="text-sm font-medium text-green-800 dark:text-green-300">{translation.contextual}</span>
            </div>
            {/* Alternative translations */}
            {translation.alternatives.filter(
              (alt: string) => alt.toLowerCase().trim() !== translation.contextual.toLowerCase().trim()
            ).map((alt: string, i: number) => (
              <div key={i} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                <span className="text-gray-300 dark:text-gray-600 text-xs font-bold flex-shrink-0">◦</span>
                <span className="text-sm text-gray-600 dark:text-gray-400">{alt}</span>
              </div>
            ))}
          </>
        ) : (
          <div className="px-3 py-2 text-xs text-gray-400 dark:text-gray-600 text-center">No translation available</div>
        )}
      </div>
    </div>
  );
}
