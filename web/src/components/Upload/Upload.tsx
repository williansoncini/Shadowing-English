import { useCallback, useRef, useState } from "react";
import { uploadFile, uploadText } from "../../api/client";
import type { Document } from "../../types";

interface Props {
  onUploaded: (doc: Document) => void;
}

export default function Upload({ onUploaded }: Props) {
  const [mode, setMode] = useState<"file" | "text">("file");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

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

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <div className="flex gap-4 mb-4">
        <button
          onClick={() => setMode("file")}
          className={`text-sm font-medium px-3 py-1.5 rounded-lg transition ${
            mode === "file" ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          Upload PDF
        </button>
        <button
          onClick={() => setMode("text")}
          className={`text-sm font-medium px-3 py-1.5 rounded-lg transition ${
            mode === "text" ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          Paste Text
        </button>
      </div>

      <input
        type="text"
        placeholder="Document title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="w-full mb-4 px-4 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
      />

      {mode === "file" ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => fileRef.current?.click()}
          className={`border-2 border-dashed rounded-lg p-10 text-center cursor-pointer transition ${
            dragging ? "border-gray-400 bg-gray-50" : "border-gray-200 hover:border-gray-300"
          }`}
        >
          <p className="text-sm text-gray-500">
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
      ) : (
        <>
          <textarea
            placeholder="Paste your English text here..."
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            className="w-full mb-4 px-4 py-3 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300 resize-none"
          />
          <button
            onClick={handleText}
            disabled={loading || !title.trim() || !text.trim()}
            className="px-5 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-lg hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            {loading ? "Saving..." : "Save Document"}
          </button>
        </>
      )}

      {error && <p className="mt-3 text-sm text-red-500">{error}</p>}
    </div>
  );
}
