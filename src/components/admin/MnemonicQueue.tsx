"use client";

/**
 * У-788: очередь мнемоник от ИИ на проверке преподавателем.
 *
 * ИИ предлагает мнемонику к вопросу, но в контент платформы она попадает
 * только после решения teacher/admin: «Одобрить» или «Отклонить». Пока для
 * предложений нет своей таблицы и роута (нужна миграция), компонент получает
 * данные через props — это держит панель честной: без бэкенда она показывает
 * пустую очередь, а не выдуманные записи.
 *
 * Модель статусов и правило публикации — в workers/api/src/lib/mnemonic-review.ts.
 */
import { useState } from "react";
import { BadgeCheck, Ban, Loader2 } from "lucide-react";
import { hasAnyRole } from "@/lib/admin/access";
import {
  MNEMONIC_REVIEWER_ROLES,
  mnemonicStatusLabel,
  type MnemonicStatus,
} from "./mnemonic-review-client";

export type MnemonicQueueItem = {
  id: string;
  /** Текст мнемоники, предложенной ИИ. */
  text: string;
  /** Вопрос или понятие, к которому предложена мнемоника. */
  question?: string | null;
  status: MnemonicStatus;
  /** Кто и когда предложил (ИИ-провайдер/сессия) — для строки метаданных. */
  source?: string | null;
};

type Props = {
  items: MnemonicQueueItem[];
  /** Роли текущего пользователя: кнопки решения — только teacher/admin. */
  roles: readonly string[];
  busyId?: string | null;
  error?: string | null;
  onApprove?: (item: MnemonicQueueItem) => void;
  onReject?: (item: MnemonicQueueItem) => void;
};

export function MnemonicQueue({ items, roles, busyId = null, error = null, onApprove, onReject }: Props) {
  const [confirmFor, setConfirmFor] = useState<string | null>(null);

  // Как и везде в админке, клиентская проверка только прячет недоступное:
  // решение на сервере повторно принимает mnemonic-review.
  const canDecide = hasAnyRole(roles, MNEMONIC_REVIEWER_ROLES);

  return (
    <section className="space-y-4" aria-label="Очередь мнемоник">
      <p className="text-sm text-[var(--muted)]">
        Мнемоники, предложенные ИИ, публикуются в контент только после проверки преподавателем.
      </p>

      {error ? (
        <p role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: "var(--status-critical-bg)", color: "var(--status-critical-fg)" }}>
          {error}
        </p>
      ) : null}

      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--border)] p-6 text-sm text-[var(--muted)]">
          Очередь пуста: новых мнемоник от ИИ нет.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const pending = item.status === "pending";
            const busy = busyId === item.id;
            return (
              <li key={item.id} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="whitespace-pre-line text-sm font-semibold" style={{ color: "var(--text)" }}>
                      {item.text}
                    </p>
                    {item.question ? (
                      <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                        К вопросу: {item.question}
                      </p>
                    ) : null}
                    {item.source ? (
                      <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                        Предложено: {item.source}
                      </p>
                    ) : null}
                  </div>
                  <span
                    className="rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                    style={{ borderColor: "var(--border)", color: "var(--muted)" }}
                  >
                    {mnemonicStatusLabel(item.status)}
                  </span>
                </div>

                {pending ? (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                    {canDecide ? (
                      confirmFor === item.id ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setConfirmFor(null);
                              onApprove?.(item);
                            }}
                            className="btn-primary inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold disabled:opacity-40"
                          >
                            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />}
                            Подтвердить публикацию
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmFor(null)}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold"
                          >
                            <Ban className="h-4 w-4" /> Отмена
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmFor(item.id)}
                            className="btn-primary inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold"
                          >
                            <BadgeCheck className="h-4 w-4" /> Одобрить
                          </button>
                          <button
                            type="button"
                            onClick={() => onReject?.(item)}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold"
                          >
                            <Ban className="h-4 w-4" /> Отклонить
                          </button>
                        </>
                      )
                    ) : (
                      <p className="text-xs" style={{ color: "var(--muted)" }}>
                        Решение принимает преподаватель или администратор.
                      </p>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
