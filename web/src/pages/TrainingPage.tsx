import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import Training from "../components/Training/Training";
import { getDocument, getSettings } from "../api/client";

export default function TrainingPage() {
  const { id } = useParams<{ id: string }>();
  const [title, setTitle] = useState("");
  const [displayCount, setDisplayCount] = useState(5);
  const [targetLanguage, setTargetLanguage] = useState("pt-BR");
  const [ttsVoice, setTtsVoice] = useState("alloy");
  const [ttsSpeedMode, setTtsSpeedMode] = useState<"slow" | "normal" | "fast">("normal");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    Promise.all([getDocument(id), getSettings()])
      .then(([doc, settings]) => {
        setTitle(doc.title);
        setDisplayCount(settings.display_count);
        setTargetLanguage(settings.target_language);
        setTtsVoice(settings.tts_voice);
        setTtsSpeedMode((settings.tts_speed_mode as "slow" | "normal" | "fast") || "normal");
        setReady(true);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  if (error) {
    return (
      <div className="text-center py-16">
        <p className="text-red-500">{error}</p>
        <Link to="/" className="text-sm text-gray-500 hover:text-gray-700 mt-4 inline-block">
          ← Back to documents
        </Link>
      </div>
    );
  }

  if (!ready || !id) {
    return <div className="text-center py-16 text-gray-400">Loading...</div>;
  }

  return (
    <div>
      <div className="flex items-center gap-4 mb-6">
        <Link to="/" className="text-gray-400 hover:text-gray-600 transition">
          ←
        </Link>
        <h1 className="text-xl font-bold text-gray-900">{title}</h1>
      </div>
      <Training
        documentId={id}
        displayCount={displayCount}
        targetLanguage={targetLanguage}
        ttsVoice={ttsVoice}
        ttsSpeedMode={ttsSpeedMode}
      />
    </div>
  );
}
