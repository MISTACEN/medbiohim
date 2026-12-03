"use client";

/** Вкладки коллоквиума: отработка, задачи, справочник и ссылки на тесты банка. */
export type ColloquiumView = "practice" | "tasks" | "reference" | "tests";

const TABS: { id: ColloquiumView; label: string }[] = [
  { id: "practice", label: "Отработка" },
  { id: "tasks", label: "Задачи" },
  { id: "reference", label: "Справочник" },
  { id: "tests", label: "Тесты банка" },
];

export default function TabNav({
  view,
  onChange,
  counts,
}: {
  view: ColloquiumView;
  onChange: (view: ColloquiumView) => void;
  counts?: Partial<Record<ColloquiumView, number>>;
}) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Разделы коллоквиума">
      {TABS.map((tab) => {
        const count = counts?.[tab.id];
        const label = count ? `${tab.label} (${count})` : tab.label;
        return (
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
            {label}
          </button>
        );
      })}
    </nav>
  );
}
