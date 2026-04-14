import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import Training from "../components/Training/Training";
import { getDocument, getSettings } from "../api/client";

export default function TrainingPage() {
  const { id } = useParams<{ id: string }>();
  const [title, setTitle] = useState("");
  const [targetLanguage, setTargetLanguage] = useState("pt-BR");
  const [ttsVoice, setTtsVoice] = useState("alloy");
  const [ttsSpeed, setTtsSpeed] = useState(1.0);
  const [elevenlabsActive, setElevenlabsActive] = useState(false);
  const [elevenlabsVoiceId, setElevenlabsVoiceId] = useState("21m00Tcm4TlvDq8ikWAM");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    Promise.all([getDocument(id), getSettings()])
      .then(([doc, settings]) => {
        setTitle(doc.title);
        setTargetLanguage(settings.target_language);
        setTtsVoice(settings.tts_voice);
        setTtsSpeed(settings.tts_speed ?? 1.0);
        setElevenlabsActive(settings.elevenlabs_api_key_set);
        setElevenlabsVoiceId(settings.elevenlabs_voice_id || "21m00Tcm4TlvDq8ikWAM");
        setReady(true);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  if (error) {
    return (
      <div className="text-center py-16">
        <p className="text-red-500">{error}</p>
        <Link to="/" className="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 mt-4 inline-block">
          ← Back to documents
        </Link>
      </div>
    );
  }

  if (!ready || !id) {
    return <div className="text-center py-16 text-gray-400 dark:text-gray-600">Loading...</div>;
  }

  return (
    <div>
      <div className="flex items-center gap-4 mb-6">
        <Link to="/" className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition">
          ←
        </Link>
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">{title}</h1>
      </div>
      <Training
        documentId={id}
        targetLanguage={targetLanguage}
        ttsVoice={ttsVoice}
        ttsSpeed={ttsSpeed}
        elevenlabsActive={elevenlabsActive}
        elevenlabsVoiceId={elevenlabsVoiceId}
      />
    </div>
  );
}
