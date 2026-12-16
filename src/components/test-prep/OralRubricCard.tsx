"use client";

/**
 * У-802: карточка «Рубрика устного ответа».
 *
 * Показывается после отправки развёрнутого/устного ответа рядом с эталоном:
 * обязательные тезисы с галочками и пропусками, доля полноты, названные
 * причинно-следственные связи и уточняющий вопрос по первому пропуску.
 * Оценка не выставляется — это разбор, а не вердикт.
 */
import { useMemo } from "react";
import { Check, HelpCircle, Link2, X } from "lucide-react";
import {
  evaluateOralAnswer,
  linksFromReference,
  pointsFromReference,
  type OralLink,
} from "@/lib/oral-rubric";

export type OralRubricCardProps = {
  /** Ответ студента (текст или расшифровка речи). */
  answer: string;
  /** Эталон ответа: из него берутся тезисы, если не переданы явно. */
  reference: string;
  /** Тема/формулировка вопроса для уточняющего вопроса. */
  topic?: string;
  /** Готовый список тезисов (если банк его отдаёт) вместо разбора эталона. */
  requiredPoints?: string[];
  /** Готовые связи между тезисами вместо авторазбора эталона. */
  links?: OralLink[];
};

function coverageTone(percent: number): string {
  if (percent >= 80) return "var(--status-ok-fg)";
  if (percent >= 50) return "var(--status-warn-fg)";
  return "var(--status-critical-fg)";
}

export function OralRubricCard({
  answer,
  reference,
  topic,
  requiredPoints,
  links,
}: OralRubricCardProps) {
  const points = useMemo(
    () => (Array.isArray(requiredPoints) && requiredPoints.length ? requiredPoints : pointsFromReference(reference)),
    [requiredPoints, reference],
  );
  const resolvedLinks = useMemo(
    () => (Array.isArray(links) ? links : linksFromReference(points)),
    [links, points],
  );
  const rubric = useMemo(
    () => evaluateOralAnswer(answer, { requiredPoints: points, links: resolvedLinks, topic }),
    [answer, points, resolvedLinks, topic],
  );

  if (!points.length) return null;

  const percent = Math.round(rubric.coverage * 100);
  const tone = coverageTone(percent);

  return (
    <div
      className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-left"
      data-testid="oral-rubric"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
          Рубрика устного ответа
        </div>
        <div className="text-xs font-semibold" style={{ color: tone }} data-testid="oral-rubric-coverage">
          Полнота: {percent}% · тезисов {rubric.hit.length} из {points.length}
        </div>
      </div>

      <div
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--border)]"
        role="progressbar"
        aria-label="Полнота ответа по тезисам"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className="h-full rounded-full" style={{ width: `${percent}%`, background: tone }} />
      </div>

      <ul className="mt-3 space-y-1.5">
        {points.map((point) => {
          const covered = rubric.hit.includes(point);
          return (
            <li
              key={point}
              className="flex items-start gap-2 text-sm"
              data-testid={covered ? "oral-rubric-point-hit" : "oral-rubric-point-miss"}
            >
              {covered ? (
                <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--status-ok-fg)" }} />
              ) : (
                <X aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--status-critical-fg)" }} />
              )}
              <span className={covered ? "" : "text-[var(--muted)]"}>
                {point}
                {covered ? null : (
                  <span className="ml-1.5 text-xs font-semibold" style={{ color: "var(--status-critical-fg)" }}>
                    — не прозвучало
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      {resolvedLinks.length > 0 ? (
        <p
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)]"
          data-testid="oral-rubric-links"
        >
          <Link2 aria-hidden="true" className="h-3.5 w-3.5" />
          Причинно-следственные связи: {rubric.linksHit} из {resolvedLinks.length}
        </p>
      ) : null}

      {rubric.followUp ? (
        <div
          className="mt-3 rounded-xl border border-[var(--border)] bg-white/70 p-3"
          data-testid="oral-rubric-follow-up"
        >
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
            <HelpCircle aria-hidden="true" className="h-3.5 w-3.5" />
            Уточняющий вопрос
          </div>
          <p className="mt-1 text-sm">{rubric.followUp}</p>
        </div>
      ) : null}
    </div>
  );
}

export default OralRubricCard;
