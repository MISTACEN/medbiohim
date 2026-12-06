"use client";

/**
 * Управление личной SRS-карточкой: меню действий, инлайн-правка и подтверждение
 * удаления (B-134), плюс панель оценки. Вынесено из `SrsReview`, чтобы файл
 * оставался в архитектурном бюджете компонента.
 */
import type { RefObject } from "react";
import { Flame, MoreVertical, Pencil, Trash2 } from "lucide-react";

export type Rating = 1 | 2 | 3 | 4;

const RATING_BTNS: Array<{ r: Rating; label: string; hint: string; className: string }> = [
  { r: 1, label: "Снова", hint: "~1 мин", className: "bg-[var(--status-critical-fg)] hover:opacity-90 text-[var(--status-solid-ink)]" },
  { r: 2, label: "Трудно", hint: "короче", className: "bg-[var(--status-warn-fg)] hover:opacity-90 text-[var(--status-solid-ink)]" },
  { r: 3, label: "Хорошо", hint: "SM-2", className: "bg-[var(--status-ok-fg)] hover:opacity-90 text-[var(--status-solid-ink)]" },
  { r: 4, label: "Легко", hint: "длиннее", className: "bg-[var(--status-info-fg)] hover:opacity-90 text-[var(--status-solid-ink)]" },
];

/** Меню «Редактировать / Удалить». Состояние раскрытия — в aria-expanded. */
export function SrsCardMenu({
  open,
  onToggle,
  onEdit,
  onDelete,
}: {
  open: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-label="Действия с карточкой"
        aria-expanded={open}
        aria-controls="srs-card-menu"
        className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--muted)] hover:text-[var(--text)]"
      >
        <MoreVertical aria-hidden="true" className="h-4 w-4" />
      </button>
      {open ? (
        <div
          id="srs-card-menu"
          role="group"
          aria-label="Действия с карточкой"
          className="absolute right-0 z-20 mt-1 w-44 rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-lg"
        >
          <button
            type="button"
            onClick={onEdit}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[var(--primary-soft)]"
          >
            <Pencil aria-hidden="true" className="h-3.5 w-3.5" /> Редактировать
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-[var(--status-critical-fg)] hover:bg-[var(--status-critical-bg)]"
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" /> Удалить
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Инлайн-правка вопроса и ответа: сохранить можно только непустой вопрос. */
export function SrsCardEditor({
  front,
  back,
  busy,
  frontRef,
  onFrontChange,
  onBackChange,
  onSave,
  onCancel,
}: {
  front: string;
  back: string;
  busy: boolean;
  frontRef?: RefObject<HTMLTextAreaElement | null>;
  onFrontChange: (value: string) => void;
  onBackChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      role="group"
      aria-label="Редактирование карточки"
      className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
    >
      <label htmlFor="srs-edit-front" className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Вопрос</label>
      <textarea
        id="srs-edit-front"
        ref={frontRef}
        value={front}
        onChange={(event) => onFrontChange(event.target.value)}
        className="min-h-20 w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm"
      />
      <label htmlFor="srs-edit-back" className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Ответ</label>
      <textarea
        id="srs-edit-back"
        value={back}
        onChange={(event) => onBackChange(event.target.value)}
        className="min-h-20 w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm"
      />
      <p className="text-[11px] leading-4 text-[var(--muted)]">
        Правка сохраняется как новая версия карточки: прогресс повторений начнётся заново.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onSave}
          disabled={busy || !front.trim()}
          className="btn-primary flex-1 disabled:opacity-40"
        >
          {busy ? "Сохраняем…" : "Сохранить"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold disabled:opacity-40"
        >
          Отмена
        </button>
      </div>
    </div>
  );
}

/** Удаление — только вторым, осознанным нажатием (как в MyPreparations). */
export function SrsDeleteConfirm({
  name,
  busy,
  onConfirm,
  onCancel,
}: {
  name: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      role="alertdialog"
      aria-label={`Удалить карточку «${name}»?`}
      className="space-y-2 rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3"
    >
      <p className="text-sm font-semibold leading-5 text-[var(--status-critical-fg)]">
        Удалить «{name}»? Вернуть карточку и прогресс повторений будет нельзя.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="min-h-9 flex-1 rounded-lg bg-[var(--status-critical-fg)] px-3 text-sm font-bold text-[var(--status-solid-ink)] disabled:opacity-40"
        >
          {busy ? "Удаляем…" : "Удалить"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="min-h-9 flex-1 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-sm font-semibold disabled:opacity-40"
        >
          Отмена
        </button>
      </div>
    </div>
  );
}

/** Оценка карточки: 4 кнопки рейтинга по SM-2. */
export function SrsRatingBar({
  disabled,
  onRate,
}: {
  disabled: boolean;
  onRate: (rating: Rating) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {RATING_BTNS.map((b) => (
        <button
          key={b.r}
          type="button"
          disabled={disabled}
          onClick={() => onRate(b.r)}
          className={`rounded-xl px-3 py-3 text-sm font-semibold shadow disabled:opacity-40 ${b.className}`}
        >
          <div>{b.label}</div>
          <div className="text-[10px] font-normal opacity-90">{b.hint}</div>
        </button>
      ))}
    </div>
  );
}

/** Счётчик «трудных N из M»: сколько карточек в колоде требуют отдельной гонки. */
export function SrsHardCounter({ stats }: { stats: { count: number; total: number } }) {
  return (
    <span
      className="rounded-full border border-[var(--border)] px-3 py-1"
      title="Низкий ease, срыв после повтора или просрочка больше двух недель"
    >
      Трудных {stats.count} из {stats.total}
    </span>
  );
}

/** Переключатель «только трудные»: состояние в aria-pressed, не только в цвете. */
export function SrsHardToggle({
  active,
  onToggle,
}: {
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onToggle}
      title="Карточки с низким ease, срывами после повтора или давней просрочкой"
      className={
        "inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 py-2 text-sm font-semibold transition " +
        (active
          ? "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]"
          : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]")
      }
    >
      <Flame aria-hidden="true" className="h-4 w-4" /> Только трудные
    </button>
  );
}

/** Пустое состояние «трудных»: возврат к обычной очереди одним нажатием. */
export function SrsHardEmpty({
  actionRef,
  onShowRegular,
}: {
  actionRef?: RefObject<HTMLButtonElement | null>;
  onShowRegular: () => void;
}) {
  return (
    <button
      ref={actionRef}
      type="button"
      onClick={onShowRegular}
      className="mt-4 rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white"
    >
      Показать обычную очередь
    </button>
  );
}
