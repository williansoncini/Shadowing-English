const BASE = "/api";

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${url}`, {
    headers: { "Content-Type": "application/json", ...options?.headers },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Request failed");
  }
  return res.json();
}

async function requestBlob(url: string, options?: RequestInit): Promise<Blob> {
  const res = await fetch(`${BASE}${url}`, {
    headers: { "Content-Type": "application/json", ...options?.headers },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Request failed");
  }
  return res.blob();
}

import type {
  Document,
  SegmentsPaginated,
  TrainingSession,
  UserSettings,
  UserSettingsUpdate,
} from "../types";

// Documents
export const getDocuments = () => request<Document[]>("/documents");

export const getDocument = (id: string) => request<Document>(`/documents/${id}`);

export const deleteDocument = (id: string) =>
  request<{ ok: boolean }>(`/documents/${id}`, { method: "DELETE" });

export const uploadFile = async (file: File, title?: string): Promise<Document> => {
  const form = new FormData();
  form.append("file", file);
  if (title) form.append("title", title);
  const res = await fetch(`${BASE}/documents/upload`, { method: "POST", body: form });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Upload failed");
  }
  return res.json();
};

export const uploadText = (title: string, text: string) =>
  request<Document>("/documents/upload/text", {
    method: "POST",
    body: JSON.stringify({ title, text }),
  });

export const generateContent = (data: { topic?: string | null; word_count?: number | null; difficulty: string }) =>
  request<Document>("/documents/generate", {
    method: "POST",
    body: JSON.stringify(data),
  });

// Segments
export const getSegments = (docId: string, offset: number, limit: number, language?: string) => {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit) });
  if (language) params.set("language", language);
  return request<SegmentsPaginated>(`/documents/${docId}/segments?${params}`);
};

export const getAllSegments = (docId: string) => {
  return request<SegmentsPaginated>(`/documents/${docId}/segments`);
};

// Translation
export const translateSegment = (segmentId: number, languageCode: string) =>
  request<{ segment_id: number; language_code: string; translated_text: string }>("/translate", {
    method: "POST",
    body: JSON.stringify({ segment_id: segmentId, language_code: languageCode }),
  });

export const translateBatch = (segmentIds: number[], languageCode: string) =>
  request<{ translations: { segment_id: number; language_code: string; translated_text: string }[] }>(
    "/translate/batch",
    {
      method: "POST",
      body: JSON.stringify({ segment_ids: segmentIds, language_code: languageCode }),
    }
  ).then((r) => r.translations);

export const translateWord = (phrase: string, context: string, languageCode: string) =>
  request<{ phrase: string; contextual: string; alternatives: string[] }>("/translate/word", {
    method: "POST",
    body: JSON.stringify({ phrase, context, language_code: languageCode }),
  });

// TTS
export const textToSpeech = (text: string, voice?: string, speed?: number) =>
  requestBlob("/tts", {
    method: "POST",
    body: JSON.stringify({ text, voice, speed }),
  });

export const wordToSpeech = (word: string, voice?: string, speed?: number) =>
  requestBlob("/tts/word", {
    method: "POST",
    body: JSON.stringify({ word, voice, speed }),
  });

export const getElevenLabsVoices = () =>
  request<{ id: string; name: string; category: string; gender: string; accent: string }[]>(
    "/tts/elevenlabs/voices"
  );

// Training
export const getTrainingSession = (docId: string) =>
  request<TrainingSession>(`/training/${docId}`);

export const updateTrainingSession = (docId: string, lastPosition: number) =>
  request<TrainingSession>(`/training/${docId}`, {
    method: "PUT",
    body: JSON.stringify({ last_segment_position: lastPosition }),
  });

// Settings
export const getSettings = () => request<UserSettings>("/settings");

export const updateSettings = (data: UserSettingsUpdate) =>
  request<UserSettings>("/settings", {
    method: "PUT",
    body: JSON.stringify(data),
  });
