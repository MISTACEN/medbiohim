"use client";

/**
 * «Ловушки» (У-781): какие неверные варианты студенты выбирают чаще всего.
 *
 * Показывается в разборе ответа под вопросом: топ-3 неверных вариантов с
 * долей ответивших. Помогает студенту увидеть типичную ошибку, а
 * преподавателю — плохой дистиктор. Данные — только агрегаты с сервера
 * (`GET /questions/:id/traps`), при `answered < 5` блок честно говорит
 * «Пока мало данных». Оформление — только токены темы.
 */
import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { getQuestionTraps, type QuestionTraps as QuestionTrapsData } from "@/lib/api/question-traps";

function percentOf(share: number): number {
  if (!Number.isFinite(share)) return 0;
  return Math.max(0, Math.min(100, Math.round(share * 100)));
}

export function QuestionTraps({ questionId }: { questionId: string }) {
  const [data, setData] = useState<QuestionTrapsData | null>(null);

  useEffect(() => {
    let alive = true;
    if (!questionId) return;
    // Статистика вспомогательная: сбой запроса (или неполные заглушки в
    // тестах разбора) не должен ронять экран — блок просто не показываем.
    Promise.resolve()
      .then(() => getQuestionTraps(questionId))
      .then((result) => {
        if (alive && result.ok) setData(result.data);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [questionId]);

  // Пока статистика не пришла или запрос не удался — блок не занимает место
  // в разборе: он вспомогательный, а не обязательный.
  if (!data) return null;
  const { enough, traps, answered } = data;
  if (enough && traps.length === 0) return null;

  return (
    <section
      data-testid="question-traps"
      aria-label="Ловушки: частые неверные ответы"
      className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
    >
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
        <AlertTriangle className="h-4 w-4 text-[var(--status-critical-fg)]" aria-hidden="true" />
        Ловушки
      </h3>

      {!enough ? (
        <p className="mt-1 text-xs text-[var(--muted)]" data-testid="question-traps-empty">
          Пока мало данных
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          {traps.map((trap) => {
            const percent = percentOf(trap.share);
            return (
              <li key={trap.option_index != null ? `i-${trap.option_index}` : `t-${trap.answer_text}`} data-testid="question-traps-item">
                <div className="flex items-start justify-between gap-2 text-sm">
                  <span className="min-w-0 flex-1 text-[var(--text)]">{trap.answer_text}</span>
                  <span className="shrink-0 font-semibold text-[var(--status-critical-fg)]">{percent}%</span>
                </div>
                <div
                  className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--status-critical-bg)]"
                  role="presentation"
                >
                  <div
                    className="h-1.5 rounded-full bg-[var(--status-critical-fg)]"
                    style={{ width: `${percent}%` }}
                    data-testid="question-traps-bar"
                  />
                </div>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Так отвечали {percent}% студентов · неверно {trap.wrong_count} из {answered}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
