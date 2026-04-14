import { Link } from "react-router-dom";
import type { Document } from "../../types";
import { deleteDocument } from "../../api/client";

interface Props {
  documents: Document[];
  onDeleted: (id: string) => void;
}

export default function DocumentList({ documents, onDeleted }: Props) {
  const handleDelete = async (id: string) => {
    if (!confirm("Delete this document?")) return;
    await deleteDocument(id);
    onDeleted(id);
  };

  if (documents.length === 0) {
    return (
      <div className="text-center py-16 text-gray-400 dark:text-gray-600">
        <p className="text-lg">No documents yet</p>
        <p className="text-sm mt-1">Upload a PDF or paste text above to get started</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {documents.map((doc) => (
        <div
          key={doc.id}
          className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-5 flex items-center justify-between hover:border-gray-300 dark:hover:border-gray-600 transition"
        >
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white truncate">{doc.title}</h3>
            <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
              {doc.content_type.toUpperCase()} &middot; {doc.segment_count} segments &middot;
              Progress: {doc.progress}/{doc.segment_count}
            </p>
          </div>
          <div className="flex items-center gap-3 ml-4">
            <Link
              to={`/training/${doc.id}`}
              className="px-4 py-2 bg-gray-900 text-white text-xs font-medium rounded-lg hover:bg-gray-800 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100 transition"
            >
              Train
            </Link>
            <button
              onClick={() => handleDelete(doc.id)}
              className="px-3 py-2 text-xs text-gray-400 dark:text-gray-600 hover:text-red-500 dark:hover:text-red-400 transition"
            >
              Delete
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
