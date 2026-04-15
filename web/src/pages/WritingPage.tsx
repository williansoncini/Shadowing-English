import { useState } from "react";
import FreeWriting from "../components/Writing/FreeWriting";
import GrammarExercise from "../components/Writing/GrammarExercise";

type Tab = "free" | "grammar";

const tabs: { id: Tab; label: string; description: string }[] = [
  { id: "free", label: "✍️ Free Writing", description: "Write freely and get AI feedback" },
  { id: "grammar", label: "📝 Grammar Exercises", description: "Practice specific grammar topics" },
];

export default function WritingPage() {
  const [activeTab, setActiveTab] = useState<Tab>("free");

  return (
    <div>
      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Writing Practice</h1>
        <p className="text-gray-500 dark:text-gray-400 mt-1">
          Improve your English writing with AI-powered feedback and grammar exercises.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-8 bg-gray-100 dark:bg-gray-800 rounded-xl p-1 w-fit">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-5 py-2.5 rounded-lg text-sm font-medium transition-all ${
              activeTab === tab.id
                ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
            }`}
          >
            <span>{tab.label}</span>
            <span className="hidden sm:inline ml-1.5 text-xs font-normal opacity-60">
              — {tab.description}
            </span>
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 shadow-sm">
        {activeTab === "free" && <FreeWriting />}
        {activeTab === "grammar" && <GrammarExercise />}
      </div>
    </div>
  );
}
