import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

import { generateContent, uploadFile, uploadText } from "../../api/client";
import type { Document } from "../../types";
import Upload from "./Upload";

vi.mock("../../api/client", () => ({
  generateContent: vi.fn(),
  uploadFile: vi.fn(),
  uploadText: vi.fn(),
}));

const uploadedDocument: Document = {
  id: "doc-2",
  title: "Uploaded text",
  original_filename: null,
  content_type: "text",
  created_at: "2026-05-14T00:00:00Z",
  updated_at: "2026-05-14T00:00:00Z",
  segment_count: 2,
  progress: 0,
};

describe("Upload", () => {
  it("uploads pasted text and forwards the created document", async () => {
    const user = userEvent.setup();
    const onUploaded = vi.fn();
    vi.mocked(uploadText).mockResolvedValue(uploadedDocument);

    render(<Upload onUploaded={onUploaded} />);

    await user.click(screen.getByRole("button", { name: /paste text/i }));
    await user.type(screen.getByPlaceholderText("Document title"), "My text document");
    await user.type(screen.getByPlaceholderText("Paste your English text here..."), "Hello shadowing world");
    await user.click(screen.getByRole("button", { name: /save document/i }));

    expect(uploadText).toHaveBeenCalledWith("My text document", "Hello shadowing world");
    expect(onUploaded).toHaveBeenCalledWith(uploadedDocument);
  });

  it("shows backend errors for pasted text uploads", async () => {
    const user = userEvent.setup();
    vi.mocked(uploadText).mockRejectedValue(new Error("Upload failed"));

    render(<Upload onUploaded={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /paste text/i }));
    await user.type(screen.getByPlaceholderText("Document title"), "Broken upload");
    await user.type(screen.getByPlaceholderText("Paste your English text here..."), "This should fail");
    await user.click(screen.getByRole("button", { name: /save document/i }));

    expect(await screen.findByText("Upload failed")).toBeInTheDocument();
  });
});

void generateContent;
void uploadFile;