import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

import WritingPage from "./WritingPage";

vi.mock("../components/Writing/FreeWriting", () => ({
  default: () => <div>Free writing panel</div>,
}));

vi.mock("../components/Writing/GrammarExercise", () => ({
  default: () => <div>Grammar panel</div>,
}));

describe("WritingPage", () => {
  it("switches between grammar and free writing tabs", async () => {
    const user = userEvent.setup();

    render(<WritingPage />);

    expect(screen.getByText("Grammar panel")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /free writing/i }));
    expect(screen.getByText("Free writing panel")).toBeInTheDocument();
  });
});