"use client";

/**
 * Выбор тем для пула варианта (Ф9-12).
 *
 * Вынесен из страницы `/admin/variants`: там лимит 200 строк на файл, а
 * дерево «модуль → темы» с чекбоксами занимает заметную часть разметки.
 * Тема без вопросов не показывается — сервер её всё равно отфильтрует.
 */
export type TopicGroupView = {
  id: string;
  title: string;
  topics: Array<{ id: string; title: string; count: number }>;
};

export default function VariantTopicPicker({
  groups,
  picked,
  onToggle,
}: {
  groups: TopicGroupView[];
  picked: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div className="mt-2 grid max-h-72 gap-1 overflow-auto pr-1 sm:grid-cols-2 lg:grid-cols-3" data-testid="topic-picker">
      {groups.map((group) => (
        <div key={group.id} className="rounded-xl border border-[var(--border)] p-2">
          <p className="mb-1 text-xs font-bold uppercase text-[var(--muted)]">{group.title}</p>
          {group.topics.map((topic) => (
            <label key={topic.id} className="flex min-h-[36px] items-start gap-2 text-xs">
              <input type="checkbox" checked={picked.includes(topic.id)} onChange={() => onToggle(topic.id)} className="mt-0.5" />
              <span>{topic.title} <span className="text-[var(--muted)]">({topic.count})</span></span>
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}
