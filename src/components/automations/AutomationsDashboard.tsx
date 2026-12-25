"use client";

/**
 * OS-AUTOMATION, этап 2: экран автоматизаций пользователя.
 *
 * Список правил, включение/выключение, предпросмотр «что изменится» без
 * записи, журнал срабатываний и форма нового/изменяемого правила. Работает
 * только через `src/lib/api/automations` и реестр endpoints.
 */
import { useCallback, useEffect, useState } from "react";
import { Eye, ListChecks, Pencil, Plus, RefreshCw, Trash2, Zap } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  deleteAutomation,
  listAutomationRuns,
  listAutomations,
  previewAutomation,
  updateAutomation,
  type AutomationRuleRow,
  type AutomationRunRow,
} from "@/lib/api/automations";
import RuleForm from "./RuleForm";
import {
  apiErrorLines,
  describeActions,
  describeConditions,
  describeTrigger,
  formatPreview,
  formatStamp,
} from "./model";

const STATUS_LABELS: Record<string, string> = {
  done: "выполнено",
  partial: "частично",
  skipped: "пропущено",
  failed: "ошибка",
};

export default function AutomationsDashboard() {
  const { user, loading: authLoading } = useAuth();
  const [rules, setRules] = useState<AutomationRuleRow[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AutomationRuleRow | "new" | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ ruleId: string; lines: string[] } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [runs, setRuns] = useState<AutomationRunRow[] | null>(null);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [runsLoading, setRunsLoading] = useState(false);

  const load = useCallback(async (fresh = false) => {
    setLoading(true);
    setError(null);
    const result = await listAutomations(fresh ? { cache: "reload" } : {});
    if (result.ok) {
      const items = Array.isArray(result.data?.items) ? result.data.items : [];
      setRules(items);
      setActiveCount(Number(result.data?.active ?? items.filter((row) => row.is_active).length));
    } else {
      setError(apiErrorLines(result, "Не удалось загрузить автоматизации")[0]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const loadRuns = useCallback(async () => {
    setRunsLoading(true);
    setRunsError(null);
    const result = await listAutomationRuns(undefined, { cache: "reload" });
    if (result.ok) setRuns(Array.isArray(result.data?.items) ? result.data.items : []);
    else setRunsError(apiErrorLines(result, "Не удалось загрузить журнал")[0]);
    setRunsLoading(false);
  }, []);

  function handleSaved(saved: AutomationRuleRow) {
    setRules((prev) => [saved, ...prev.filter((row) => row.id !== saved.id)]);
    setEditing(null);
    setPreview(null);
    void load(true);
  }

  async function toggle(rule: AutomationRuleRow) {
    setBusyId(rule.id);
    setError(null);
    const result = await updateAutomation(rule.id, { is_active: !rule.is_active });
    setBusyId(null);
    if (result.ok && result.data?.rule) {
      setRules((prev) => prev.map((row) => (row.id === rule.id ? result.data.rule : row)));
      setActiveCount(rules.filter((row) => (row.id === rule.id ? result.data.rule.is_active : row.is_active)).length);
    } else {
      setError(apiErrorLines(result, "Не удалось изменить правило")[0]);
    }
  }

  async function runPreview(rule: AutomationRuleRow) {
    setPreviewError(null);
    setBusyId(rule.id);
    const result = await previewAutomation(rule.id);
    setBusyId(null);
    if (result.ok) {
      setPreview({ ruleId: rule.id, lines: formatPreview(result.data?.preview) });
    } else {
      setPreviewError(apiErrorLines(result, "Не удалось построить предпросмотр")[0]);
    }
  }

  async function remove(rule: AutomationRuleRow) {
    if (confirmId !== rule.id) {
      setConfirmId(rule.id);
      return;
    }
    setBusyId(rule.id);
    const result = await deleteAutomation(rule.id);
    setBusyId(null);
    setConfirmId(null);
    if (result.ok) {
      setRules((prev) => prev.filter((row) => row.id !== rule.id));
      setPreview((prev) => (prev?.ruleId === rule.id ? null : prev));
    } else {
      setError(apiErrorLines(result, "Не удалось удалить правило")[0]);
    }
  }

  if (authLoading) return <div className="card text-sm text-[var(--muted)]">Загрузка…</div>;

  if (!user) {
    return (
      <section className="card" aria-label="Автоматизации">
        <p className="text-lg font-bold text-[var(--text)]">Войдите, чтобы настроить автоматизации</p>
        <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
          Правило состоит из триггера, условия и действия: например, напоминание в приложении по времени
          или карточка повторения после теста.
        </p>
      </section>
    );
  }

  if (editing) {
    return (
      <RuleForm
        initial={editing === "new" ? null : editing}
        onSaved={handleSaved}
        onCancel={() => setEditing(null)}
      />
    );
  }

  const rulesById = new Map(rules.map((rule) => [rule.id, rule.title]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--muted)]">
          Личные правила: триггер → условие → действие. Активных: {activeCount} из 20.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void load(true)} className="btn-secondary inline-flex min-h-9 items-center gap-1.5 text-xs" disabled={loading}>
            <RefreshCw className="h-3.5 w-3.5" /> {loading ? "Загрузка…" : "Обновить"}
          </button>
          <button type="button" onClick={() => void loadRuns()} className="btn-secondary inline-flex min-h-9 items-center gap-1.5 text-xs" disabled={runsLoading}>
            <ListChecks className="h-3.5 w-3.5" /> {runsLoading ? "Загрузка…" : "Журнал срабатываний"}
          </button>
          <button type="button" onClick={() => setEditing("new")} className="btn-primary inline-flex min-h-9 items-center gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" /> Новое правило
          </button>
        </div>
      </div>

      {error ? (
        <div className="card border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]" role="alert">
          <p className="text-sm font-semibold text-[var(--status-critical-fg)]">{error}</p>
          <button type="button" onClick={() => void load(true)} className="btn-secondary mt-2 min-h-8 text-xs">
            Попробовать снова
          </button>
        </div>
      ) : null}

      {!error && loading ? <div className="card p-4 text-sm text-[var(--muted)]">Загружаем правила…</div> : null}

      {!error && !loading && rules.length === 0 ? (
        <div className="card p-6 text-center">
          <Zap className="mx-auto h-8 w-8 text-[var(--primary)]" aria-hidden />
          <p className="mt-2 text-sm font-semibold text-[var(--text)]">Правил пока нет</p>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
            Например: «Каждый день в 09:00 — уведомление на /today» или «Тест завершён с результатом ниже 60% —
            создать карточку повторения».
          </p>
          <button type="button" onClick={() => setEditing("new")} className="btn-primary mt-3 inline-flex min-h-9 items-center gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" /> Создать первое правило
          </button>
        </div>
      ) : null}

      {!error && !loading && rules.length > 0 ? (
        <ul className="grid gap-3">
          {rules.map((rule) => {
            const condition = describeConditions(rule);
            const actions = describeActions(rule);
            return (
              <li key={rule.id} className="card space-y-2 p-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      rule.is_active
                        ? "bg-[var(--primary-soft)] text-[var(--primary)]"
                        : "bg-[var(--border)] text-[var(--muted)]"
                    }`}
                  >
                    {rule.is_active ? "включено" : "выключено"}
                  </span>
                  <span className="text-[11px] text-[var(--muted)]">v{rule.version}</span>
                  {rule.last_run_at ? (
                    <span className="text-[11px] text-[var(--muted)]">последнее срабатывание: {formatStamp(rule.last_run_at)}</span>
                  ) : (
                    <span className="text-[11px] text-[var(--muted)]">ещё не срабатывало</span>
                  )}
                </div>
                <p className="text-sm font-bold leading-5 text-[var(--text)]">{rule.title}</p>
                <p className="text-xs leading-5 text-[var(--muted)]">Триггер: {describeTrigger(rule)}</p>
                {condition ? <p className="text-xs leading-5 text-[var(--muted)]">Условие: {condition}</p> : null}
                {actions.length > 0 ? (
                  <ul className="list-disc pl-4 text-xs leading-5 text-[var(--muted)]">
                    {actions.map((line, index) => (
                      <li key={index}>{line}</li>
                    ))}
                  </ul>
                ) : null}

                {preview?.ruleId === rule.id ? (
                  <div className="rounded-xl border border-[var(--border)] p-2">
                    <p className="text-xs font-semibold text-[var(--text)]">Что изменится сейчас (без записи):</p>
                    {preview.lines.length > 0 ? (
                      <ul className="mt-1 list-disc pl-4 text-xs leading-5 text-[var(--muted)]">
                        {preview.lines.map((line, index) => (
                          <li key={index}>{line}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[var(--muted)]">Действий нет.</p>
                    )}
                  </div>
                ) : null}
                {previewError ? (
                  <p className="text-xs text-[var(--status-critical-fg)]" role="alert">
                    {previewError}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button type="button" onClick={() => void runPreview(rule)} disabled={busyId === rule.id} className="btn-secondary inline-flex min-h-8 items-center gap-1 text-xs">
                    <Eye className="h-3.5 w-3.5" /> Что изменится
                  </button>
                  <button type="button" onClick={() => setEditing(rule)} className="btn-secondary inline-flex min-h-8 items-center gap-1 text-xs">
                    <Pencil className="h-3.5 w-3.5" /> Изменить
                  </button>
                  <button type="button" onClick={() => void toggle(rule)} disabled={busyId === rule.id} className="btn-secondary min-h-8 text-xs">
                    {rule.is_active ? "Выключить" : "Включить"}
                  </button>
                  <button type="button" onClick={() => void remove(rule)} disabled={busyId === rule.id} className="inline-flex min-h-8 items-center gap-1 rounded-xl border border-[var(--border)] px-2.5 text-xs font-semibold text-[var(--status-critical-fg)]">
                    <Trash2 className="h-3.5 w-3.5" /> {confirmId === rule.id ? "Точно удалить?" : "Удалить"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {runsError ? (
        <p className="text-xs text-[var(--status-critical-fg)]" role="alert">
          {runsError}
        </p>
      ) : null}

      {runs !== null ? (
        <section className="card space-y-2 p-4" aria-label="Журнал срабатываний">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[var(--text)]">Журнал срабатываний (последние 50)</p>
            <button type="button" onClick={() => setRuns(null)} className="btn-secondary min-h-8 text-xs">
              Скрыть
            </button>
          </div>
          {runs.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">
              Записей нет: движок ещё не срабатывал или правила выключены. Журнал заполняется движком
              автоматизаций на сервере.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {runs.map((run) => (
                <li key={run.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-xs">
                  <span className="text-[var(--muted)]">{formatStamp(run.created_at)}</span>
                  <span className="font-semibold text-[var(--text)]">
                    {run.rule_id ? rulesById.get(run.rule_id) || "правило удалено" : "правило удалено"}
                  </span>
                  <span className="rounded-full bg-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--muted)]">
                    {STATUS_LABELS[run.status] || run.status}
                  </span>
                  <span className="text-[var(--muted)]">{run.trigger_code}</span>
                  {run.error ? <span className="text-[var(--status-critical-fg)]">{run.error}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
