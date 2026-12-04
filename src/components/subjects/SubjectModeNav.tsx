"use client";

/**
 * Точные режимы раздела («Тесты / База вопросов», «Лекции / Материалы»).
 *
 * B-157: раньше это была вторая строка вкладок под первой — четыре уровня
 * меню подряд до первого действия. Теперь режим выбирается внутри панели,
 * компактным сегментом, и визуального «второго этажа» вкладок нет.
 *
 * Это не tablist: на странице ровно один ряд вкладок (B-229 — связка
 * tab ↔ tabpanel). Переключатель режима — кнопки с aria-pressed.
 */
import type { TabId } from "@/components/subjects/tabs-config";

export function SubjectModeNav({
  items,
  active,
  onSelect,
  label = "Режим раздела",
}: {
  items: { id: TabId; label: string }[];
  active: TabId;
  onSelect: (id: TabId) => void;
  label?: string;
}) {
  // Один режим — переключать нечего, лишняя строка только отнимает экран.
  if (items.length < 2) return null;

  return (
    <div
      role="group"
      aria-label={label}
      className="mb-4 inline-flex max-w-full flex-wrap gap-1 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-1"
    >
      {items.map((item) => {
        const selected = active === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(item.id)}
            className={
              "inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)] " +
              (selected
                ? "bg-[var(--primary-dark)] text-[var(--on-primary)] shadow-sm"
                : "text-[var(--muted)] hover:bg-[var(--primary-soft)] hover:text-[var(--text)]")
            }
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
