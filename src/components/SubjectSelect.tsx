"use client";

/**
 * OS-CAT-04: выбор предмета (`subjects.id`) для своих материалов.
 *
 * Предмет в API — строка `subjects`, и у одного слага их несколько (по семестрам).
 * Список берётся из `/subjects`: он уже схлопнут по слагу (`pickBestSubjectRow`),
 * то есть отдаёт именно тот id, на котором лежат модули, тесты и контент.
 * Выбор необязательный: пустая строка = «без предмета» (`subject_id: null`).
 *
 * Слаг тоже отдаётся наружу: старые маршруты (`/my-lectures`, `/card-packs`)
 * требуют его отдельным полем, и брать его из того же выбора честнее, чем
 * печатать руками второй раз.
 */
import { useEffect, useState } from "react";
import { listSubjects } from "@/lib/api/subjects";

export type SubjectOption = {
  id: string;
  name: string;
  slug: string;
  course_number: number | null;
};

export function SubjectSelect({
  value,
  onChange,
  label = "Предмет",
  emptyLabel = "— без предмета —",
  testId = "subject-select",
  id,
  disabled = false,
}: {
  value: string;
  onChange: (value: string, option: SubjectOption | null) => void;
  label?: string;
  emptyLabel?: string;
  testId?: string;
  id?: string;
  disabled?: boolean;
}) {
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void listSubjects().then((result: any) => {
      if (!alive) return;
      setLoading(false);
      if (!result?.ok) return;
      const items = Array.isArray(result.data?.items) ? result.data.items : [];
      setSubjects(
        items
          .map((item: any) => ({
            id: String(item?.id || ""),
            name: String(item?.name || item?.slug || ""),
            slug: String(item?.slug || ""),
            course_number: item?.course_number ?? null,
          }))
          .filter((item: SubjectOption) => item.id),
      );
    });
    return () => {
      alive = false;
    };
  }, []);

  // Предмет сохранённого материала может быть скрыт из каталога (архивная
  // строка). Без отдельного пункта select показал бы «без предмета» и стёр бы
  // выбор при первом же сохранении.
  const archived = Boolean(value) && !subjects.some((item) => item.id === value);

  function pick(next: string) {
    onChange(next, subjects.find((item) => item.id === next) ?? null);
  }

  return (
    <label className="text-xs text-[var(--muted)]">
      {label}
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => pick(event.target.value)}
        className="mt-1 block w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--text)] disabled:opacity-50"
        data-testid={testId}
      >
        <option value="">{loading ? "Предметы загружаются…" : emptyLabel}</option>
        {archived && <option value={value}>Предмет скрыт из каталога</option>}
        {subjects.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
            {item.course_number ? ` · ${item.course_number} курс` : ""}
          </option>
        ))}
      </select>
      {!loading && subjects.length === 0 && (
        <span className="mt-1 block text-[11px] text-[var(--muted)]" data-testid={`${testId}-empty`}>
          Предметы не загрузились или каталог пуст — предмет можно не указывать.
        </span>
      )}
    </label>
  );
}
