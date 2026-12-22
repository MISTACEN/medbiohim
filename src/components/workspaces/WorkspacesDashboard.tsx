"use client";

/**
 * OS-PERSONAL-SPACE (pack-268): список пространств, создание и панель пространства.
 *
 * Работает исключительно через `src/lib/api/workspaces` и реестр endpoints —
 * никаких сырых путей в компоненте. Данные из API не кэшируются мимо `api()`.
 * Форма создания и панель пространства вынесены рядом
 * (`WorkspaceCreateForm.tsx`, `WorkspaceDetailPanel.tsx`, pack-276).
 */
import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { listWorkspaces, type WorkspaceRow } from "@/lib/api/workspaces";
import { kindLabel } from "./model";
import { errorMessage, kindChipClass } from "./ui";
import WorkspaceCreateForm from "./WorkspaceCreateForm";
import WorkspaceDetailPanel from "./WorkspaceDetailPanel";

export default function WorkspacesDashboard() {
  const { user, loading: authLoading } = useAuth();

  const [spaces, setSpaces] = useState<WorkspaceRow[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const loadList = useCallback(async (fresh = false) => {
    setListLoading(true);
    setListError(null);
    try {
      // fresh — ручной повтор/обновление: мимо окна склейки GET, иначе вернулся бы тот же отказ.
      const result = await listWorkspaces(fresh ? { cache: "reload" } : {});
      if (result.ok) {
        setSpaces(Array.isArray(result.data?.items) ? result.data.items : []);
      } else {
        setListError(errorMessage(result, "Не удалось загрузить пространства"));
      }
    } catch {
      setListError("Не удалось загрузить пространства");
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void loadList();
  }, [user, loadList]);

  const handleCreated = useCallback((created: WorkspaceRow) => {
    setSpaces((prev) => [created, ...prev.filter((row) => row.id !== created.id)]);
  }, []);

  const handleDeleted = useCallback((id: string) => {
    setSpaces((prev) => prev.filter((row) => row.id !== id));
  }, []);

  if (authLoading) {
    return <div className="card text-sm text-[var(--muted)]">Загрузка…</div>;
  }

  if (!user) {
    return (
      <section className="card" aria-label="Пространства">
        <p className="text-lg font-bold text-[var(--text)]">Войдите, чтобы увидеть рабочие пространства</p>
        <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
          Пространства — набор заметок, ссылок и материалов. Личное пространство видно только вам, групповое — участникам группы.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {/* --- Создание пространства --- */}
      <WorkspaceCreateForm onCreated={handleCreated} />

      {/* --- Список пространств --- */}
      <section aria-labelledby="workspaces-list-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="workspaces-list-title" className="text-base font-bold text-[var(--text)]">
            Мои пространства
          </h2>
          <button type="button" onClick={() => void loadList(true)} className="btn-secondary inline-flex items-center gap-2 min-h-9 text-xs" disabled={listLoading}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {listLoading ? "Загрузка…" : "Обновить"}
          </button>
        </div>

        {listError ? (
          <div className="card border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]" role="alert">
            <p className="text-sm font-semibold text-[var(--status-critical-fg)]">Не удалось загрузить пространства</p>
            <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{listError}</p>
            <button type="button" onClick={() => void loadList(true)} className="btn-secondary mt-3 min-h-9 text-xs">
              Попробовать снова
            </button>
          </div>
        ) : null}

        {!listError && listLoading ? (
          <div className="card text-sm text-[var(--muted)]">Загрузка пространств…</div>
        ) : null}

        {!listError && !listLoading && spaces.length === 0 ? (
          <div className="card text-center">
            <p className="text-sm font-semibold text-[var(--text)]">Пространств пока нет</p>
            <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
              Создайте личное, учебное или групповое пространство — в него попадут заметки, ссылки и материалы по одному месту.
            </p>
          </div>
        ) : null}

        {!listError && !listLoading && spaces.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {spaces.map((space) => (
              <li key={space.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(space.id)}
                  className={[
                    "card flex min-h-[96px] w-full flex-col items-start gap-2 text-left transition-all",
                    selectedId === space.id ? "border-[var(--primary)] ring-1 ring-[var(--primary)]" : "hover:border-[var(--primary)]",
                  ].join(" ")}
                  aria-pressed={selectedId === space.id}
                >
                  <span
                    data-testid="workspace-kind-badge"
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${kindChipClass(space.kind)}`}
                  >
                    {kindLabel(space.kind)}
                  </span>
                  <span className="text-sm font-bold leading-5 text-[var(--text)]">{space.title}</span>
                  <span className="text-xs text-[var(--muted)]">{new Date(space.created_at).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" })}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {/* --- Панель пространства --- */}
      {selectedId ? (
        <WorkspaceDetailPanel key={selectedId} workspaceId={selectedId} onClose={() => setSelectedId(null)} onDeleted={handleDeleted} />
      ) : null}
    </div>
  );
}
