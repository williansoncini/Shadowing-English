import { useEffect, useRef, useState } from "react";
import { getSettings, updateSettings, getElevenLabsVoices } from "../api/client";
import type { UserSettings } from "../types";
import { ELEVENLABS_VOICES, LANGUAGES, VOICES } from "../types";

type ElevenLabsVoice = { id: string; name: string; category: string; gender: string; accent: string };

export default function SettingsPage() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [openaiKey, setOpenaiKey] = useState("");
  const [elevenKey, setElevenKey] = useState("");
  const [speedDraft, setSpeedDraft] = useState<number>(1.0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [elVoices, setElVoices] = useState<ElevenLabsVoice[] | null>(null);
  const [elVoicesLoading, setElVoicesLoading] = useState(false);
  const speedSaved = useRef(true);

  useEffect(() => {
    getSettings().then((s) => {
      setSettings(s);
      setSpeedDraft(s.tts_speed);
    });
  }, []);

  // Fetch real ElevenLabs voices when key is set
  useEffect(() => {
    if (!settings?.elevenlabs_api_key_set) {
      setElVoices(null);
      return;
    }
    setElVoicesLoading(true);
    getElevenLabsVoices()
      .then((voices) => setElVoices(voices))
      .catch(() => setElVoices(null)) // fall back to hardcoded list
      .finally(() => setElVoicesLoading(false));
  }, [settings?.elevenlabs_api_key_set]);

  const save = async (patch: Record<string, unknown>) => {
    setSaving(true);
    setMessage("");
    try {
      const updated = await updateSettings(patch);
      setSettings(updated);
      setMessage("Saved!");
      setTimeout(() => setMessage(""), 2000);
    } catch (e: unknown) {
      setMessage(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return <div className="text-center py-16 text-gray-400 dark:text-gray-600">Loading...</div>;
  }

  const activeTtsProvider = settings.elevenlabs_api_key_set ? "elevenlabs" : "openai";

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-8">Settings</h1>

      <div className="space-y-8">
        {/* OpenAI API Key */}
        <section className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-6">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">OpenAI API Key</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">Used for translation and as TTS fallback when no ElevenLabs key is set.</p>
          <div className="flex gap-3">
            <input
              type="password"
              placeholder={settings.openai_api_key_set ? "••••••••••••••••" : "sk-..."}
              value={openaiKey}
              onChange={(e) => setOpenaiKey(e.target.value)}
              className="flex-1 px-4 py-2.5 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
            />
            <button
              onClick={() => { if (openaiKey) save({ openai_api_key: openaiKey }); }}
              disabled={!openaiKey || saving}
              className="px-5 py-2.5 bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-sm font-medium rounded-lg hover:bg-gray-800 dark:hover:bg-gray-100 disabled:opacity-40 transition"
            >
              Save Key
            </button>
          </div>
          {settings.openai_api_key_set && (
            <p className="text-xs text-green-600 mt-2">API key is configured</p>
          )}
        </section>

        {/* ElevenLabs API Key */}
        <section className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-6">
          <div className="flex items-center justify-between mb-1">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">ElevenLabs API Key</h2>
            {activeTtsProvider === "elevenlabs" ? (
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400">TTS Primary</span>
            ) : (
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400">TTS Fallback (OpenAI active)</span>
            )}
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">When set, ElevenLabs is used for all TTS with real speed control (0.7×–1.2×).</p>
          <div className="flex gap-3">
            <input
              type="password"
              placeholder={settings.elevenlabs_api_key_set ? "••••••••••••••••" : "your ElevenLabs API key"}
              value={elevenKey}
              onChange={(e) => setElevenKey(e.target.value)}
              className="flex-1 px-4 py-2.5 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
            />
            <button
              onClick={() => { if (elevenKey) save({ elevenlabs_api_key: elevenKey }); }}
              disabled={!elevenKey || saving}
              className="px-5 py-2.5 bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-sm font-medium rounded-lg hover:bg-gray-800 dark:hover:bg-gray-100 disabled:opacity-40 transition"
            >
              Save Key
            </button>
          </div>
          {settings.elevenlabs_api_key_set && (
            <p className="text-xs text-green-600 mt-2">ElevenLabs key is configured</p>
          )}
        </section>

        {/* TTS */}
        <section className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-6">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-4">Text-to-Speech</h2>

          {/* Voice selectors */}
          <div className="grid grid-cols-2 gap-4 mb-6">
            {/* OpenAI voice (always shown, used as fallback) */}
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">OpenAI Voice (fallback)</label>
              <select
                value={settings.tts_voice}
                onChange={(e) => save({ tts_voice: e.target.value })}
                className="w-full px-3 py-2.5 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
              >
                {VOICES.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>

            {/* ElevenLabs voice (only relevant when key is set) */}
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">
                ElevenLabs Voice {!settings.elevenlabs_api_key_set && <span className="text-gray-400 dark:text-gray-600">(key not set)</span>}
              </label>
              <select
                value={settings.elevenlabs_voice_id}
                onChange={(e) => save({ elevenlabs_voice_id: e.target.value })}
                disabled={!settings.elevenlabs_api_key_set || elVoicesLoading}
                className="w-full px-3 py-2.5 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {elVoicesLoading ? (
                  <option>Loading voices...</option>
                ) : elVoices ? (
                  <>
                    {/* Sort: premade (free) first, then professional/other */}
                    {[
                      ...elVoices.filter((v) => v.category === "premade"),
                      ...elVoices.filter((v) => v.category !== "premade"),
                    ].map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.category === "premade" ? "★ " : ""}{v.name}
                        {v.gender || v.accent ? ` (${[v.gender, v.accent].filter(Boolean).join(", ")})` : ""}
                        {v.category !== "premade" ? " [Pro]" : ""}
                      </option>
                    ))}
                  </>
                ) : (
                  /* Fallback to hardcoded voices — all are free/premade */
                  ELEVENLABS_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      ★ {v.name} — {v.description}
                    </option>
                  ))
                )}
              </select>
              {elVoices ? (
                <p className="text-xs text-gray-400 dark:text-gray-600 mt-1">
                  {elVoices.filter((v) => v.category === "premade").length} free voices (★) ·{" "}
                  {elVoices.filter((v) => v.category !== "premade").length} professional
                </p>
              ) : (
                <p className="text-xs text-gray-400 dark:text-gray-600 mt-1">
                  ★ = free tier voices
                </p>
              )}
            </div>
          </div>

          {/* Speed slider */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="text-xs text-gray-500 dark:text-gray-400">
                Speed
                {activeTtsProvider === "openai" && (
                  <span className="ml-1 text-gray-400">(instruction-based via OpenAI)</span>
                )}
              </label>
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300 tabular-nums">{speedDraft.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={speedDraft}
              onChange={(e) => {
                speedSaved.current = false;
                setSpeedDraft(parseFloat(e.target.value));
              }}
              onPointerUp={(e) => {
                if (!speedSaved.current) {
                  speedSaved.current = true;
                  save({ tts_speed: parseFloat((e.target as HTMLInputElement).value) });
                }
              }}
              className="w-full accent-gray-900"
            />
            <div className="flex justify-between text-xs text-gray-400 dark:text-gray-600 mt-1">
              <span>0.5× (very slow)</span>
              <span>1.0×</span>
              <span>1.5× (fast)</span>
            </div>
          </div>
        </section>

        {/* Display */}
        <section className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-6">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-4">Display</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Mode</label>
              <select
                value={settings.display_mode}
                onChange={(e) => save({ display_mode: e.target.value })}
                className="w-full px-3 py-2.5 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
              >
                <option value="paragraphs">Paragraphs</option>
                <option value="words">Words</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Items per page</label>
              <input
                type="number"
                min="1"
                max="50"
                value={settings.display_count}
                onChange={(e) => save({ display_count: parseInt(e.target.value) || 5 })}
                className="w-full px-3 py-2.5 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Writing submit shortcut</label>
              <select
                value={settings.writing_submit_mode}
                onChange={(e) => save({ writing_submit_mode: e.target.value })}
                className="w-full px-3 py-2.5 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
              >
                <option value="ctrl_enter">Ctrl/Cmd + Enter</option>
                <option value="enter">Enter (Shift+Enter new line)</option>
              </select>
            </div>
          </div>
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-3">
            This affects writing text areas in training and free writing.
          </p>
        </section>

        {/* Language */}
        <section className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-6">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-4">Translation</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Default language</label>
              <select
                value={settings.target_language}
                onChange={(e) => save({ target_language: e.target.value })}
                className="w-full px-3 py-2.5 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>{l.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Provider</label>
              <select
                value={settings.translation_provider}
                onChange={(e) => save({ translation_provider: e.target.value })}
                className="w-full px-3 py-2.5 border border-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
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
