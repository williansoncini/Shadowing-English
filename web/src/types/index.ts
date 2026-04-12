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
  elevenlabs_api_key_set: boolean;
  elevenlabs_voice_id: string;
  tts_voice: string;
  tts_speed: number;
  segment_pause: number;
  tts_expressive: boolean;
  display_mode: string;
  display_count: number;
  target_language: string;
  translation_provider: string;
}

export interface UserSettingsUpdate {
  openai_api_key?: string;
  elevenlabs_api_key?: string;
  elevenlabs_voice_id?: string;
  tts_voice?: string;
  tts_speed?: number;
  segment_pause?: number;
  tts_expressive?: boolean;
  display_mode?: string;
  display_count?: number;
  target_language?: string;
  translation_provider?: string;
}

export interface GenerateRequest {
  topic?: string | null;
  word_count?: number | null;
  difficulty: string;
}

export const DIFFICULTIES = [
  { value: "beginner", label: "Beginner", description: "Simple vocabulary, short sentences" },
  { value: "intermediate", label: "Intermediate", description: "Natural English, idiomatic expressions" },
  { value: "advanced", label: "Advanced", description: "Rich vocabulary, complex structures" },
];

export const WORD_COUNTS = [
  { value: 500, label: "500 words" },
  { value: 1000, label: "1,000 words" },
  { value: 2000, label: "2,000 words" },
];

export const SUGGESTED_TOPICS = [
  "Space Exploration",
  "Ancient Rome",
  "How the Brain Works",
  "Ocean Life",
  "Quantum Physics",
  "The History of Music",
  "Volcanoes and Earthquakes",
  "Artificial Intelligence",
  "The Renaissance",
  "Human Psychology",
  "Climate Change",
  "World Mythology",
];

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

export const ELEVENLABS_VOICES = [
  { id: "21m00Tcm4TlvDq8ikWAM", name: "Rachel (calm, female)" },
  { id: "AZnzlk1XvdvUeBnXmlld", name: "Domi (confident, female)" },
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Bella (warm, female)" },
  { id: "ErXwobaYiN019PkySvjV", name: "Antoni (well-rounded, male)" },
  { id: "MF3mGyEYCl7XYWbV9V6O", name: "Elli (emotional, female)" },
  { id: "TxGEqnHWrfWFTfGW9XjX", name: "Josh (deep, male)" },
  { id: "VR6AewLTigWG4xSOukaG", name: "Arnold (crisp, male)" },
  { id: "pNInz6obpgDQGcFmaJgB", name: "Adam (deep, male)" },
  { id: "yoZ06aMxZJJ28mfd3POQ", name: "Sam (raspy, male)" },
];
