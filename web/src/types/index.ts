export interface Document {
  id: string;
  title: string;
  original_filename: string | null;
  content_type: string;
  created_at: string;
  updated_at: string;
  segment_count: number;
  progress: number;
}

export interface SegmentTranslation {
  id: number;
  language_code: string;
  translated_text: string;
}

export interface Segment {
  id: number;
  position: number;
  original_text: string;
  translations: SegmentTranslation[];
}

export interface SegmentsPaginated {
  segments: Segment[];
  total: number;
  offset: number;
  limit: number;
}

export interface TrainingSession {
  document_id: string;
  last_segment_position: number;
  total_segments: number;
}

export interface UserSettings {
  id: number;
  openai_api_key_set: boolean;
  tts_voice: string;
  tts_speed_mode: string;
  segment_pause: number;
  tts_expressive: boolean;
  display_mode: string;
  display_count: number;
  target_language: string;
  translation_provider: string;
}

export interface UserSettingsUpdate {
  openai_api_key?: string;
  tts_voice?: string;
  tts_speed_mode?: string;
  segment_pause?: number;
  tts_expressive?: boolean;
  display_mode?: string;
  display_count?: number;
  target_language?: string;
  translation_provider?: string;
}

export const LANGUAGES = [
  { code: "pt-BR", name: "Português (Brasil)" },
  { code: "es", name: "Español" },
  { code: "fr", name: "Français" },
  { code: "de", name: "Deutsch" },
  { code: "it", name: "Italiano" },
  { code: "ja", name: "日本語" },
  { code: "ko", name: "한국어" },
  { code: "zh", name: "中文" },
];

export const VOICES = ["alloy", "echo", "fable", "onyx", "nova", "shimmer"];
