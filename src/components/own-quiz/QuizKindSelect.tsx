"use client";

/** Выбор формата вопросов: варианты, открытые с эталоном или смесь. */
export type QuizKind = "closed" | "open" | "mixed";

export function QuizKindSelect({ value, onChange }: { value: QuizKind; onChange: (next: QuizKind) => void }) {
  return (
    <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-sm">
      Формат
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as QuizKind)}
        className="rounded-xl border px-2 py-1"
        data-testid="own-quiz-kind"
      >
        <option value="closed">варианты</option>
        <option value="open">открытые</option>
        <option value="mixed">смешанные</option>
      </select>
    </label>
  );
}
