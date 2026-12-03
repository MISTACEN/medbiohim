"use client";

/** Вкладки коллоквиума. Вид вынесен в тип — им управляет Colloquium.tsx. */
export type ColloquiumView = "topics" | "questions" | "tasks" | "testBank" | "quiz";

const TABS: { id: ColloquiumView; label: string }[] = [
  { id: "topics", label: "Темы" },
  { id: "questions", label: "Вопросы и ответы" },
  { id: "tasks", label: "Ситуационные задачи" },
  { id: "testBank", label: "Банк тестов" },
  { id: "quiz", label: "Проверочный тест" },
];

export default function TabNav({ view, onChange, counts }: {
  view: ColloquiumView;
  onChange: (view: ColloquiumView) => void;
  counts: { testBank: number };
}) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Разделы коллоквиума">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          aria-current={view === tab.id ? "page" : undefined}
          className={
            "min-h-11 rounded-xl border px-4 text-sm font-bold transition " +
            (view === tab.id
              ? "border-[var(--primary)] bg-[var(--primary)] text-white"
              : "border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--text)]")
          }
        >
          {tab.id === "testBank" ? tab.label + " (" + counts.testBank + ")" : tab.label}
        </button>
      ))}
    </nav>
  );
}
