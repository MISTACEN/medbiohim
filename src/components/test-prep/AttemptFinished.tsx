"use client";

import Link from "next/link";
import { Loader2 } from "lucide-react";

import type { AttemptRunnerController } from "./useAttemptRunner";

/** Экран завершённой попытки: процент, карточки из теста и из ошибок. */
export function AttemptFinished({ page }: { page: AttemptRunnerController }) {
  const { finished, questions, cardsBusy, cardsNote, makeCards, wrongIds, attemptId } = page;
  // Счёт известен всегда: если меньше 100 % — ошибки есть, даже когда список
  // id на клиенте пуст (контрольная скрывает вердикты).
  const hasMistakes = Number(finished?.percent ?? 0) < 100;

  return (
    <main className="mx-auto max-w-md p-8"><div className="card p-6 text-center">
      <h1 className="page-title">Тестирование завершено</h1>
      <div className="my-4 text-5xl font-extrabold text-[var(--primary)]">{finished?.percent ?? "—"}%</div>
      <p className="text-sm text-[var(--muted)]">Верно {finished?.score ?? 0} из {finished?.max_score ?? questions.length} · результат отправлен преподавателю</p>
      {cardsNote && <p className="mt-3 text-sm text-[var(--status-ok-fg)]">{cardsNote}</p>}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {wrongIds.length ? (
          <button
            type="button"
            className="btn-secondary inline-flex items-center gap-2"
            disabled={cardsBusy}
            onClick={() => void makeCards(wrongIds)}
          >
            Карточки по ошибкам ({wrongIds.length})
          </button>
        ) : hasMistakes ? (
          // Контрольная: клиент не знает, какие вопросы неверные — их соберёт
          // сервер по ответам самой попытки.
          <button
            type="button"
            className="btn-secondary inline-flex items-center gap-2"
            disabled={cardsBusy}
            onClick={() => void makeCards(undefined, true)}
          >
            Карточки по ошибкам
          </button>
        ) : null}
        <button
          type="button"
          className="btn-secondary inline-flex items-center gap-2"
          disabled={cardsBusy}
          onClick={() => void makeCards()}
        >
          {cardsBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Карточки из всего теста
        </button>
        {/* Проверочный прогон: отдельная попытка только по слабым вопросам,
            с итогом «было / стало» на экране повтора. */}
        {wrongIds.length && attemptId ? (
          <Link href={`/tests/retest/${attemptId}`} className="btn-secondary inline-flex min-h-11 items-center">
            Проверить: прогон по слабым
          </Link>
        ) : null}
        {/* У-747: разбор после теста — эталон раскрывается только здесь, после сдачи. */}
        {attemptId ? (
          <Link href={`/tests/review/${attemptId}`} className="btn-secondary inline-flex min-h-11 items-center">
            Разбор ошибок
          </Link>
        ) : null}
        <Link href="/tests" className="btn-primary inline-flex">К тестам</Link>
      </div>
    </div></main>
  );
}
