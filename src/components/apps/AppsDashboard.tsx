"use client";

/**
 * MEDBIOHIM OS — экран мини-приложений: список своих и публичных приложений,
 * создание/редактирование и запуск с сохранением прогресса в os_app_runs.
 */
import { useCallback, useEffect, useState } from "react";
import { Blocks, Pencil, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { deleteApp, listApps, updateApp, type OsAppRow } from "@/lib/api/apps";
import { BLOCK_SPECS, type BlockType } from "@/lib/apps/blocks";
import AppEditor from "./AppEditor";
import AppRenderer from "./AppRenderer";
import { blockKey, errorMessage, KIND_LABELS } from "./model";

export default function AppsDashboard() {
  const { user, loading: authLoading } = useAuth();
  const [apps, setApps] = useState<OsAppRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<OsAppRow | "new" | null>(null);
  const [running, setRunning] = useState<OsAppRow | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (fresh = false) => {
    setLoading(true);
    setError(null);
    const result = await listApps(fresh ? { cache: "reload" } : {});
    if (result.ok) setApps(Array.isArray(result.data?.items) ? result.data.items : []);
    else setError(errorMessage(result, "Не удалось загрузить приложения"));
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const handleSaved = useCallback((saved: OsAppRow) => {
    setApps((prev) => [saved, ...prev.filter((row) => row.id !== saved.id)]);
    setEditing(null);
    setRunning(saved);
  }, []);

  async function remove(app: OsAppRow) {
    if (confirmId !== app.id) {
      setConfirmId(app.id);
      return;
    }
    setBusyId(app.id);
    const result = await deleteApp(app.id);
    setBusyId(null);
    setConfirmId(null);
    if (result.ok) setApps((prev) => prev.filter((row) => row.id !== app.id));
    else setError(errorMessage(result, "Не удалось удалить приложение"));
  }

  async function togglePublic(app: OsAppRow) {
    setBusyId(app.id);
    const result = await updateApp(app.id, { is_public: !app.is_public });
    setBusyId(null);
    if (result.ok) setApps((prev) => prev.map((row) => (row.id === app.id ? result.data.app : row)));
    else setError(errorMessage(result, "Не удалось изменить доступ"));
  }

  if (authLoading) return <div className="card text-sm text-[var(--muted)]">Загрузка…</div>;

  if (!user) {
    return (
      <section className="card" aria-label="Мини-приложения">
        <p className="text-lg font-bold text-[var(--text)]">Войдите, чтобы собирать мини-приложения</p>
        <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
          Приложения собираются из блоков: тест-драйв по своим вопросам, подбор пар, карточки SRS, конспект-план, виджет прогресса, хаб ресурсов и ИИ-ассистент.
        </p>
      </section>
    );
  }

  if (running) return <AppRenderer app={running} onBack={() => setRunning(null)} />;
  if (editing) {
    return (
      <AppEditor
        initial={editing === "new" ? null : editing}
        onSaved={handleSaved}
        onCancel={() => setEditing(null)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--muted)]">Свои и публичные приложения. Прогресс сохраняется в аккаунте и доступен с другого устройства.</p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void load(true)} className="btn-secondary inline-flex min-h-9 items-center gap-1.5 text-xs" disabled={loading}>
            <RefreshCw className="h-3.5 w-3.5" /> {loading ? "Загрузка…" : "Обновить"}
          </button>
          <button type="button" onClick={() => setEditing("new")} className="btn-primary inline-flex min-h-9 items-center gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" /> Новое приложение
          </button>
        </div>
      </div>

      {error ? (
        <div className="card border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]" role="alert">
          <p className="text-sm font-semibold text-[var(--status-critical-fg)]">{error}</p>
          <button type="button" onClick={() => void load(true)} className="btn-secondary mt-2 min-h-8 text-xs">Попробовать снова</button>
        </div>
      ) : null}

      {!error && loading ? <div className="card p-4 text-sm text-[var(--muted)]">Загружаем приложения…</div> : null}

      {!error && !loading && apps.length === 0 ? (
        <div className="card p-6 text-center">
          <Blocks className="mx-auto h-8 w-8 text-[var(--primary)]" aria-hidden />
          <p className="mt-2 text-sm font-semibold text-[var(--text)]">Приложений пока нет</p>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
            Соберите свой пульт перед зачётом: например, тест по личным вопросам + виджет прогресса + ИИ-ассистент.
          </p>
          <button type="button" onClick={() => setEditing("new")} className="btn-primary mt-3 inline-flex min-h-9 items-center gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" /> Создать первое приложение
          </button>
        </div>
      ) : null}

      {!error && !loading && apps.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {apps.map((app) => {
            const mine = String(app.owner_id) === String(user.id);
            const blocks = Array.isArray(app.schema?.blocks) ? app.schema.blocks : [];
            return (
              <li key={app.id} className="card flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--primary)]">{KIND_LABELS[app.kind] || app.kind}</span>
                  <span className="rounded-full bg-[var(--border)] px-2 py-0.5 text-[11px] font-semibold text-[var(--muted)]">{mine ? (app.is_public ? "моё · публичное" : "моё") : "публичное"}</span>
                  <span className="text-[11px] text-[var(--muted)]">v{app.version}</span>
                </div>
                <p className="text-sm font-bold leading-5 text-[var(--text)]">{app.title}</p>
                {app.description ? <p className="text-xs leading-5 text-[var(--muted)]">{app.description}</p> : null}
                <div className="flex flex-wrap gap-1">
                  {blocks.slice(0, 5).map((block, index) => (
                    <span key={`${blockKey(block, index)}-${index}`} className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--muted)]">
                      {BLOCK_SPECS[block.type as BlockType]?.title || block.type}
                    </span>
                  ))}
                  {blocks.length > 5 ? <span className="text-[11px] text-[var(--muted)]">+{blocks.length - 5}</span> : null}
                </div>
                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2">
                  <button type="button" onClick={() => setRunning(app)} className="btn-primary inline-flex min-h-8 items-center gap-1 text-xs">
                    <Play className="h-3.5 w-3.5" /> Открыть
                  </button>
                  {mine ? (
                    <>
                      <button type="button" onClick={() => setEditing(app)} className="btn-secondary inline-flex min-h-8 items-center gap-1 text-xs">
                        <Pencil className="h-3.5 w-3.5" /> Изменить
                      </button>
                      <button type="button" onClick={() => void togglePublic(app)} disabled={busyId === app.id} className="btn-secondary min-h-8 text-xs">
                        {app.is_public ? "Скрыть из публичных" : "Опубликовать"}
                      </button>
                      <button type="button" onClick={() => void remove(app)} disabled={busyId === app.id} className="inline-flex min-h-8 items-center gap-1 rounded-xl border border-[var(--border)] px-2.5 text-xs font-semibold text-[var(--status-critical-fg)]">
                        <Trash2 className="h-3.5 w-3.5" /> {confirmId === app.id ? "Точно удалить?" : "Удалить"}
                      </button>
                    </>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
