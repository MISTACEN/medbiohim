"use client";

/**
 * Навигатор по вопросам: сетка номеров вместо пляшущего ряда.
 *
 * 260 кнопок подряд ломали строку и уводили текущий вопрос за экран. Теперь
 * фиксированная сетка (8/10/12 колонок), компактные ячейки и цвет по результату:
 * зелёный — верно, жёлтый — частично, красный — ошибка, серый — без ответа.
 * На экране прохода вердикта ещё нет — такие ячейки нейтральные.
 */
import type { PreparationController } from "@/components/test-prep/usePreparation";
import type { QuestionView } from "@/components/test-prep/view";
import { mapTone, TONE_CLASS, TONE_LABEL, type MapTone } from "@/components/test-prep/result-tone";

const LEGEND: MapTone[] = ["ok", "partial", "wrong", "self_check", "skipped"];

export function QuestionNavigator({
  page,
  view,
  readOnly = false,
}: {
  page: PreparationController;
  view: Pick<QuestionView, "hideNumbers">;
  /** Итоги: номер не переключает вопрос, а прокручивает к разбору. */
  readOnly?: boolean;
}) {
  const { questions, checked, marked, idx, q, setIdx, setMarked, grading, checking } = page;

  const tones = questions.map((item) =>
    mapTone({
      answered: Boolean(checked[item.id]),
      grading: grading[item.id],
      checking: Boolean(checking?.[item.id]),
    }),
  );
  const counts = tones.reduce<Record<string, number>>((acc, tone) => {
    acc[tone] = (acc[tone] ?? 0) + 1;
    return acc;
  }, {});
  const answeredTotal = tones.filter((tone) => tone !== "skipped").length;

  const label = (index: number, tone: MapTone, markedItem: boolean) =>
    view.hideNumbers
      ? `Вопрос без номера: ${TONE_LABEL[tone]}${markedItem ? ", помечен" : ""}`
      : `Вопрос ${index + 1}: ${TONE_LABEL[tone]}${markedItem ? ", помечен" : ""}`;

  return (
    <div className="card space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-0.5">
        <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--primary)]">
          Карта вопросов
        </span>
        <span className="text-[11px] font-semibold text-[var(--muted)]">
          {answeredTotal} из {questions.length} отвечено
        </span>
      </div>

      <div
        role="group"
        aria-label="Номера вопросов"
        className="grid max-h-56 grid-cols-6 gap-1 overflow-y-auto pr-1 sm:grid-cols-10 lg:max-h-none lg:grid-cols-12"
      >
        {questions.map((item, index) => {
          const tone = tones[index];
          const markedItem = Boolean(marked[item.id]);
          const current = index === idx;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (!readOnly) {
                  setIdx(index);
                  return;
                }
                const target = typeof document !== "undefined" ? document.getElementById(`q-${index}`) : null;
                target?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              aria-label={label(index, tone, markedItem)}
              aria-current={current ? "step" : undefined}
              data-tone={tone}
              data-marked={markedItem ? "1" : undefined}
              className={
                "flex min-h-11 items-center justify-center rounded-xl text-[11px] font-bold transition " +
                TONE_CLASS[tone] +
                (markedItem ? " ring-2 ring-[var(--status-warn-fg)]" : "") +
                (current ? " outline outline-2 outline-offset-1 outline-indigo-600" : "")
              }
            >
              {view.hideNumbers
                ? markedItem
                  ? "!"
                  : tone === "ok"
                    ? "✓"
                    : tone === "wrong"
                      ? "✗"
                      : tone === "self_check"
                        ? "◐"
                        : "•"
                : index + 1}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--muted)]">
        {LEGEND.map((tone) => (
          <span key={tone} className="inline-flex items-center gap-1">
            <span aria-hidden="true" className={"h-2.5 w-2.5 rounded-xl " + TONE_CLASS[tone]} />
            {TONE_LABEL[tone]} {counts[tone] ?? 0}
          </span>
        ))}
        <button
          type="button"
          onClick={() => setMarked((m) => ({ ...m, [q.id]: !m[q.id] }))}
          className={
            "ml-auto inline-flex min-h-11 items-center rounded-xl px-3 py-1.5 text-xs font-bold " +
            (marked[q.id]
              ? "bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]"
              : "border text-[var(--muted)]")
          }
        >
          {marked[q.id] ? "Снять пометку" : "Пометить для возврата"}
        </button>
      </div>
    </div>
  );
}
