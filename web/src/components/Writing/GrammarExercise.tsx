import { useState } from "react";
import { getGrammarExercise, checkExerciseAnswer } from "../../api/client";
import { GRAMMAR_TOPICS } from "../../types";

interface Exercise {
  topic: string;
  explanation: string;
  example: string;
  instructions: string;
  prompt: string;
  hints: string[];
}

interface ExerciseFeedback {
  score: number;
  correct: boolean;
  feedback: string;
  corrected_version: string;
  grammar_errors: { original: string; corrected: string; explanation: string }[];
  well_done: string[];
}

export default function GrammarExercise() {
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [loadingExercise, setLoadingExercise] = useState(false);
  const [userAnswer, setUserAnswer] = useState("");
  const [checkingAnswer, setCheckingAnswer] = useState(false);
  const [feedback, setFeedback] = useState<ExerciseFeedback | null>(null);
  const [error, setError] = useState("");
  const [showHints, setShowHints] = useState(false);

  const handleTopicSelect = async (topic: string) => {
    setSelectedTopic(topic);
    setExercise(null);
    setUserAnswer("");
    setFeedback(null);
    setError("");
    setShowHints(false);
    setLoadingExercise(true);
    try {
      const ex = await getGrammarExercise(topic);
      setExercise(ex);
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setLoadingExercise(false);
    }
  };

  const handleCheckAnswer = async () => {
    if (!exercise || !userAnswer.trim() || checkingAnswer) return;
    setCheckingAnswer(true);
    setError("");
    try {
      const result = await checkExerciseAnswer(
        exercise.topic,
        exercise.prompt,
        userAnswer.trim()
      );
      setFeedback(result);
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setCheckingAnswer(false);
    }
  };

  const handleNewExercise = () => {
    if (selectedTopic) handleTopicSelect(selectedTopic);
  };

  const handleChangeTopic = () => {
    setSelectedTopic(null);
    setExercise(null);
    setFeedback(null);
    setUserAnswer("");
    setError("");
  };

  const scoreColor = (score: number) => {
    if (score >= 85) return "text-green-600 dark:text-green-400";
    if (score >= 65) return "text-yellow-600 dark:text-yellow-400";
    return "text-red-600 dark:text-red-400";
  };

  return (
    <div className="space-y-6">
      {/* Topic selector */}
      {!selectedTopic && (
        <>
          <div>
            <h3 className="text-base font-semibold text-gray-800 dark:text-gray-100 mb-1">
              Choose a grammar topic
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Select a topic and the AI will generate a practical exercise tailored for you.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {GRAMMAR_TOPICS.map((topic) => (
              <button
                key={topic.id}
                onClick={() => handleTopicSelect(topic.label)}
                className="group text-left p-4 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl hover:border-blue-400 dark:hover:border-blue-500 hover:shadow-sm transition-all"
              >
                <div className="text-xl mb-1.5">{topic.icon}</div>
                <div className="text-sm font-medium text-gray-800 dark:text-gray-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                  {topic.label}
                </div>
                <div className="text-xs text-gray-400 mt-0.5">{topic.description}</div>
              </button>
            ))}
          </div>
        </>
      )}

      {/* Loading exercise */}
      {selectedTopic && loadingExercise && (
        <div className="text-center py-12 text-gray-400 dark:text-gray-500">
          <div className="text-2xl mb-2">✏️</div>
          <p className="text-sm">Generating exercise for <strong>{selectedTopic}</strong>...</p>
        </div>
      )}

      {error && (
        <p className="text-sm text-red-500 bg-red-50 dark:bg-red-900/20 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      {/* Exercise */}
      {exercise && !loadingExercise && (
        <div className="space-y-5">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-2.5 py-1 rounded-full">
                {exercise.topic}
              </span>
            </div>
            <button
              onClick={handleChangeTopic}
              className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
            >
              ← Change topic
            </button>
          </div>

          {/* Grammar explanation */}
          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-xl p-4">
            <h4 className="text-sm font-semibold text-blue-700 dark:text-blue-400 mb-2">
              📖 Rule reminder
            </h4>
            <p className="text-sm text-blue-700 dark:text-blue-200 leading-relaxed">
              {exercise.explanation}
            </p>
            <div className="mt-2 pt-2 border-t border-blue-200 dark:border-blue-700">
              <span className="text-xs text-blue-600 dark:text-blue-400 font-medium">Example: </span>
              <span className="text-xs text-blue-700 dark:text-blue-200 italic">{exercise.example}</span>
            </div>
          </div>

          {/* Exercise prompt */}
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
            <h4 className="text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2">
              🎯 Exercise
            </h4>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">{exercise.instructions}</p>
            <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-4">
              <p className="text-sm text-gray-800 dark:text-gray-100 leading-relaxed whitespace-pre-wrap">
                {exercise.prompt}
              </p>
            </div>

            {/* Hints */}
            {exercise.hints.length > 0 && (
              <div className="mt-3">
                {!showHints ? (
                  <button
                    onClick={() => setShowHints(true)}
                    className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                  >
                    💡 Show hints
                  </button>
                ) : (
                  <div className="mt-2 space-y-1">
                    {exercise.hints.map((hint, i) => (
                      <p key={i} className="text-xs text-amber-600 dark:text-amber-400">
                        💡 {hint}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Answer area (only if no feedback yet) */}
          {!feedback && (
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2 block">
                Your answer:
              </label>
              <textarea
                value={userAnswer}
                onChange={(e) => setUserAnswer(e.target.value)}
                disabled={checkingAnswer}
                placeholder="Write your answer here..."
                rows={5}
                className="w-full resize-none rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 px-4 py-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500 transition disabled:opacity-50"
              />
              <div className="flex justify-end mt-2">
                <button
                  onClick={handleCheckAnswer}
                  disabled={checkingAnswer || userAnswer.trim().length < 5}
                  className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white rounded-lg px-5 py-2 text-sm font-medium transition-colors"
                >
                  {checkingAnswer ? "Checking..." : "Check answer →"}
                </button>
              </div>
            </div>
          )}

          {/* User answer + Feedback  */}
          {feedback && (
            <div className="space-y-4 animate-fade-in">
              {/* User's answer shown */}
              <div className="bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4">
                <p className="text-xs text-gray-400 mb-1">Your answer:</p>
                <p className="text-sm text-gray-700 dark:text-gray-200 whitespace-pre-wrap">{userAnswer}</p>
              </div>

              {/* Score */}
              <div className="flex items-center gap-4 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl px-6 py-4">
                <div className="text-center">
                  <div className={`text-3xl font-bold ${scoreColor(feedback.score)}`}>
                    {feedback.score}
                  </div>
                  <div className="text-xs text-gray-400">/ 100</div>
                </div>
                <div>
                  <div className={`text-sm font-semibold ${feedback.correct ? "text-green-600 dark:text-green-400" : "text-amber-600 dark:text-amber-400"}`}>
                    {feedback.correct ? "✅ Correct!" : "Almost there!"}
                  </div>
                  <p className="text-sm text-gray-600 dark:text-gray-300 mt-1 leading-relaxed">
                    {feedback.feedback}
                  </p>
                </div>
              </div>

              {/* Well done */}
              {feedback.well_done.length > 0 && (
                <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl p-4">
                  <h4 className="text-sm font-semibold text-green-700 dark:text-green-400 mb-1.5">✅ Well done</h4>
                  <ul className="space-y-0.5">
                    {feedback.well_done.map((w, i) => (
                      <li key={i} className="text-sm text-green-700 dark:text-green-300">{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Grammar errors */}
              {feedback.grammar_errors.length > 0 && (
                <div>
                  <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    🔍 Grammar corrections
                  </h4>
                  <div className="space-y-2">
                    {feedback.grammar_errors.map((err, i) => (
                      <div key={i} className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-3">
                        <div className="flex flex-wrap gap-2 items-start mb-1">
                          <span className="text-sm bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 px-2 py-0.5 rounded line-through">
                            {err.original}
                          </span>
                          <span className="text-gray-400 text-sm">→</span>
                          <span className="text-sm bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 px-2 py-0.5 rounded font-medium">
                            {err.corrected}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">{err.explanation}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Model answer */}
              {feedback.corrected_version && (
                <div className="bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4">
                  <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    ✨ Suggested version
                  </h4>
                  <p className="text-sm text-gray-600 dark:text-gray-200 leading-relaxed whitespace-pre-wrap">
                    {feedback.corrected_version}
                  </p>
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-3">
                <button
                  onClick={handleNewExercise}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-5 py-2.5 text-sm font-medium transition-colors"
                >
                  New exercise →
                </button>
                <button
                  onClick={handleChangeTopic}
                  className="px-5 py-2.5 rounded-lg border border-gray-300 dark:border-gray-600 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                >
                  Change topic
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
