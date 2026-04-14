import { useCallback, useEffect, useState } from "react";
import DocumentList from "../components/DocumentList/DocumentList";
import Upload from "../components/Upload/Upload";
import { getDocuments } from "../api/client";
import type { Document } from "../types";

export default function HomePage() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [showUpload, setShowUpload] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const docs = await getDocuments();
      setDocuments(docs);
    } catch {
      // handle error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Your Documents</h1>
        <button
          onClick={() => setShowUpload(!showUpload)}
          className="px-4 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-lg hover:bg-gray-800 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100 transition"
        >
          {showUpload ? "Close" : "+ Add Document"}
        </button>
      </div>

      {showUpload && (
        <div className="mb-8">
          <Upload
            onUploaded={(doc) => {
              setDocuments((prev) => [doc, ...prev]);
              setShowUpload(false);
            }}
          />
        </div>
      )}

      {loading ? (
        <div className="text-center py-16 text-gray-400 dark:text-gray-600">Loading...</div>
      ) : (
        <DocumentList
          documents={documents}
          onDeleted={(id) => setDocuments((prev) => prev.filter((d) => d.id !== id))}
        />
      )}
    </div>
  );
}
