import { useCallback, useRef, useState } from "react";
import { generateContent, uploadFile, uploadText } from "../../api/client";
import type { Document } from "../../types";
import { DIFFICULTIES, SUGGESTED_TOPICS, WORD_COUNTS } from "../../types";

interface Props {
  onUploaded: (doc: Document) => void;
}

export default function Upload({ onUploaded }: Props) {
  const [mode, setMode] = useState<"generate" | "file" | "text">("generate");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // AI Generate state
  const [topic, setTopic] = useState("");
  const [wordCount, setWordCount] = useState<number | null>(1000);
  const [difficulty, setDifficulty] = useState("intermediate");

  const handleFile = useCallback(
    async (file: File) => {
      setLoading(true);
      setError("");
      try {
        const doc = await uploadFile(file, title || undefined);
        onUploaded(doc);
        setTitle("");
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    },
    [title, onUploaded]
  );

  const handleText = async () => {
    if (!title.trim() || !text.trim()) return;
    setLoading(true);
    setError("");
    try {
      const doc = await uploadText(title, text);
      onUploaded(doc);
      setTitle("");
      setText("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate = async () => {
    setLoading(true);
    setError("");
    try {
      const doc = await generateContent({
        topic: topic.trim() || null,
        word_count: wordCount,
        difficulty,
      });
      onUploaded(doc);
      setTopic("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRandom = async () => {
    setTopic("");
    setWordCount(null);
    setLoading(true);
    setError("");
    try {
      const doc = await generateContent({
        topic: null,
        word_count: null,
        difficulty,
      });
      onUploaded(doc);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const tabs = [
    { key: "generate" as const, label: "AI Generate", primary: true },
    { key: "file" as const, label: "Upload PDF", primary: false },
    { key: "text" as const, label: "Paste Text", primary: false },
  ];

  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-6">
      {/* Tabs */}
      <div className="flex gap-2 mb-6">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => { setMode(tab.key); setError(""); }}
            className={`text-sm font-medium px-4 py-2 rounded-lg transition ${
              mode === tab.key
                ? tab.primary
                  ? "bg-indigo-600 text-white"
                  : "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                : tab.primary
                  ? "bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
                  : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
            }`}
          >
            {tab.key === "generate" && "✨ "}{tab.label}
          </button>
        ))}
      </div>

      {/* AI Generate Mode */}
      {mode === "generate" && (
        <div>
          {/* Topic Input */}
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
              What do you want to read about?
            </label>
            <input
              type="text"
              placeholder='e.g. "The science behind black holes", "How ancient Egyptians built the pyramids"...'
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full px-4 py-2.5 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
              disabled={loading}
            />
          </div>

          {/* Suggested Topics */}
          <div className="mb-5">
            <p className="text-xs text-gray-400 dark:text-gray-600 mb-2">Suggested topics:</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_TOPICS.map((t) => (
                <button
                  key={t}
                  onClick={() => setTopic(t)}
                  disabled={loading}
                  className={`text-xs px-3 py-1.5 rounded-full border transition ${
                    topic === t
                      ? "bg-indigo-50 border-indigo-300 text-indigo-700"
                      : "bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Word Count */}
          <div className="mb-5">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
              Word count
            </label>
            <div className="flex gap-2">
              {WORD_COUNTS.map((wc) => (
                <button
                  key={wc.value}
                  onClick={() => setWordCount(wc.value)}
                  disabled={loading}
                  className={`text-sm px-4 py-2 rounded-lg border transition ${
                    wordCount === wc.value
                      ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900 border-gray-900 dark:border-white"
                      : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                  }`}
                >
                  {wc.label}
                </button>
              ))}
            </div>
          </div>

          {/* Difficulty */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
              Difficulty level
            </label>
            <div className="grid grid-cols-3 gap-2">
              {DIFFICULTIES.map((d) => (
                <button
                  key={d.value}
                  onClick={() => setDifficulty(d.value)}
                  disabled={loading}
                  className={`text-left px-3 py-2.5 rounded-lg border transition ${
                    difficulty === d.value
                      ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900 border-gray-900 dark:border-white"
                      : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                  }`}
                >
                  <span className="text-sm font-medium block">{d.label}</span>
                  <span className={`text-xs ${difficulty === d.value ? "text-gray-300 dark:text-gray-600" : "text-gray-400 dark:text-gray-500"}`}>
                    {d.description}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-3">
            <button
              onClick={handleGenerate}
              disabled={loading}
              className="flex-1 px-5 py-2.5 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Generating content...
                </span>
              ) : (
                "✨ Generate"
              )}
            </button>
            <button
              onClick={handleRandom}
              disabled={loading}
              className="px-5 py-2.5 bg-amber-500 text-white text-sm font-medium rounded-lg hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed transition"
              title="Random topic and length — surprise me!"
            >
              🎲 Random
            </button>
          </div>

          {loading && (
            <p className="mt-3 text-xs text-gray-400 dark:text-gray-600">
              This may take a few seconds depending on the word count...
            </p>
          )}
        </div>
      )}

      {/* PDF Upload Mode */}
      {mode === "file" && (
        <div>
          <input
            type="text"
            placeholder="Document title (optional)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full mb-4 px-4 py-2.5 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
          />
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => fileRef.current?.click()}
            className={`border-2 border-dashed rounded-lg p-10 text-center cursor-pointer transition ${
              dragging ? "border-gray-400 bg-gray-50 dark:bg-gray-800" : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
            }`}
          >
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {loading ? "Uploading..." : "Drop a PDF here or click to select"}
            </p>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
              }}
            />
          </div>
        </div>
      )}

      {/* Text Paste Mode */}
      {mode === "text" && (
        <div>
          <input
            type="text"
            placeholder="Document title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full mb-4 px-4 py-2.5 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
          />
          <textarea
            placeholder="Paste your English text here..."
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            className="w-full mb-4 px-4 py-3 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300 resize-none"
          />
          <button
            onClick={handleText}
            disabled={loading || !title.trim() || !text.trim()}
            className="px-5 py-2.5 bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-sm font-medium rounded-lg hover:bg-gray-800 dark:hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            {loading ? "Saving..." : "Save Document"}
          </button>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-red-500">{error}</p>}
    </div>
  );
}
