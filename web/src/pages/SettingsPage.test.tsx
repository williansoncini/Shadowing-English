import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

import { getElevenLabsVoices, getSettings, updateSettings } from "../api/client";
import SettingsPage from "./SettingsPage";

vi.mock("../api/client", () => ({
  getElevenLabsVoices: vi.fn(),
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
}));

const baseSettings = {
  id: 1,
  openai_api_key_set: true,
  elevenlabs_api_key_set: true,
  elevenlabs_voice_id: "voice-1",
  tts_voice: "alloy",
  tts_speed: 1.0,
  segment_pause: 0.5,
  tts_expressive: false,
  display_mode: "paragraphs",
  display_count: 5,
  writing_submit_mode: "ctrl_enter" as const,
  target_language: "pt-BR",
  translation_provider: "openai",
};

describe("SettingsPage", () => {
  it("loads settings, fetches ElevenLabs voices and saves an API key", async () => {
    const user = userEvent.setup();
    vi.mocked(getSettings).mockResolvedValue(baseSettings);
    vi.mocked(getElevenLabsVoices).mockResolvedValue([
      { id: "voice-1", name: "Rachel", category: "premade", gender: "female", accent: "us" },
    ]);
    vi.mocked(updateSettings).mockResolvedValue(baseSettings);

    render(<SettingsPage />);

    expect(await screen.findByRole("heading", { name: /settings/i })).toBeInTheDocument();
    expect(getElevenLabsVoices).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/rachel/i)).toBeInTheDocument();

    const openAiInput = screen.getAllByPlaceholderText("••••••••••••••••")[0];
    await user.type(openAiInput, "sk-new-key");
    await user.click(screen.getAllByRole("button", { name: /save key/i })[0]);

    expect(updateSettings).toHaveBeenCalledWith({ openai_api_key: "sk-new-key" });
    expect(await screen.findByText("Saved!")).toBeInTheDocument();
  });
});