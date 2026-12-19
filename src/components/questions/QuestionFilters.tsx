"use client";

import { useMemo, useState } from "react";
import { Play, Search } from "lucide-react";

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
              (active ? "border-indigo-600 bg-[var(--primary-solid)] text-white" : "border-[var(--border)] bg-white text-[var(--muted)] hover:bg-[var(--background)]")
            }
          >
            {option.label}
            {count != null && <span className={active ? "text-indigo-100" : "text-[var(--muted)]"}>{count}</span>}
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
  onPractice: (topicId?: string) => void;
}) {
  const RECENT_KEY = "mbh:recent-topics";
  const [query, setQuery] = useState("");
  // Недавние темы: в предмете бывает 39 тем, и на телефоне нативный список без
  // поиска превращается в листание. Помним три последние — к ним возвращаются
  // чаще всего.
  const [recent, setRecent] = useState<Array<{ id: string; title: string }>>(() => {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter((item) => item && item.id && item.title).slice(0, 3) : [];
    } catch {
      return [];
    }
  });

  const allTopics = groups.flatMap((group) => group.topics);
  const selected = allTopics.find((topic) => topic.id === value);

  // Поиск по теме и модулю: вводишь «кров», остаётся одна-две строки.
  const needle = query.trim().toLowerCase();
  const visibleGroups = useMemo(() => {
    if (!needle) return groups;
    return groups
      .map((group) => ({
        ...group,
        topics: group.topics.filter(
          (topic) =>
            topic.title.toLowerCase().includes(needle) || group.title.toLowerCase().includes(needle),
        ),
      }))
      .filter((group) => group.topics.length > 0);
  }, [groups, needle]);
  const found = visibleGroups.reduce((sum, group) => sum + group.topics.length, 0);

  // «Продолжить» — последняя открытая тренировка этого предмета. Хранится на
  // устройстве (mbh:practice-resume), потому что после звонка или закрытия
  // браузера искать тему заново в списке из 39 — это лишние шаги.
  const RESUME_KEY = "mbh:practice-resume";
  const resume = useMemo(() => {
    try {
      const raw = localStorage.getItem(RESUME_KEY);
      const entry = raw ? JSON.parse(raw) : null;
      if (!entry || !entry.topicId) return null;
      const topic = allTopics.find((item) => item.id === entry.topicId);
      if (!topic) return null;
      const age = Date.now() - Number(entry.at || 0);
      if (!Number.isFinite(age) || age > 7 * 864e5) return null;
      return { ...entry, title: topic.title } as { topicId: string; title: string; at: number };
    } catch {
      return null;
    }
  }, [allTopics]);

  function pick(id: string) {
    onChange(id);
    if (!id) return;
    const topic = allTopics.find((item) => item.id === id);
    if (!topic) return;
    const next = [{ id, title: topic.title }, ...recent.filter((item) => item.id !== id)].slice(0, 3);
    setRecent(next);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* приватный режим */ }
  }

  if (!groups.length) return null;
  return (
    <>
      {resume && !needle && (
        <button
          type="button"
          onClick={() => {
            onChange(resume.topicId);
            onPractice(resume.topicId);
          }}
          data-testid="practice-resume"
          className="inline-flex min-h-[36px] max-w-[14rem] items-center gap-1.5 rounded-full border border-[var(--primary)] bg-[var(--primary-soft)] px-3 text-xs font-bold text-[var(--primary)]"
          title={resume.title}
        >
          <Play className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Продолжить: {resume.title}</span>
        </button>
      )}
      <label className="flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--border)] bg-white px-3 text-xs text-[var(--muted)]">
        <Search className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Найти тему"
          aria-label="Поиск по темам"
          className="min-h-[44px] w-28 bg-transparent text-xs outline-none sm:w-36"
        />
      </label>
      <select
        value={value}
        onChange={(event) => pick(event.target.value)}
        className="min-h-[36px] max-w-[12rem] truncate rounded-full border border-[var(--border)] bg-white px-3 py-1.5 text-xs font-bold text-[var(--muted)] outline-none"
        aria-label="Фильтр по теме"
        // Длинное название темы не должно растягивать полосу фильтров:
        // ширина ограничена, полный текст — в подсказке (У-115).
        title={selected?.title || "Все темы"}
      >
        <option value="">{needle ? `Темы: ${found}` : "Все темы"}</option>
        {visibleGroups.map((group) => (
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
      {!needle && recent.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Недавние темы">
          {recent.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => pick(item.id)}
              className={
                "inline-flex min-h-[36px] max-w-[11rem] items-center truncate rounded-full px-2.5 text-[11px] font-semibold " +
                (value === item.id ? "bg-[var(--primary-solid)] text-white" : "border border-[var(--border)] text-[var(--muted)]")
              }
              title={item.title}
            >
              <span className="truncate">{item.title}</span>
            </button>
          ))}
        </div>
      )}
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
          <span className="whitespace-nowrap text-xs font-medium text-[var(--muted)]">
            {selected.solved} из {selected.count}
          </span>
        </div>
      )}
      {selected && (
        <button
          type="button"
          onClick={() => onPractice()}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--primary-solid)] px-4 text-xs font-bold text-white"
        >
          <Play className="h-3.5 w-3.5" /> Тренировать тему
        </button>
      )}
    </>
  );
}
