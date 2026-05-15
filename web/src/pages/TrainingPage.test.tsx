import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";

import { getDocument, getSettings } from "../api/client";
import TrainingPage from "./TrainingPage";

vi.mock("../api/client", () => ({
  getDocument: vi.fn(),
  getSettings: vi.fn(),
}));

vi.mock("../components/Training/Training", () => ({
  default: ({ documentId, targetLanguage }: { documentId: string; targetLanguage: string }) => (
    <div>Training view for {documentId} in {targetLanguage}</div>
  ),
}));

vi.mock("../components/Conversation/Conversation", () => ({
  default: ({ documentId, documentTitle }: { documentId: string; documentTitle: string }) => (
    <div>Conversation view for {documentId} and {documentTitle}</div>
  ),
}));

describe("TrainingPage", () => {
  it("restores the saved tab and switches between conversation and shadowing", async () => {
    const user = userEvent.setup();
    localStorage.setItem("training:active-tab:doc-123", "conversation");
    vi.mocked(getDocument).mockResolvedValue({ title: "My training doc" } as never);
    vi.mocked(getSettings).mockResolvedValue({
      target_language: "es",
      tts_voice: "alloy",
      tts_speed: 1,
      elevenlabs_api_key_set: false,
      elevenlabs_voice_id: "voice-1",
    } as never);

    render(
      <MemoryRouter initialEntries={["/training/doc-123"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/training/:id" element={<TrainingPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Conversation view for doc-123 and My training doc")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /shadowing/i }));
    expect(screen.getByText("Training view for doc-123 in es")).toBeInTheDocument();
  });
});