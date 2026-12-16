"use client";

/**
 * У-804: панель «История версий» учебного вопроса для админки.
 *
 * Журнал версий (`content_versions`, table_name = 'questions') хранит снимок
 * формулировки, вариантов, эталона и критериев проверки на момент правки.
 * Панель показывает список версий, diff «версия → сейчас» (добавлено/удалено)
 * и даёт восстановить выбранную версию (существующий откат журнала).
 *
 * Пока версии не загружены (или снимков ещё нет), панель показывает diff
 * несохранённых правок формы: `baseline` — сохранённые значения, `pending` —
 * то, что сейчас в полях.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { describeApiError } from "@/lib/errors";
import { questionVersions, restoreQuestionVersion, type QuestionVersionItem } from "@/lib/api/question-versions";
import { diffQuestion, type QuestionDiffRow, type QuestionSnapshot } from "@/shared/questions/question-versions";
import { AUDIT_SOURCE_LABEL, auditFormatTime } from "./panels/model";

type Props = {
  questionId: string;
  /** Сохранённые значения вопроса — база для diff несохранённых правок формы. */
  baseline?: QuestionSnapshot | Record<string, unknown> | null;
  /** Значения формы «как сейчас» — чтобы diff был виден до сохранения. */
  pending?: QuestionSnapshot | Record<string, unknown> | null;
  /** Вызывается после успешного восстановления версии. */
  onRestored?: () => void;
};

function fieldWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "поле";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "поля";
  return "полей";
}

/** Таблица diff: слева значение до правки, справа — после. */
function QuestionDiffTable({ rows, beforeTitle, afterTitle }: { rows: QuestionDiffRow[]; beforeTitle: string; afterTitle: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs" data-testid="question-diff-table">
        <thead>
          <tr className="text-left text-[var(--muted)]">
            <th className="py-1 pr-3 font-semibold">Поле</th>
            <th className="py-1 pr-3 font-semibold">{beforeTitle}</th>
            <th className="py-1 font-semibold">{afterTitle}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.field} className="border-t border-[var(--border)] align-top" data-testid={`question-diff-${row.field}`}>
              <td className="py-1 pr-3 font-semibold text-[var(--text)]">{row.label}</td>
              <td className="whitespace-pre-wrap py-1 pr-3 text-[var(--status-critical-fg)]">{row.before}</td>
              <td className="whitespace-pre-wrap py-1 text-[var(--status-ok-fg)]">
                {row.after}
                {row.added && row.added.length > 0 && (
                  <span className="mt-1 block">
                    {row.added.map((line) => <span key={"a-" + line} className="block text-[var(--status-ok-fg)]">+ {line}</span>)}
                  </span>
                )}
                {row.removed && row.removed.length > 0 && (
                  <span className="mt-1 block">
                    {row.removed.map((line) => <span key={"r-" + line} className="block text-[var(--status-critical-fg)]">− {line}</span>)}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function QuestionVersions({ questionId, baseline, pending, onRestored }: Props) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<QuestionVersionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState("");
  const { confirm, dialog } = useConfirm();

  // Несохранённые правки формы: если журнал пуст, это единственное «что изменилось».
  const liveChanges = useMemo<QuestionDiffRow[]>(() => {
    if (!baseline || !pending) return [];
    return diffQuestion(baseline, pending);
  }, [baseline, pending]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await questionVersions(questionId);
    setLoading(false);
    if (!res.ok) {
      setItems([]);
      setError(res.error?.code === "FORBIDDEN"
        ? "История версий доступна только администратору."
        : describeApiError(res.error));
      return;
    }
    setItems(Array.isArray(res.data?.items) ? res.data.items : []);
  }, [questionId]);

  // Переключились на другой вопрос — история закрыта и перечитается по клику.
  useEffect(() => {
    setOpen(false);
    setItems([]);
    setExpanded({});
    setError("");
    setOk("");
  }, [questionId]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  async function restore(item: QuestionVersionItem) {
    const agreed = await confirm({
      title: "Восстановить версию?",
      description:
        `Текущие формулировка, варианты, эталон и критерии будут заменены снимком версии №${item.version_no ?? "—"}. ` +
        "Текущее состояние тоже попадёт в журнал, так что откат обратим.",
      confirmLabel: "Восстановить",
      danger: true,
    });
    if (!agreed) return;
    setBusyId(item.id);
    setOk("");
    const res = await restoreQuestionVersion(item.id);
    setBusyId("");
    if (!res.ok) return setError(describeApiError(res.error));
    setError("");
    setOk(`Версия №${item.version_no ?? "—"} восстановлена`);
    onRestored?.();
    await load();
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3" data-testid="question-versions" aria-label="История версий вопроса">
      {liveChanges.length > 0 && (
        <div className="mb-3 space-y-1">
          <p className="text-xs font-semibold text-[var(--text)]" data-testid="question-versions-live">
            Несохранённые правки в форме: {liveChanges.length} {fieldWord(liveChanges.length)}
          </p>
          <QuestionDiffTable rows={liveChanges} beforeTitle="Сохранено" afterTitle="В форме" />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          className="btn-secondary text-xs"
          aria-expanded={open}
          data-testid="question-versions-toggle"
          onClick={() => (open ? setOpen(false) : (setOk(""), setOpen(true)))}
        >
          {open ? "Скрыть историю версий" : "История версий"}
        </button>
        {open && ok && <span role="status" className="text-xs font-semibold text-[var(--status-ok-fg)]" data-testid="question-versions-ok">{ok}</span>}
      </div>

      {open && (
        <div className="mt-3 space-y-2">
          {loading && <p role="status" className="text-xs text-[var(--muted)]">Загружаем историю…</p>}
          {error && <p role="alert" className="text-xs font-semibold text-[var(--status-critical-fg)]" data-testid="question-versions-error">{error}</p>}
          {!loading && !error && items.length === 0 && (
            <p className="text-xs text-[var(--muted)]" data-testid="question-versions-empty">
              Сохранённых версий пока нет: снимок пишется при каждой правке вопроса в админке.
            </p>
          )}
          {!loading && items.map((item) => {
            const isOpen = Boolean(expanded[item.id]);
            const canRestore = item.restorable && item.changes.length > 0;
            return (
              <div key={item.id} className="rounded-xl border border-[var(--border)] p-2" data-testid={`question-version-${item.version_no ?? item.id}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span className="font-semibold text-[var(--text)]">№{item.version_no ?? "—"}</span>
                    <span className="text-[var(--muted)]">{auditFormatTime(item.created_at || undefined)}</span>
                    <span className="text-[var(--muted)]">{item.actor_name || "неизвестно"}</span>
                    <span className="text-[var(--muted)]">{AUDIT_SOURCE_LABEL[String(item.source)] || item.source || "—"}</span>
                    <span
                      className={
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold " +
                        (item.published
                          ? "bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
                          : "bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]")
                      }
                      data-testid={`question-version-state-${item.id}`}
                    >
                      {item.published ? "опубликована" : "черновик"}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="btn-secondary text-xs"
                      aria-expanded={isOpen}
                      data-testid={`question-version-toggle-${item.id}`}
                      onClick={() => setExpanded((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                    >
                      {isOpen ? "Скрыть сравнение" : "Что изменилось"}
                    </button>
                    <button
                      type="button"
                      className="rounded-xl border border-[var(--status-critical-border)] px-3 py-1.5 text-xs font-semibold text-[var(--status-critical-fg)] transition hover:bg-[var(--status-critical-bg)] disabled:opacity-40"
                      disabled={!canRestore || busyId === item.id}
                      data-testid={`question-version-restore-${item.id}`}
                      title={canRestore ? "Вернуть значения этой версии" : "Версия совпадает с текущей записью — восстанавливать нечего"}
                      onClick={() => void restore(item)}
                    >
                      {busyId === item.id ? "Восстанавливаем…" : "Восстановить"}
                    </button>
                  </div>
                </div>
                {item.note && <p className="mt-1 text-xs text-[var(--muted)]">Причина правки: «{item.note}»</p>}
                {isOpen && (
                  <div className="mt-2">
                    {item.changes.length ? (
                      <QuestionDiffTable rows={item.changes} beforeTitle={`Версия №${item.version_no ?? "—"}`} afterTitle="Сейчас" />
                    ) : (
                      <p className="text-xs text-[var(--muted)]">Версия совпадает с текущей записью — откатывать нечего.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {dialog}
    </section>
  );
}

export default QuestionVersions;
