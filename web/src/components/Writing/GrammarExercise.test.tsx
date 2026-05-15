import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

import { checkExerciseItem, getExerciseBatch, getReinforcementBatch, getSettings } from "../../api/client";
import GrammarExercise from "./GrammarExercise";

vi.mock("../../api/client", () => ({
  checkExerciseItem: vi.fn(),
  getExerciseBatch: vi.fn(),
  getReinforcementBatch: vi.fn(),
  getSettings: vi.fn(),
}));

describe("GrammarExercise", () => {
  it("generates a set and checks an answer", async () => {
    const user = userEvent.setup();
    vi.mocked(getSettings).mockResolvedValue({ writing_submit_mode: "enter" } as never);
    vi.mocked(getExerciseBatch).mockResolvedValue({
      topic: "Simple Past",
      total: 1,
      items: [
        {
          id: "ex-1",
          exercise_type: "writing",
          instructions: "Write in the simple past.",
          prompt: "Describe what you did yesterday.",
          choices: [],
          solution: null,
          explanation: "Use a past-tense verb.",
          difficulty: "easy",
        },
      ],
    });
    vi.mocked(checkExerciseItem).mockResolvedValue({
      score: 92,
      correct: true,
      accepted_for_progress: true,
      feedback: "Great answer.",
      hint: "",
      corrected_answer: "I visited my friend yesterday.",
      grammar_rule_applied: "simple past",
      details: "You used the simple past correctly.",
    });
    vi.mocked(getReinforcementBatch).mockResolvedValue({ topic: null, total: 0, items: [], error_pool_size: 0, summary: [] } as never);
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });

    render(<GrammarExercise />);

    await user.click(screen.getByRole("button", { name: /generate set/i }));

    expect(await screen.findByText("Describe what you did yesterday.")).toBeInTheDocument();

    const textarea = screen.getByPlaceholderText(/write 1-2 short sentences/i);
    await user.type(textarea, "I visit my friend yesterday.");
    await user.click(screen.getByRole("button", { name: /^check$/i }));

    expect(checkExerciseItem).toHaveBeenCalledWith({
      exercise_type: "writing",
      prompt: "Describe what you did yesterday.",
      topic: null,
      user_answer: "I visit my friend yesterday.",
      solution: undefined,
      detail_level: "short",
      feedback_language: "mixed",
    });
    expect(await screen.findByText("Great answer.")).toBeInTheDocument();
    expect(screen.getByText("+15")).toBeInTheDocument();
  });
});