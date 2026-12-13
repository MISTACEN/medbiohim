"use client";

import { Play } from "lucide-react";

export type TopicGroup = {
  id: string;
  title: string;
  topics: Array<{ id: string; title: string; count: number; solved?: number | null }>;
};

/**
 * Фильтры банка вопросов: тип задания и тема с подписью «решено».
 *
 * Вынесены из SubjectQuestionBank — файл перерос архитектурный бюджет
 * (600 строк), а сам фильтр самостоятелен: знает только список групп и
 * выбранную тему.
 */
export function KindFilter({
  kinds,
  value,
  counts,
  onChange,
}: {
  kinds: Array<{ value: string; label: string }>;
  value: string;
  counts: Record<string, number>;
  onChange: (value: string) => void;
}) {
  return (
    <>
      {kinds.map((option) => {
        const active = value === option.value;
        const count = counts[option.value];
        return (
          <button
            key={option.value || "all"}
            type="button"
            onClick={() => onChange(option.value)}
            className={
              "inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition " +
              (active ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")
            }
          >
            {option.label}
            {count != null && <span className={active ? "text-indigo-100" : "text-slate-400"}>{count}</span>}
          </button>
        );
      })}
    </>
  );
}

export function TopicFilter({
  groups,
  value,
  onChange,
  onPractice,
}: {
  groups: TopicGroup[];
  value: string;
  onChange: (value: string) => void;
  onPractice: () => void;
}) {
  if (!groups.length) return null;
  const selected = groups.flatMap((group) => group.topics).find((topic) => topic.id === value);
  return (
    <>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-[36px] rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 outline-none"
        aria-label="Фильтр по теме"
      >
        <option value="">Все темы</option>
        {groups.map((group) => (
          <optgroup key={group.id} label={group.title}>
            {group.topics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.title} ({topic.count}
                {typeof topic.solved === "number" ? ` · решено ${topic.solved}` : ""})
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {selected && typeof selected.solved === "number" && selected.count > 0 && (
        // Ф9-04: полоска mastery прямо у выбранной темы — «42 из 128» видно
        // без перехода на отдельную страницу прогресса. Цвет по доле: зелёный
        // от 70%, жёлтый от 30%, иначе нейтральный. solved === null значит
        // «посчитать не смогли» — тогда полоски нет, а не «0 из 128».
        <div className="flex w-full items-center gap-2 sm:w-auto sm:min-w-[220px]">
          <div
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--status-neutral-bg)]"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={selected.count}
            aria-valuenow={Math.min(selected.solved, selected.count)}
            aria-label={`Решено ${selected.solved} из ${selected.count}`}
          >
            <div
              className={`h-full rounded-full ${
                selected.solved / selected.count >= 0.7
                  ? "bg-[var(--status-ok-fg)]"
                  : selected.solved / selected.count >= 0.3
                    ? "bg-[var(--status-warn-fg)]"
                    : "bg-[var(--status-neutral-fg)]"
              }`}
              style={{ width: `${Math.min(100, Math.round((selected.solved / selected.count) * 100))}%` }}
            />
          </div>
          <span className="whitespace-nowrap text-xs font-medium text-slate-600">
            {selected.solved} из {selected.count}
          </span>
        </div>
      )}
      {selected && (
        <button
          type="button"
          onClick={onPractice}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-indigo-600 px-4 text-xs font-bold text-white"
        >
          <Play className="h-3.5 w-3.5" /> Тренировать тему
        </button>
      )}
    </>
  );
}
