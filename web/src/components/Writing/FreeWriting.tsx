import { useEffect, useState } from "react";
import { checkWriting, getSettings } from "../../api/client";

interface WritingError {
  original: string;
  corrected: string;
  explanation: string;
}

interface FeedbackResult {
  score: number;
  overall: string;
  errors: WritingError[];
  strengths: string[];
  tips: string[];
}

export default function FreeWriting() {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<FeedbackResult | null>(null);
  const [submitMode, setSubmitMode] = useState<"enter" | "ctrl_enter">("enter");

  useEffect(() => {
    getSettings()
      .then((settings) => {
        setSubmitMode(settings.writing_submit_mode ?? "enter");
      })
      .catch(() => {
        setSubmitMode("enter");
      });
  }, []);

  const handleCheck = async () => {
    if (!text.trim() || loading) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const feedback = await checkWriting(text.trim());
      setResult(feedback);
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const scoreColor = (score: number) => {
    if (score >= 85) return "text-green-600 dark:text-green-400";
    if (score >= 65) return "text-yellow-600 dark:text-yellow-400";
    return "text-red-600 dark:text-red-400";
  };

  const scoreLabel = (score: number) => {
    if (score >= 90) return "Excellent!";
    if (score >= 75) return "Good job!";
    if (score >= 60) return "Keep practicing!";
    return "Needs work";
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (loading) return;

    const isSubmitByEnter = submitMode === "enter" && e.key === "Enter" && !e.shiftKey;
    const isSubmitByCtrlEnter =
      submitMode === "ctrl_enter" && e.key === "Enter" && (e.ctrlKey || e.metaKey);

    if (isSubmitByEnter || isSubmitByCtrlEnter) {
      e.preventDefault();
      void handleCheck();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold text-gray-800 dark:text-gray-100 mb-1">
          Write anything in English
        </h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Write a paragraph, a short story, or your thoughts — the AI will review your grammar, vocabulary, and style.
        </p>
      </div>

      {/* Text input */}
      <div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading}
          placeholder="Start writing here... (e.g., 'Yesterday I went to the store and buyed some apples...')"
          rows={7}
          className="w-full resize-none rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 px-4 py-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500 transition disabled:opacity-50"
        />
        <div className="flex items-center justify-between mt-2">
          <span className="text-xs text-gray-400">
            {text.length} characters • {submitMode === "enter" ? "Enter to submit, Shift+Enter for new line" : "Ctrl/Cmd+Enter to submit"}
          </span>
          <button
            onClick={handleCheck}
            disabled={loading || text.trim().length < 10}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white rounded-lg px-5 py-2 text-sm font-medium transition-colors"
          >
            {loading ? "Checking..." : "Check my writing →"}
          </button>
        </div>
      </div>

      {error && (
        <p className="text-sm text-red-500 bg-red-50 dark:bg-red-900/20 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      {/* Results */}
      {result && (
        <div className="space-y-5 animate-fade-in">
          {/* Score banner */}
          <div className="flex items-center gap-5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl px-6 py-5">
            <div className="text-center">
              <div className={`text-4xl font-bold ${scoreColor(result.score)}`}>{result.score}</div>
              <div className="text-xs text-gray-400 mt-0.5">/ 100</div>
            </div>
            <div>
              <div className={`text-base font-semibold ${scoreColor(result.score)}`}>
                {scoreLabel(result.score)}
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-300 mt-1 leading-relaxed">
                {result.overall}
              </p>
            </div>
          </div>

          {/* Strengths */}
          {result.strengths.length > 0 && (
            <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl p-4">
              <h4 className="text-sm font-semibold text-green-700 dark:text-green-400 mb-2">
                ✅ What you did well
              </h4>
              <ul className="space-y-1">
                {result.strengths.map((s, i) => (
                  <li key={i} className="text-sm text-green-700 dark:text-green-300">
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Errors */}
          {result.errors.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
                🔍 Corrections ({result.errors.length})
              </h4>
              <div className="space-y-3">
                {result.errors.map((err, i) => (
                  <div
                    key={i}
                    className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-4"
                  >
                    <div className="flex flex-wrap gap-3 mb-2 items-start">
                      <span className="text-sm bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 px-2 py-0.5 rounded line-through">
                        {err.original}
                      </span>
                      <span className="text-gray-400 text-sm">→</span>
                      <span className="text-sm bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 px-2 py-0.5 rounded font-medium">
                        {err.corrected}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                      {err.explanation}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* No errors */}
          {result.errors.length === 0 && (
            <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl p-4 text-center">
              <p className="text-sm font-medium text-green-700 dark:text-green-400">
                🎉 No significant errors found — great work!
              </p>
            </div>
          )}

          {/* Tips */}
          {result.tips.length > 0 && (
            <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-xl p-4">
              <h4 className="text-sm font-semibold text-blue-700 dark:text-blue-400 mb-2">
                💡 Tips to improve
              </h4>
              <ul className="space-y-1">
                {result.tips.map((tip, i) => (
                  <li key={i} className="text-sm text-blue-700 dark:text-blue-300">
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Try again */}
          <div className="text-center">
            <button
              onClick={() => { setResult(null); setText(""); }}
              className="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 underline"
            >
              Write something else
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
