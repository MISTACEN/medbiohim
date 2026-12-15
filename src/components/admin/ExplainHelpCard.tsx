"use client";

/**
 * «Польза объяснений» (Том III, MVP): открыл разбор → ответил верно после.
 *
 * Вынесено из страницы `/admin/ai-usage`: у неё архитектурный лимит 200 строк,
 * а блок с пояснением и числами занимает больше, чем вся остальная сводка.
 */
export type ExplainHelp = { calls: number; helped: number; checked: number; rate: number | null };

export function ExplainHelpCard({ help }: { help?: ExplainHelp | null }) {
  if (!help) return null;
  return (
    <div className="card p-4">
      <div className="text-sm font-bold">Польза объяснений</div>
      <p className="mt-1 text-xs text-[var(--muted)]">
        Студент открыл разбор вопроса и после этого ответил на него верно — так
        считается, помог ли ИИ. Пары «студент + вопрос» схлопываются: десять
        открытий одного разбора — это один вопрос.
      </p>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        <span className="text-2xl font-bold text-[var(--text)]">
          {help.helped}
          <span className="text-base font-semibold text-[var(--muted)]"> / {help.checked}</span>
        </span>
        <span className="text-[var(--muted)]">
          {help.rate === null ? "пока никто не ответил после разбора" : `верно после разбора · ${help.rate}%`}
        </span>
        <span className="text-xs text-[var(--muted)]">открывали разбор: {help.calls}</span>
      </div>
    </div>
  );
}
