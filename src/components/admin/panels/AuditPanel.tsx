"use client";

/** Журнал версий контента: что менялось, чем отличается от текущего и откат. */
import { Fragment } from "react";
import Link from "next/link";
import { hasToken } from "@/lib/api";
import { AuditDiffTable } from "@/components/admin/panels/AuditDiffTable";
import { useAuditPanel } from "@/components/admin/panels/useAuditPanel";
import {
  AUDIT_PAGE_SIZE,
  AUDIT_SOURCE_LABEL,
  AUDIT_TABLE_LABEL,
  auditFormatTime,
  auditObjectRef,
} from "@/components/admin/panels/model";

export function AuditPanel() {
  const panel = useAuditPanel();
  const {
    rows, total, offset, table, setTable,
    rowId, setRowId,
    rollbackTables, loading, error, ok, details, busy,
    dialog, load, openDetail, rollback,
  } = panel;

  if (!hasToken()) {
    return (
      <div className="card mx-auto max-w-md p-8 text-center">
        <h1 className="page-title">Аудит изменений</h1>
        <p className="page-subtitle">Сначала войдите</p>
        <Link href="/login" className="btn-primary mt-4 inline-flex">Войти</Link>
      </div>
    );
  }

  const hasPrev = offset > 0;
  const hasNext = offset + rows.length < total;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Аудит изменений</h1>
          <p className="page-subtitle">
            История версий вопросов, тестов и материалов: кто менял, что изменилось и откат в один шаг.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={table}
            onChange={(e) => { setTable(e.target.value); void load(e.target.value, 0, rowId); }}
            aria-label="Фильтр по типу контента"
            className="rounded-xl border px-3 py-2 text-sm"
          >
            <option value="">Все типы</option>
            {Object.entries(AUDIT_TABLE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          {/* У-791: история одного объекта — вставьте id строки (например, вопроса). */}
          <input
            value={rowId}
            onChange={(e) => setRowId(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void load(table, 0, rowId); }}
            placeholder="ID объекта (необязательно)"
            aria-label="ID объекта"
            className="w-64 rounded-xl border px-3 py-2 text-sm"
            data-testid="audit-row-id"
          />
          <button type="button" className="btn-secondary" disabled={loading} onClick={() => void load(table, offset, rowId)}>
            {loading ? "Обновляем…" : "Обновить"}
          </button>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-4 py-3 text-sm text-[var(--status-critical-fg)]">{error}</div>}
      {ok && <div className="rounded-xl bg-[var(--status-ok-bg)] px-4 py-3 text-sm text-[var(--status-ok-fg)]">{ok}</div>}

      {/* Загрузка и пустота взаимоисключающие (B-182): иначе «читаем» и
          «записей нет» висят на экране одновременно. */}
      {loading && rows.length === 0 && (
        <div role="status" aria-live="polite" className="card text-sm text-[var(--muted)]">
          Читаем журнал…
        </div>
      )}

      {rows.length === 0 && !loading && (
        <div className="card text-sm text-[var(--muted)]">
          Записей нет. Журнал наполняется, когда контент правят через админку, архивируют или перемещают.
        </div>
      )}

      {rows.length > 0 && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b bg-[var(--surface-muted)] text-left text-xs uppercase tracking-wide text-[var(--muted)]">
                <th className="px-3 py-2 font-semibold">Когда</th>
                <th className="px-3 py-2 font-semibold">Объект</th>
                <th className="px-3 py-2 font-semibold">Версия</th>
                <th className="px-3 py-2 font-semibold">Кто и как</th>
                <th className="px-3 py-2 font-semibold text-right">Действия</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const detail = details[row.id];
                const supported = rollbackTables.includes(row.table_name);
                const object = auditObjectRef(row);
                return (
                  <Fragment key={row.id}>
                    <tr className="border-b last:border-0 align-top">
                      <td className="whitespace-nowrap px-3 py-2 text-[var(--muted)]">{auditFormatTime(row.created_at)}</td>
                      <td className="px-3 py-2">
                        <div className="font-semibold">{AUDIT_TABLE_LABEL[row.table_name] || row.table_name}</div>
                        <div className="text-xs text-[var(--muted)]" title={object.title}>{object.label}</div>
                      </td>
                      <td className="px-3 py-2">№{row.version_no ?? "—"}</td>
                      <td className="px-3 py-2">
                        <div>{row.actor_name || "неизвестно"}</div>
                        <div className="text-xs text-[var(--muted)]">{AUDIT_SOURCE_LABEL[String(row.source)] || row.source || "—"}</div>
                        {row.note && <div className="mt-0.5 max-w-[240px] text-xs text-[var(--muted)]" title={row.note}>«{row.note}»</div>}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            className="btn-secondary text-xs"
                            disabled={busy === "detail-" + row.id}
                            aria-expanded={Boolean(detail)}
                            aria-controls={`audit-detail-${row.id}`}
                            onClick={() => void openDetail(row)}
                          >
                            {detail ? "Скрыть" : "Что изменилось"}
                          </button>
                          <button
                            type="button"
                            className="rounded-xl border border-[var(--status-critical-border)] px-3 py-2 text-xs font-semibold text-[var(--status-critical-fg)] transition hover:bg-[var(--status-critical-bg)] disabled:opacity-40"
                            disabled={!supported || busy === "rollback-" + row.id}
                            title={supported ? "Вернуть значения этой версии" : "Откат поддерживается только для вопросов, тестов и материалов"}
                            onClick={() => void rollback(row)}
                          >
                            {busy === "rollback-" + row.id ? "Откат…" : "Откатить"}
                          </button>
                        </div>
                      </td>
                    </tr>
                    {/* Строка разбора есть в DOM всегда: кнопка «Что изменилось»
                        ссылается на неё через aria-controls (B-192), а видимость
                        переключает hidden. */}
                    <tr id={`audit-detail-${row.id}`} hidden={!detail} className="border-b bg-slate-50/60">
                        <td colSpan={5} className="px-3 py-3">
                          {detail ? (
                            detail.row_missing ? (
                              <p className="text-xs text-[var(--status-warn-fg)]">
                                Исходная запись удалена — автоматическое восстановление удалённых строк отключено.
                              </p>
                            ) : (
                              <div className="space-y-1">
                                {detail.version?.note && (
                                  <p className="text-xs text-[var(--text)]" data-testid="audit-note">
                                    <span className="font-semibold">Причина правки:</span> {detail.version.note}
                                  </p>
                                )}
                                <AuditDiffTable detail={detail} />
                                {detail.truncated && (
                                  <p className="text-[11px] text-[var(--muted)]">Длинные значения показаны сокращённо.</p>
                                )}
                              </div>
                            )
                          ) : null}
                        </td>
                      </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {dialog}

      {total > AUDIT_PAGE_SIZE && (
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-[var(--muted)]">{offset + 1}–{offset + rows.length} из {total}</span>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" disabled={!hasPrev || loading} onClick={() => void load(table, Math.max(offset - AUDIT_PAGE_SIZE, 0))}>
              Назад
            </button>
            <button type="button" className="btn-secondary" disabled={!hasNext || loading} onClick={() => void load(table, offset + AUDIT_PAGE_SIZE)}>
              Вперёд
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
