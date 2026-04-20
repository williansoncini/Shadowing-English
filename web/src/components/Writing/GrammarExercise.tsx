import { useEffect, useRef, useState } from "react";
import { checkExerciseItem, getExerciseBatch, getReinforcementBatch, getSettings } from "../../api/client";
import { GRAMMAR_TOPICS, type ExerciseItem, type ExerciseItemFeedback, type ExerciseType } from "../../types";

type LocalExercise = ExerciseItem & {
  userAnswer: string;
  feedback?: ExerciseItemFeedback;
  checking: boolean;
  detailed: boolean;
  rewarded: boolean;
};

type ExerciseStats = {
  totalXp: number;
  currentStreak: number;
  bestStreak: number;
  completedItems: number;
  perfectItems: number;
};

const EXERCISE_STATS_KEY = "writing:exercise-stats:v1";

const EXERCISE_TYPE_LABELS: Record<ExerciseType, string> = {
  writing: "✍️ Writing",
  autocomplete: "🧩 Autocomplete",
  multiple_choice: "✅ Multiple Choice",
};

export default function GrammarExercise() {
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [count, setCount] = useState(12);
  const [exerciseTypes, setExerciseTypes] = useState<ExerciseType[]>(["writing", "autocomplete", "multiple_choice"]);
  const [items, setItems] = useState<LocalExercise[]>([]);
  const [loading, setLoading] = useState(false);
  const [reinforcementLoading, setReinforcementLoading] = useState(false);
  const [error, setError] = useState("");
  const [submitMode, setSubmitMode] = useState<"enter" | "ctrl_enter">("enter");
  const [reinforcementSummary, setReinforcementSummary] = useState<{ topic: string; mistakes: number }[]>([]);
  const [reinforcementPoolSize, setReinforcementPoolSize] = useState<number | null>(null);
  const [sessionXp, setSessionXp] = useState(0);
  const [stats, setStats] = useState<ExerciseStats>({
    totalXp: 0,
    currentStreak: 0,
    bestStreak: 0,
    completedItems: 0,
    perfectItems: 0,
  });
  const itemsRef = useRef<LocalExercise[]>([]);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const inputRefs = useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | null>>({});

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(EXERCISE_STATS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      setStats({
        totalXp: Number(parsed.totalXp) || 0,
        currentStreak: Number(parsed.currentStreak) || 0,
        bestStreak: Number(parsed.bestStreak) || 0,
        completedItems: Number(parsed.completedItems) || 0,
        perfectItems: Number(parsed.perfectItems) || 0,
      });
    } catch {
      // Ignore malformed local stats and keep defaults.
    }
  }, []);

  useEffect(() => {
    getSettings()
      .then((settings) => {
        setSubmitMode(settings.writing_submit_mode ?? "enter");
      })
      .catch(() => {
        setSubmitMode("enter");
      });
  }, []);

  const updateStats = (updater: (prev: ExerciseStats) => ExerciseStats) => {
    setStats((prev) => {
      const next = updater(prev);
      localStorage.setItem(EXERCISE_STATS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const completedCount = items.filter((i) => i.feedback).length;
  const progress = items.length ? Math.round((completedCount / items.length) * 100) : 0;

  const toggleType = (type: ExerciseType) => {
    setExerciseTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  const applyPreset = (preset: "mixed" | ExerciseType) => {
    if (preset === "mixed") {
      setExerciseTypes(["writing", "autocomplete", "multiple_choice"]);
      return;
    }
    setExerciseTypes([preset]);
  };

  const handleGenerate = async () => {
    if (exerciseTypes.length === 0 || loading) return;
    setLoading(true);
    setError("");
    setItems([]);
    setSessionXp(0);
    setReinforcementSummary([]);
    setReinforcementPoolSize(null);
    try {
      const batch = await getExerciseBatch({
        topic: selectedTopic,
        count,
        exercise_types: exerciseTypes,
      });
      const mapped: LocalExercise[] = batch.items.map((item) => ({
        ...item,
        userAnswer: "",
        checking: false,
        detailed: false,
        rewarded: false,
      }));
      setItems(mapped);
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateReinforcement = async () => {
    if (reinforcementLoading || loading || exerciseTypes.length === 0) return;
    setReinforcementLoading(true);
    setError("");
    setItems([]);
    setSessionXp(0);

    try {
      const batch = await getReinforcementBatch({
        count,
        exercise_types: exerciseTypes,
      });
      const mapped: LocalExercise[] = batch.items.map((item) => ({
        ...item,
        userAnswer: "",
        checking: false,
        detailed: false,
        rewarded: false,
      }));
      setItems(mapped);
      setSelectedTopic(batch.topic === "General Grammar" ? null : batch.topic);
      setReinforcementSummary(batch.summary);
      setReinforcementPoolSize(batch.error_pool_size);
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setReinforcementLoading(false);
    }
  };

  const updateItem = (id: string, patch: Partial<LocalExercise>) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  };

  const focusNextExercise = (currentId: string) => {
    const all = itemsRef.current;
    const currentIndex = all.findIndex((item) => item.id === currentId);
    if (currentIndex < 0) return;

    const nextPending = all.slice(currentIndex + 1).find((item) => !item.feedback);
    const fallback = all[currentIndex + 1];
    const target = nextPending ?? fallback;
    if (!target) return;

    cardRefs.current[target.id]?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => {
      inputRefs.current[target.id]?.focus();
    }, 120);
  };

  const handleCheck = async (
    item: LocalExercise,
    detailLevel: "short" | "detailed" = "short",
    answerOverride?: string
  ) => {
    const answer = (answerOverride ?? item.userAnswer).trim();
    if (!answer || item.checking) return;
    if (answerOverride !== undefined && answerOverride !== item.userAnswer) {
      updateItem(item.id, { userAnswer: answerOverride });
    }

    updateItem(item.id, { checking: true });
    setError("");
    try {
      const feedback = await checkExerciseItem({
        exercise_type: item.exercise_type,
        prompt: item.prompt,
        topic: selectedTopic,
        user_answer: answer,
        solution: item.solution ?? undefined,
        detail_level: detailLevel,
        feedback_language: "mixed",
      });

      const isFirstReward = !item.rewarded;
      const accepted = feedback.accepted_for_progress ?? feedback.correct;
      if (isFirstReward) {
        const gainedXp = accepted ? (feedback.correct ? (feedback.score >= 90 ? 15 : 12) : 10) : 2;
        setSessionXp((prev) => prev + gainedXp);
        updateStats((prev) => {
          const nextStreak = accepted ? prev.currentStreak + 1 : prev.currentStreak;
          return {
            totalXp: prev.totalXp + gainedXp,
            currentStreak: nextStreak,
            bestStreak: Math.max(prev.bestStreak, nextStreak),
            completedItems: prev.completedItems + 1,
            perfectItems: prev.perfectItems + (feedback.score >= 90 ? 1 : 0),
          };
        });
      }

      updateItem(item.id, {
        feedback,
        detailed: detailLevel === "detailed",
        rewarded: item.rewarded || isFirstReward,
      });

      if (detailLevel === "short") {
        focusNextExercise(item.id);
      }
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      updateItem(item.id, { checking: false });
    }
  };

  const handleWritingKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    item: LocalExercise
  ) => {
    if (item.checking) return;

    const isSubmitByEnter = submitMode === "enter" && e.key === "Enter" && !e.shiftKey;
    const isSubmitByCtrlEnter =
      submitMode === "ctrl_enter" && e.key === "Enter" && (e.ctrlKey || e.metaKey);

    if (isSubmitByEnter || isSubmitByCtrlEnter) {
      e.preventDefault();
      void handleCheck(item, "short", e.currentTarget.value);
    }
  };

  const scoreColor = (score: number) => {
    if (score >= 85) return "text-green-600 dark:text-green-400";
    if (score >= 65) return "text-yellow-600 dark:text-yellow-400";
    return "text-red-600 dark:text-red-400";
  };

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl px-4 py-3">
          <div className="text-xs opacity-80">Total XP</div>
          <div className="text-2xl font-bold">{stats.totalXp}</div>
        </div>
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3">
          <div className="text-xs text-gray-400">Current Streak</div>
          <div className="text-2xl font-bold text-orange-500">{stats.currentStreak}</div>
        </div>
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3">
          <div className="text-xs text-gray-400">Best Streak</div>
          <div className="text-2xl font-bold text-emerald-500">{stats.bestStreak}</div>
        </div>
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3">
          <div className="text-xs text-gray-400">Completed</div>
          <div className="text-2xl font-bold text-gray-700 dark:text-gray-100">{stats.completedItems}</div>
        </div>
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3">
          <div className="text-xs text-gray-400">Session XP</div>
          <div className="text-2xl font-bold text-blue-500">+{sessionXp}</div>
        </div>
      </div>

      <div>
        <h3 className="text-base font-semibold text-gray-800 dark:text-gray-100 mb-1">
          Quick Exercises
        </h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Generate a short mixed set (10–20) and get fast feedback with hints.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-gray-500 dark:text-gray-400 mr-1">Mode:</span>
        <button
          onClick={() => applyPreset("mixed")}
          className={`px-3 py-1.5 rounded-full text-xs border transition ${
            exerciseTypes.length === 3
              ? "bg-blue-600 text-white border-blue-600"
              : "border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400"
          }`}
        >
          Mixed
        </button>
        <button
          onClick={() => applyPreset("writing")}
          className={`px-3 py-1.5 rounded-full text-xs border transition ${
            exerciseTypes.length === 1 && exerciseTypes[0] === "writing"
              ? "bg-blue-600 text-white border-blue-600"
              : "border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400"
          }`}
        >
          Writing Only
        </button>
        <button
          onClick={() => applyPreset("autocomplete")}
          className={`px-3 py-1.5 rounded-full text-xs border transition ${
            exerciseTypes.length === 1 && exerciseTypes[0] === "autocomplete"
              ? "bg-blue-600 text-white border-blue-600"
              : "border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400"
          }`}
        >
          Autocomplete Only
        </button>
        <button
          onClick={() => applyPreset("multiple_choice")}
          className={`px-3 py-1.5 rounded-full text-xs border transition ${
            exerciseTypes.length === 1 && exerciseTypes[0] === "multiple_choice"
              ? "bg-blue-600 text-white border-blue-600"
              : "border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400"
          }`}
        >
          Multiple Choice Only
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <button
          onClick={() => setSelectedTopic(null)}
          className={`group text-left p-4 border rounded-xl transition-all ${
            selectedTopic === null
              ? "border-blue-400 bg-blue-50 dark:bg-blue-900/30"
              : "bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-blue-400"
          }`}
        >
          <div className="text-xl mb-1.5">🎲</div>
          <div className="text-sm font-medium text-gray-800 dark:text-gray-100">Mixed</div>
          <div className="text-xs text-gray-400 mt-0.5">Any topic</div>
        </button>
        {GRAMMAR_TOPICS.map((topic) => (
          <button
            key={topic.id}
            onClick={() => setSelectedTopic(topic.label)}
            className={`group text-left p-4 border rounded-xl transition-all ${
              selectedTopic === topic.label
                ? "border-blue-400 bg-blue-50 dark:bg-blue-900/30"
                : "bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-blue-400"
            }`}
          >
            <div className="text-xl mb-1.5">{topic.icon}</div>
            <div className="text-sm font-medium text-gray-800 dark:text-gray-100">{topic.label}</div>
            <div className="text-xs text-gray-400 mt-0.5">{topic.description}</div>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
          <span>Types:</span>
          {(["writing", "autocomplete", "multiple_choice"] as ExerciseType[]).map((t) => (
            <button
              key={t}
              onClick={() => toggleType(t)}
              className={`px-3 py-1.5 rounded-full text-xs border transition ${
                exerciseTypes.includes(t)
                  ? "bg-blue-600 text-white border-blue-600"
                  : "border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400"
              }`}
            >
              {EXERCISE_TYPE_LABELS[t]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
          <span>Count:</span>
          <input
            type="range"
            min={10}
            max={20}
            step={1}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            className="w-32 accent-blue-600"
          />
          <span className="text-xs tabular-nums w-6 text-center">{count}</span>
        </div>

        <button
          onClick={handleGenerate}
          disabled={loading || exerciseTypes.length === 0}
          className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white rounded-lg px-5 py-2 text-sm font-medium transition-colors"
        >
          {loading ? "Generating..." : "Generate set"}
        </button>

        <button
          onClick={handleGenerateReinforcement}
          disabled={reinforcementLoading || loading || exerciseTypes.length === 0}
          className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white rounded-lg px-5 py-2 text-sm font-medium transition-colors"
        >
          {reinforcementLoading ? "Building reinforcement..." : "Generate reinforcement"}
        </button>
      </div>

      {(reinforcementPoolSize ?? 0) > 0 && reinforcementSummary.length > 0 && (
        <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          <div className="font-medium mb-1">
            Reinforcement mode loaded from {reinforcementPoolSize} recent mistakes.
          </div>
          <div className="text-xs">
            {reinforcementSummary.map((item) => `${item.topic} (${item.mistakes})`).join(" • ")}
          </div>
        </div>
      )}

      {error && (
        <p className="text-sm text-red-500 bg-red-50 dark:bg-red-900/20 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      {items.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-600 dark:text-gray-300">
              Progress: {completedCount}/{items.length}
            </div>
            <div className="text-xs text-gray-400">{progress}%</div>
          </div>
          <div className="h-2 bg-gray-100 dark:bg-gray-800 rounded-full">
            <div className="h-full bg-blue-500 rounded-full transition-all" style={{ width: `${progress}%` }} />
          </div>
          {completedCount === items.length && (
            <div className="text-sm bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg px-4 py-3">
              Nice run! You finished the set and earned +{sessionXp} XP.
            </div>
          )}
        </div>
      )}

      {items.length > 0 && (
        <div className="space-y-6">
          {items.map((item, idx) => (
            <div
              key={item.id}
              ref={(el) => {
                cardRefs.current[item.id] = el;
              }}
              className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl p-5"
            >
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs text-gray-400">Exercise {idx + 1}</div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-300 uppercase tracking-wide">
                    {item.difficulty}
                  </span>
                  <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                    {EXERCISE_TYPE_LABELS[item.exercise_type]}
                  </div>
                </div>
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-300 mb-2">{item.instructions}</p>
              <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-4 mb-3">
                <p className="text-sm text-gray-800 dark:text-gray-100 whitespace-pre-wrap">
                  {item.prompt}
                </p>
                {item.explanation && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Hint: {item.explanation}</p>
                )}
              </div>

              {item.exercise_type === "multiple_choice" && (
                <div className="grid sm:grid-cols-2 gap-2">
                  {item.choices.map((choice) => (
                    <button
                      key={choice}
                      onClick={() => {
                        updateItem(item.id, { userAnswer: choice });
                        void handleCheck(item, "short", choice);
                      }}
                      className={`text-sm px-3 py-2 rounded-lg border transition ${
                        item.userAnswer === choice
                          ? "bg-blue-600 text-white border-blue-600"
                          : "border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300"
                      }`}
                    >
                      {choice}
                    </button>
                  ))}
                </div>
              )}

              {item.exercise_type === "autocomplete" && (
                <input
                  ref={(el) => {
                    inputRefs.current[item.id] = el;
                  }}
                  value={item.userAnswer}
                  onChange={(e) => updateItem(item.id, { userAnswer: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !item.checking) {
                      e.preventDefault();
                      void handleCheck(item, "short", e.currentTarget.value);
                    }
                  }}
                  placeholder="Type the missing words..."
                  className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              )}

              {item.exercise_type === "writing" && (
                <textarea
                  ref={(el) => {
                    inputRefs.current[item.id] = el;
                  }}
                  value={item.userAnswer}
                  onChange={(e) => updateItem(item.id, { userAnswer: e.target.value })}
                  onKeyDown={(e) => handleWritingKeyDown(e, item)}
                  rows={4}
                  placeholder="Write 1-2 short sentences..."
                  className="w-full resize-none rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-4 py-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              )}

              <div className="flex items-center justify-between mt-3">
                <div className="text-xs text-gray-400">
                  {item.feedback ? "Checked" : "Not checked yet"}
                </div>
                <button
                  onClick={() => handleCheck(item)}
                  disabled={item.checking || item.userAnswer.trim().length < 1}
                  className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white rounded-lg px-4 py-2 text-xs font-medium transition-colors"
                >
                  {item.checking ? "Checking..." : "Check"}
                </button>
              </div>

              {item.exercise_type === "writing" && (
                <p className="mt-2 text-[11px] text-gray-400">
                  {submitMode === "enter"
                    ? "Shortcut: Enter submits, Shift+Enter adds new line"
                    : "Shortcut: Ctrl/Cmd+Enter submits"}
                </p>
              )}

              {item.feedback && (
                <div className="mt-4 space-y-3">
                  <div className="flex items-center gap-4 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3">
                    <div className={`text-2xl font-bold ${scoreColor(item.feedback.score)}`}>
                      {item.feedback.score}
                    </div>
                    <div>
                      <div className={`text-sm font-semibold ${item.feedback.accepted_for_progress ? "text-green-600 dark:text-green-400" : "text-amber-600 dark:text-amber-400"}`}>
                        {item.feedback.correct
                          ? "✅ Correct"
                          : item.feedback.accepted_for_progress
                            ? "✅ Accepted - keep going"
                            : "Almost there"}
                      </div>
                      <p className="text-sm text-gray-600 dark:text-gray-300">{item.feedback.feedback}</p>
                    </div>
                  </div>

                  {item.feedback.hint && (
                    <div className="text-sm text-amber-600 dark:text-amber-400">💡 {item.feedback.hint}</div>
                  )}

                  {item.feedback.corrected_answer && (
                    <div className="bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-3">
                      <div className="text-xs text-gray-400 mb-1">Suggested answer:</div>
                      <p className="text-sm text-gray-700 dark:text-gray-200 whitespace-pre-wrap">
                        {item.feedback.corrected_answer}
                      </p>
                    </div>
                  )}

                  {item.feedback.details && (
                    <div className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                      {item.feedback.details}
                    </div>
                  )}

                  {item.feedback.grammar_rule_applied && (
                    <div className="text-xs text-indigo-500 dark:text-indigo-300">
                      Rule: {item.feedback.grammar_rule_applied}
                    </div>
                  )}

                  {!item.detailed && (
                    <button
                      onClick={() => handleCheck(item, "detailed")}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Want more detail?
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
