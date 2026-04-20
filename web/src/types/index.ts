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
  writing_submit_mode: "enter" | "ctrl_enter";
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
  writing_submit_mode?: "enter" | "ctrl_enter";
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
  { id: "21m00Tcm4TlvDq8ikWAM", name: "Rachel", description: "calm, female", free: true },
  { id: "AZnzlk1XvdvUeBnXmlld", name: "Domi", description: "confident, female", free: true },
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Bella", description: "warm, female", free: true },
  { id: "ErXwobaYiN019PkySvjV", name: "Antoni", description: "well-rounded, male", free: true },
  { id: "MF3mGyEYCl7XYWbV9V6O", name: "Elli", description: "emotional, female", free: true },
  { id: "TxGEqnHWrfWFTfGW9XjX", name: "Josh", description: "deep, male", free: true },
  { id: "VR6AewLTigWG4xSOukaG", name: "Arnold", description: "crisp, male", free: true },
  { id: "pNInz6obpgDQGcFmaJgB", name: "Adam", description: "deep, male", free: true },
  { id: "yoZ06aMxZJJ28mfd3POQ", name: "Sam", description: "raspy, male", free: true },
  { id: "XB0fDUnXU5powFXDhCwa", name: "Charlotte", description: "Swedish, female", free: true },
  { id: "iP95p4xoKVk53GoZ742B", name: "Chris", description: "casual, male", free: true },
  { id: "cgSgspJ2msm6clMCkdW9", name: "Jessica", description: "expressive, female", free: true },
  { id: "FGY2WhTYpPnrIDTdsKH5", name: "Laura", description: "upbeat, female", free: true },
  { id: "TX3LPaxmHKxFdv7VOQHJ", name: "Liam", description: "articulate, male", free: true },
  { id: "XrExE9yKIg1WjnnlVkGX", name: "Matilda", description: "warm, female", free: true },
  { id: "bIHbv24MWmeRgasZH58o", name: "Will", description: "friendly, male", free: true },
  { id: "nPczCjzI2devNBz1zQrb", name: "Brian", description: "deep, male", free: true },
  { id: "onwK4e9ZLuTAKqWW03F9", name: "Daniel", description: "authoritative, male", free: true },
  { id: "9BWtsMINqrJLrRacOk9x", name: "Aria", description: "expressive, female", free: true },
  { id: "pFZP5JQG7iQjIQuC4Bku", name: "Lily", description: "warm, female", free: true },
  { id: "IKne3meq5aSn9XLyUdCD", name: "Charlie", description: "natural, male", free: true },
  { id: "N2lVS1w4EtoT3dr4eOWO", name: "Callum", description: "intense, male", free: true },
  { id: "SAz9YHcvj6GT2YYXdXww", name: "River", description: "calm, non-binary", free: true },
  { id: "CwhRBWXzGAHq8TQ4Fs17", name: "Roger", description: "confident, male", free: true },
  { id: "EkK6vu9Kqca3FX63W1vG", name: "George", description: "raspy, male", free: true },
];

// ---------------------------------------------------------------------------
// Grammar topics for Writing Practice
// ---------------------------------------------------------------------------

export interface GrammarTopic {
  id: string;
  label: string;
  description: string;
  icon: string;
}

export const GRAMMAR_TOPICS: GrammarTopic[] = [
  { id: "to-be", label: "To Be", description: "am, is, are, was, were", icon: "🔵" },
  { id: "simple-present", label: "Simple Present", description: "Actions & habits", icon: "🕐" },
  { id: "present-continuous", label: "Present Continuous", description: "Actions in progress", icon: "🔄" },
  { id: "simple-past", label: "Simple Past", description: "Completed actions", icon: "⏪" },
  { id: "past-continuous", label: "Past Continuous", description: "Actions in progress in the past", icon: "🕰️" },
  { id: "present-perfect", label: "Present Perfect", description: "Past with present relevance", icon: "✅" },
  { id: "future-will", label: "Future (will / going to)", description: "Intentions & predictions", icon: "🔮" },
  { id: "modal-verbs", label: "Modal Verbs", description: "can, could, must, should, might", icon: "🎛️" },
  { id: "conditionals", label: "Conditionals", description: "If clauses (0, 1, 2, 3)", icon: "🔀" },
  { id: "articles", label: "Articles", description: "a, an, the — and zero article", icon: "📌" },
  { id: "prepositions", label: "Prepositions", description: "in, on, at, by, with...", icon: "📍" },
  { id: "phrasal-verbs", label: "Phrasal Verbs", description: "Common verb + particle combos", icon: "💫" },
];

// ---------------------------------------------------------------------------
// Writing Practice types
// ---------------------------------------------------------------------------

export interface WritingError {
  original: string;
  corrected: string;
  explanation: string;
}

export interface WritingFeedback {
  score: number;
  overall: string;
  errors: WritingError[];
  strengths: string[];
  tips: string[];
}

export interface GrammarExercise {
  topic: string;
  explanation: string;
  example: string;
  instructions: string;
  prompt: string;
  hints: string[];
  answer_key: string;
  explanation_note: string;
}

export interface ExerciseFeedback {
  score: number;
  correct: boolean;
  feedback: string;
  corrected_version: string;
  grammar_errors: WritingError[];
  well_done: string[];
}

export interface ConversationHistory {
  document_id: string | null;
  summary: string;
  messages: { role: "user" | "assistant"; content: string }[];
}

export type ExerciseType = "writing" | "autocomplete" | "multiple_choice";

export interface ExerciseItem {
  id: string;
  exercise_type: ExerciseType;
  instructions: string;
  prompt: string;
  choices: string[];
  solution: string | null;
  explanation: string;
  difficulty: "easy" | "medium" | "hard";
}

export interface ExerciseBatch {
  topic: string | null;
  items: ExerciseItem[];
  total: number;
}

export interface ExerciseItemFeedback {
  score: number;
  correct: boolean;
  accepted_for_progress: boolean;
  feedback: string;
  hint: string;
  corrected_answer: string;
  grammar_rule_applied: string;
  details: string;
}

export interface ReinforcementSummary {
  topic: string;
  mistakes: number;
}

export interface ReinforcementBatch {
  topic: string;
  items: ExerciseItem[];
  total: number;
  error_pool_size: number;
  summary: ReinforcementSummary[];
}
