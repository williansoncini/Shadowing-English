import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

import { checkWriting, getSettings } from "../../api/client";
import FreeWriting from "./FreeWriting";

vi.mock("../../api/client", () => ({
  checkWriting: vi.fn(),
  getSettings: vi.fn(),
}));

describe("FreeWriting", () => {
  it("submits with the configured keyboard shortcut and renders feedback", async () => {
    const user = userEvent.setup();
    vi.mocked(getSettings).mockResolvedValue({ writing_submit_mode: "ctrl_enter" } as never);
    vi.mocked(checkWriting).mockResolvedValue({
      score: 88,
      overall: "Nice structure and clear message.",
      errors: [],
      strengths: ["Clear idea"],
      tips: ["Use more connectors"],
    });

    render(<FreeWriting />);

    const textarea = await screen.findByPlaceholderText(/start writing here/i);
    await user.type(textarea, "This is a valid sentence for testing.");
    await user.keyboard("{Control>}{Enter}{/Control}");

    expect(checkWriting).toHaveBeenCalledWith("This is a valid sentence for testing.");
    expect(await screen.findByText("Nice structure and clear message.")).toBeInTheDocument();
    expect(screen.getByText("Good job!")).toBeInTheDocument();
  });
});