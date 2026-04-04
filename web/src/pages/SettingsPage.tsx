import { useEffect, useState } from "react";
import { getSettings, updateSettings } from "../api/client";
import type { UserSettings } from "../types";
import { LANGUAGES, VOICES } from "../types";

export default function SettingsPage() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    getSettings().then(setSettings);
  }, []);

  const save = async (patch: Record<string, any>) => {
    setSaving(true);
    setMessage("");
    try {
      const updated = await updateSettings(patch);
      setSettings(updated);
      setMessage("Saved!");
      setTimeout(() => setMessage(""), 2000);
    } catch (e: any) {
      setMessage(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return <div className="text-center py-16 text-gray-400">Loading...</div>;
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold text-gray-900 mb-8">Settings</h1>

      <div className="space-y-8">
        {/* API Key */}
        <section className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">OpenAI API Key</h2>
          <div className="flex gap-3">
            <input
              type="password"
              placeholder={settings.openai_api_key_set ? "••••••••••••••••" : "sk-..."}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="flex-1 px-4 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
            />
            <button
              onClick={() => {
                if (apiKey) save({ openai_api_key: apiKey });
              }}
              disabled={!apiKey || saving}
              className="px-5 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-lg hover:bg-gray-800 disabled:opacity-40 transition"
            >
              Save Key
            </button>
          </div>
          {settings.openai_api_key_set && (
            <p className="text-xs text-green-600 mt-2">API key is configured</p>
          )}
        </section>

        {/* TTS */}
        <section className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Text-to-Speech</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Voice</label>
              <select
                value={settings.tts_voice}
                onChange={(e) => save({ tts_voice: e.target.value })}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
              >
                {VOICES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">
                Speed: {settings.tts_speed}x
              </label>
              <input
                type="range"
                min="0.25"
                max="4"
                step="0.25"
                value={settings.tts_speed}
                onChange={(e) => save({ tts_speed: parseFloat(e.target.value) })}
                className="w-full mt-1"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">
                Pause between segments: {settings.segment_pause}s
              </label>
              <input
                type="range"
                min="0"
                max="3"
                step="0.25"
                value={settings.segment_pause}
                onChange={(e) => save({ segment_pause: parseFloat(e.target.value) })}
                className="w-full mt-1"
              />
              <div className="flex justify-between text-xs text-gray-400 mt-1">
                <span>No pause</span>
                <span>3s</span>
              </div>
            </div>
            <div className="flex flex-col justify-between">
              <label className="text-xs text-gray-500 mb-1 block">Expressive Reading</label>
              <div className="flex items-start gap-3">
                <button
                  role="switch"
                  aria-checked={settings.tts_expressive}
                  onClick={() => save({ tts_expressive: !settings.tts_expressive })}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-gray-400 focus:ring-offset-2 ${
                    settings.tts_expressive ? "bg-gray-900" : "bg-gray-200"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow ring-0 transition-transform duration-200 ${
                      settings.tts_expressive ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
                <span className="text-xs text-gray-500 leading-tight">
                  Uses AI to adapt tone (curious, joyful, empathetic) based on each sentence
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Display */}
        <section className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Display</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Mode</label>
              <select
                value={settings.display_mode}
                onChange={(e) => save({ display_mode: e.target.value })}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
              >
                <option value="paragraphs">Paragraphs</option>
                <option value="words">Words</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Items per page</label>
              <input
                type="number"
                min="1"
                max="50"
                value={settings.display_count}
                onChange={(e) => save({ display_count: parseInt(e.target.value) || 5 })}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
              />
            </div>
          </div>
        </section>

        {/* Language */}
        <section className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Translation</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Default language</label>
              <select
                value={settings.target_language}
                onChange={(e) => save({ target_language: e.target.value })}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Provider</label>
              <select
                value={settings.translation_provider}
                onChange={(e) => save({ translation_provider: e.target.value })}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
              >
                <option value="openai">OpenAI (GPT-4o-mini)</option>
              </select>
            </div>
          </div>
        </section>
      </div>

      {message && (
        <p className={`mt-4 text-sm ${message === "Saved!" ? "text-green-600" : "text-red-500"}`}>
          {message}
        </p>
      )}
    </div>
  );
}
