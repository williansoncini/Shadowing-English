import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import Training from "../components/Training/Training";
import Conversation from "../components/Conversation/Conversation";
import { getDocument, getSettings } from "../api/client";

type Tab = "shadowing" | "conversation";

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
  const [activeTab, setActiveTab] = useState<Tab>("shadowing");

  useEffect(() => {
    if (!id) return;
    const saved = localStorage.getItem(`training:active-tab:${id}`);
    if (saved === "shadowing" || saved === "conversation") {
      setActiveTab(saved);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    localStorage.setItem(`training:active-tab:${id}`, activeTab);
  }, [id, activeTab]);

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

  const tabs: { id: Tab; label: string; description: string }[] = [
    { id: "shadowing", label: "🎧 Shadowing", description: "Listen & repeat" },
    { id: "conversation", label: "💬 Conversation", description: "Talk with AI tutor" },
  ];

  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <Link to="/" className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition">
          ←
        </Link>
        <h1 className="text-xl font-bold text-gray-900 dark:text-white truncate">{title}</h1>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 bg-gray-100 dark:bg-gray-800 rounded-xl p-1 w-fit">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-5 py-2.5 rounded-lg text-sm font-medium transition-all ${
              activeTab === tab.id
                ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
            }`}
          >
            <span>{tab.label}</span>
            <span className="hidden sm:inline ml-1.5 text-xs font-normal opacity-60">
              — {tab.description}
            </span>
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "shadowing" && (
        <Training
          documentId={id}
          targetLanguage={targetLanguage}
          ttsVoice={ttsVoice}
          ttsSpeed={ttsSpeed}
          elevenlabsActive={elevenlabsActive}
          elevenlabsVoiceId={elevenlabsVoiceId}
        />
      )}

      {activeTab === "conversation" && (
        <div className="bg-gray-50 dark:bg-gray-900 rounded-2xl p-6 border border-gray-200 dark:border-gray-800 min-h-[600px] flex flex-col">
          <Conversation documentId={id} documentTitle={title} ttsVoice={ttsVoice} ttsSpeed={ttsSpeed} />
        </div>
      )}
    </div>
  );
}
