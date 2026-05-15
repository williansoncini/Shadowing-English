import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import { deleteDocument } from "../../api/client";
import type { Document } from "../../types";
import DocumentList from "./DocumentList";

vi.mock("../../api/client", () => ({
  deleteDocument: vi.fn(),
}));

const sampleDocument: Document = {
  id: "doc-1",
  title: "Shadowing Basics",
  original_filename: null,
  content_type: "text",
  created_at: "2026-05-14T00:00:00Z",
  updated_at: "2026-05-14T00:00:00Z",
  segment_count: 4,
  progress: 2,
};

describe("DocumentList", () => {
  it("renders the empty state when there are no documents", () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DocumentList documents={[]} onDeleted={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText("No documents yet")).toBeInTheDocument();
    expect(screen.getByText(/upload a pdf or paste text above to get started/i)).toBeInTheDocument();
  });

  it("deletes a document after confirmation", async () => {
    const user = userEvent.setup();
    const onDeleted = vi.fn();
    vi.mocked(deleteDocument).mockResolvedValue({ ok: true });
    vi.spyOn(window, "confirm").mockReturnValue(true);

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DocumentList documents={[sampleDocument]} onDeleted={onDeleted} />
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /train/i })).toHaveAttribute("href", "/training/doc-1");

    await user.click(screen.getByRole("button", { name: /delete/i }));

    expect(window.confirm).toHaveBeenCalledWith("Delete this document?");
    expect(deleteDocument).toHaveBeenCalledWith("doc-1");
    expect(onDeleted).toHaveBeenCalledWith("doc-1");
  });
});