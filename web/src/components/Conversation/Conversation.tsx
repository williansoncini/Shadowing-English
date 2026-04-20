import { useCallback, useEffect, useRef, useState } from "react";
import { getConversationHistory, sendConversationMessage, textToSpeech, transcribeAudio } from "../../api/client";

interface Message {
  role: "user" | "assistant";
  content: string;
}

type Status = "idle" | "recording" | "transcribing" | "thinking" | "speaking";

interface Props {
  documentId?: string;
  documentTitle?: string;
  ttsVoice?: string;
  ttsSpeed?: number;
}

const LOCAL_GREETING_KEY = "__default__";
const localGreetingCache = new Map<string, Message>();

function getSupportedMimeType(): string {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

const StatusLabel: Record<Status, string> = {
  idle: "Tap the mic to speak",
  recording: "Listening... tap again to stop",
  transcribing: "Processing your voice...",
  thinking: "Sam is thinking... tap mic to interrupt",
  speaking: "Sam is speaking... tap mic to interrupt",
};

export default function Conversation({ documentId, documentTitle, ttsVoice = "alloy", ttsSpeed = 1.0 }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);

  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<Message[]>([]);
  const mutedRef = useRef(muted);
  const ttsVoiceRef = useRef(ttsVoice);
  const ttsSpeedRef = useRef(ttsSpeed);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingStartInProgressRef = useRef(false);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const playIdRef = useRef(0);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    ttsVoiceRef.current = ttsVoice;
  }, [ttsVoice]);

  useEffect(() => {
    ttsSpeedRef.current = ttsSpeed;
  }, [ttsSpeed]);

  const scrollToBottom = () => bottomRef.current?.scrollIntoView({ behavior: "smooth" });

  const playTts = useCallback(async (text: string) => {
    if (mutedRef.current) return;

    const myId = ++playIdRef.current;
    setStatus("speaking");

    try {
      const blob = await textToSpeech(text, ttsVoiceRef.current, ttsSpeedRef.current);
      if (playIdRef.current !== myId) return;

      const url = URL.createObjectURL(blob);
      if (audioRef.current) {
        audioRef.current.pause();
        URL.revokeObjectURL(audioRef.current.src);
      }

      const audio = new Audio(url);
      audioRef.current = audio;

      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => resolve());
      });
    } catch {
      // TTS failure is non-fatal.
    } finally {
      if (playIdRef.current === myId) {
        setStatus("idle");
      }
    }
  }, []);

  const replayMessage = useCallback(async (text: string) => {
    const myId = ++playIdRef.current;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    setStatus("speaking");

    try {
      const blob = await textToSpeech(text, ttsVoiceRef.current, ttsSpeedRef.current);
      if (playIdRef.current !== myId) return;

      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;

      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => resolve());
      });
    } catch {
      // Non-fatal.
    } finally {
      if (playIdRef.current === myId) setStatus("idle");
    }
  }, []);

  const sendToAI = useCallback(
    async (userText: string) => {
      const userMsg: Message = { role: "user", content: userText };
      const updated = [...messagesRef.current, userMsg];
      messagesRef.current = updated;
      setMessages([...updated]);
      setError("");
      setStatus("thinking");
      setSuggestions([]);

      try {
        const res = await sendConversationMessage(userText, documentId);
        const aiMsg: Message = { role: "assistant", content: res.response };
        const final = [...updated, aiMsg];
        messagesRef.current = final;
        setMessages([...final]);
        setSuggestions(res.suggestions || []);
        await playTts(res.response);
      } catch (e: unknown) {
        setError((e as Error).message);
        setStatus("idle");
      }
    },
    [documentId, playTts]
  );

  useEffect(() => {
    let mounted = true;
    const key = documentId ?? LOCAL_GREETING_KEY;
    const cached = localGreetingCache.get(key);

    getConversationHistory(documentId)
      .then((history) => {
        if (!mounted) return;

        if (history.messages.length > 0) {
          messagesRef.current = history.messages as Message[];
          setMessages(history.messages as Message[]);
          setStatus("idle");
          return;
        }

        const greeting =
          cached ??
          ({
            role: "assistant" as const,
            content: documentTitle
              ? `Hi! I am Sam. Tap the mic and tell me what you thought about "${documentTitle}".`
              : "Hi! I am Sam. Tap the mic and tell me what you practiced today.",
          } as Message);

        if (!cached) {
          localGreetingCache.set(key, greeting);
        }

        messagesRef.current = [greeting];
        setMessages([greeting]);
        setStatus("idle");
      })
      .catch(() => {
        if (!mounted) return;

        const greeting =
          cached ??
          ({
            role: "assistant" as const,
            content: documentTitle
              ? `Hi! I am Sam. Tap the mic and tell me what you thought about "${documentTitle}".`
              : "Hi! I am Sam. Tap the mic and tell me what you practiced today.",
          } as Message);

        if (!cached) {
          localGreetingCache.set(key, greeting);
        }

        messagesRef.current = [greeting];
        setMessages([greeting]);
        setStatus("idle");
      });

    setError("");

    return () => {
      mounted = false;
      playIdRef.current++;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [documentId, documentTitle]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, status]);

  const startRecording = useCallback(async () => {
    if (recordingStartInProgressRef.current) return;
    if (recorderRef.current?.state === "recording") return;

    recordingStartInProgressRef.current = true;
    setError("");

    playIdRef.current++;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setMicDenied(true);
      recordingStartInProgressRef.current = false;
      return;
    }
    streamRef.current = stream;

    let recorder: MediaRecorder;
    try {
      const mimeType = getSupportedMimeType();
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      recordingStartInProgressRef.current = false;
      setError("Your browser does not support microphone recording for this app.");
      setStatus("idle");
      return;
    }

    recorderRef.current = recorder;
    chunksRef.current = [];

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };

    recorder.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      recordingStartInProgressRef.current = false;

      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
      chunksRef.current = [];

      setStatus("transcribing");
      try {
        const text = await transcribeAudio(blob, recorder.mimeType || "audio/webm");
        if (text.trim()) {
          await sendToAI(text.trim());
        } else {
          setError("Could not understand audio. Please try again.");
          setStatus("idle");
        }
      } catch (e: unknown) {
        setError((e as Error).message);
        setStatus("idle");
      }
    };

    try {
      recorder.start();
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      recordingStartInProgressRef.current = false;
      setError("Could not start recording. Please try again.");
      setStatus("idle");
      return;
    }

    setStatus("recording");
    recordingStartInProgressRef.current = false;
  }, [sendToAI]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    }
  }, []);

  const handleMicClick = () => {
    if (status === "recording") {
      stopRecording();
    } else if (status === "transcribing") {
      return;
    } else {
      playIdRef.current++;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      startRecording();
    }
  };

  const isActive = status === "recording" || status === "speaking";
  const isBusy = status === "transcribing";

  return (
    <div className="flex flex-col h-full min-h-[520px]">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Speaking Practice</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {documentTitle ? `Talk to Sam about "${documentTitle}"` : "Have a spoken conversation with Sam, your AI tutor"}
          </p>
        </div>
        <button
          onClick={() => setMuted((m) => !m)}
          title={muted ? "Unmute Sam" : "Mute Sam"}
          className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          {muted ? (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
              />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
            </svg>
          ) : (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15.536 8.464a5 5 0 010 7.072M12 6v12m-3.536-9.536a5 5 0 000 7.072M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
              />
            </svg>
          )}
        </button>
      </div>

      {micDenied && (
        <div className="mb-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
          Microphone access was denied. Please allow microphone access in your browser settings and reload the page.
        </div>
      )}

      <div className="flex-1 overflow-y-auto space-y-4 pb-4 pr-1" style={{ maxHeight: 340 }}>
        {messages.map((msg, i) => (
          <div key={i} className={`flex items-end gap-2 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            {msg.role === "assistant" && (
              <div className="shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white text-xs font-bold">
                S
              </div>
            )}
            <div className="flex flex-col gap-1" style={{ maxWidth: "78%" }}>
              <div
                className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-blue-600 text-white rounded-br-sm"
                    : "bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 border border-gray-200 dark:border-gray-700 rounded-bl-sm shadow-sm"
                }`}
              >
                {msg.content}
              </div>
              {msg.role === "assistant" && (
                <button
                  onClick={() => replayMessage(msg.content)}
                  disabled={isBusy || status === "recording"}
                  className="self-start text-xs text-gray-400 hover:text-blue-500 transition-colors disabled:opacity-40 px-1"
                >
                  ▶ replay
                </button>
              )}
            </div>
            {msg.role === "user" && (
              <div className="shrink-0 w-8 h-8 rounded-full bg-gray-300 dark:bg-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-200 text-xs font-bold">
                You
              </div>
            )}
          </div>
        ))}

        {(status === "thinking" || status === "transcribing") && (
          <div className="flex items-end gap-2 justify-start">
            <div className="shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white text-xs font-bold">
              S
            </div>
            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
              <div className="flex gap-1 items-center h-4">
                <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:0ms]" />
                <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:150ms]" />
                <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:300ms]" />
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="text-center">
            <p className="text-sm text-red-500 bg-red-50 dark:bg-red-900/20 rounded-lg px-4 py-2 inline-block">{error}</p>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="flex flex-col items-center gap-3 pt-4 border-t border-gray-200 dark:border-gray-700">
        {suggestions.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2">
            {suggestions.map((s, i) => (
              <button
                key={`${s}-${i}`}
                onClick={() => sendToAI(s)}
                className="text-xs px-3 py-1.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 dark:hover:text-blue-300 transition"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <div className="relative">
          {isActive && <span className="absolute inset-0 rounded-full animate-ping bg-blue-400 opacity-30" />}
          <button
            onClick={handleMicClick}
            disabled={isBusy}
            title={StatusLabel[status]}
            className={`relative w-20 h-20 rounded-full flex items-center justify-center transition-all duration-200 shadow-lg ${
              isBusy
                ? "bg-gray-300 dark:bg-gray-700 cursor-not-allowed"
                : status === "recording"
                  ? "bg-red-500 hover:bg-red-600 scale-110"
                  : status === "speaking"
                    ? "bg-indigo-500 hover:bg-indigo-600"
                    : status === "thinking"
                      ? "bg-blue-400 hover:bg-blue-500 hover:scale-105"
                      : "bg-blue-600 hover:bg-blue-700 hover:scale-105"
            }`}
          >
            {isBusy ? (
              <svg className="w-8 h-8 text-gray-500 dark:text-gray-300 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            ) : status === "recording" ? (
              <svg className="w-8 h-8 text-white" fill="currentColor" viewBox="0 0 24 24">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            ) : (
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4M12 3a4 4 0 014 4v4a4 4 0 01-8 0V7a4 4 0 014-4z"
                />
              </svg>
            )}
          </button>
        </div>
        <p
          className={`text-sm font-medium ${
            status === "recording"
              ? "text-red-500"
              : status === "speaking"
                ? "text-indigo-500"
                : isBusy
                  ? "text-gray-400"
                  : "text-gray-500 dark:text-gray-400"
          }`}
        >
          {StatusLabel[status]}
        </p>
      </div>
    </div>
  );
}
