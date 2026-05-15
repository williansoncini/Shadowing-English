import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

import { translateWord, wordToSpeech } from "../../api/client";
import WordPopover from "./WordPopover";

vi.mock("../../api/client", () => ({
  translateWord: vi.fn(),
  wordToSpeech: vi.fn(),
}));

describe("WordPopover", () => {
  it("loads translation, auto-plays audio and closes on outside click", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const play = vi.fn();

    vi.mocked(wordToSpeech).mockResolvedValue(new Blob(["audio"], { type: "audio/mpeg" }));
    vi.mocked(translateWord).mockResolvedValue({
      phrase: "hello",
      contextual: "ola",
      alternatives: ["oi", "alou"],
    });

    vi.stubGlobal(
      "Audio",
      class {
        onended: (() => void) | null = null;
        play = play;
      }
    );
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:audio"),
      revokeObjectURL: vi.fn(),
    });

    render(
      <WordPopover
        word="hello"
        context="hello there"
        language="pt-BR"
        voice="alloy"
        speed={1}
        position={{ x: 10, y: 20 }}
        onClose={onClose}
      />
    );

    expect(await screen.findByText("ola")).toBeInTheDocument();
    expect(wordToSpeech).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);

    await user.click(screen.getByTitle("Listen"));
    expect(wordToSpeech).toHaveBeenCalledTimes(2);

    fireEvent.mouseDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});