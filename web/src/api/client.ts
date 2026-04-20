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

// Conversation (AI Tutor)
export const sendConversationMessage = (message: string, documentId?: string) =>
  request<{ response: string; suggestions: string[] }>("/conversation", {
    method: "POST",
    body: JSON.stringify({ document_id: documentId ?? null, message }),
  });

export const getConversationHistory = (documentId?: string) => {
  const params = documentId ? `?document_id=${encodeURIComponent(documentId)}` : "";
  return request<{ document_id: string | null; summary: string; messages: { role: string; content: string }[] }>(
    `/conversation/history${params}`
  );
};

export const transcribeAudio = async (blob: Blob, mimeType: string): Promise<string> => {
  const ext = mimeType.includes("mp4")
    ? "mp4"
    : mimeType.includes("ogg")
      ? "ogg"
      : mimeType.includes("wav")
        ? "wav"
        : "webm";
  const form = new FormData();
  form.append("audio", blob, `recording.${ext}`);
  const res = await fetch(`${BASE}/conversation/transcribe`, { method: "POST", body: form });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Transcription failed");
  }
  const data = await res.json();
  return (data.text as string) || "";
};

// Writing Practice
export const checkWriting = (text: string) =>
  request<{
    score: number;
    overall: string;
    errors: { original: string; corrected: string; explanation: string }[];
    strengths: string[];
    tips: string[];
  }>("/writing/check", {
    method: "POST",
    body: JSON.stringify({ text }),
  });

export const getGrammarExercise = (topic: string) =>
  request<{
    topic: string;
    explanation: string;
    example: string;
    instructions: string;
    prompt: string;
    hints: string[];
  }>("/writing/exercise", {
    method: "POST",
    body: JSON.stringify({ topic }),
  });

export const checkExerciseAnswer = (
  topic: string,
  exercise_prompt: string,
  user_answer: string
) =>
  request<{
    score: number;
    correct: boolean;
    feedback: string;
    corrected_version: string;
    grammar_errors: { original: string; corrected: string; explanation: string }[];
    well_done: string[];
  }>("/writing/exercise/check", {
    method: "POST",
    body: JSON.stringify({ topic, exercise_prompt, user_answer }),
  });

export const getExerciseBatch = (data: { topic?: string | null; count: number; exercise_types: string[] }) =>
  request<{
    topic: string | null;
    items: {
      id: string;
      exercise_type: "writing" | "autocomplete" | "multiple_choice";
      instructions: string;
      prompt: string;
      choices: string[];
      solution: string | null;
      explanation: string;
      difficulty: "easy" | "medium" | "hard";
    }[];
    total: number;
  }>("/writing/exercises/batch", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const checkExerciseItem = (data: {
  exercise_type: "writing" | "autocomplete" | "multiple_choice";
  topic?: string | null;
  prompt: string;
  user_answer: string;
  solution?: string | null;
  detail_level?: "short" | "detailed";
  feedback_language?: "mixed" | "pt-BR" | "en" | "auto" | string;
}) =>
  request<{
    score: number;
    correct: boolean;
    accepted_for_progress: boolean;
    feedback: string;
    hint: string;
    corrected_answer: string;
    grammar_rule_applied: string;
    details: string;
  }>("/writing/exercises/check", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const getReinforcementBatch = (data: {
  count: number;
  exercise_types: string[];
}) =>
  request<{
    topic: string;
    items: {
      id: string;
      exercise_type: "writing" | "autocomplete" | "multiple_choice";
      instructions: string;
      prompt: string;
      choices: string[];
      solution: string | null;
      explanation: string;
      difficulty: "easy" | "medium" | "hard";
    }[];
    total: number;
    error_pool_size: number;
    summary: { topic: string; mistakes: number }[];
  }>("/writing/reinforce", {
    method: "POST",
    body: JSON.stringify(data),
  });
