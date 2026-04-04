import { useEffect, useRef, useState } from "react";
import { wordToSpeech } from "../../api/client";

interface Props {
  word: string;
  voice: string;
  speedMode: "slow" | "normal" | "fast";
  position: { x: number; y: number };
  onClose: () => void;
}

export default function WordPopover({ word, voice, speedMode, position, onClose }: Props) {
  const [loading, setLoading] = useState(false);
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

  useEffect(() => {
    playWord();
  }, []);

  const playWord = async () => {
    setLoading(true);
    try {
      const blob = await wordToSpeech(word, voice, speedMode);
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.play();
      audio.onended = () => URL.revokeObjectURL(url);
    } catch {
      // silently fail
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      ref={ref}
      className="fixed z-50 bg-white border border-gray-200 rounded-lg shadow-lg px-4 py-3 min-w-[120px]"
      style={{ left: position.x, top: position.y + 8 }}
    >
      <p className="text-sm font-semibold text-gray-900 mb-2">{word}</p>
      <button
        onClick={playWord}
        disabled={loading}
        className="text-xs text-gray-500 hover:text-gray-900 transition flex items-center gap-1"
      >
        {loading ? "Playing..." : "🔊 Listen"}
      </button>
    </div>
  );
}
