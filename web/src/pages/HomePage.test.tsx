import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import { deleteDocument, generateContent, getDocuments, uploadFile, uploadText } from "../api/client";
import HomePage from "./HomePage";

vi.mock("../api/client", () => ({
  deleteDocument: vi.fn(),
  generateContent: vi.fn(),
  getDocuments: vi.fn(),
  uploadFile: vi.fn(),
  uploadText: vi.fn(),
}));

describe("HomePage", () => {
  it("loads documents and opens the upload panel", async () => {
    const user = userEvent.setup();
    vi.mocked(getDocuments).mockResolvedValue([
      {
        id: "doc-3",
        title: "Loaded from API",
        original_filename: null,
        content_type: "text",
        created_at: "2026-05-14T00:00:00Z",
        updated_at: "2026-05-14T00:00:00Z",
        segment_count: 3,
        progress: 1,
      },
    ]);

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <HomePage />
      </MemoryRouter>
    );

    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(await screen.findByText("Loaded from API")).toBeInTheDocument();
    expect(getDocuments).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /add document/i }));

    expect(screen.getByText(/what do you want to read about/i)).toBeInTheDocument();
  });
});

void deleteDocument;
void generateContent;
void uploadFile;
void uploadText;