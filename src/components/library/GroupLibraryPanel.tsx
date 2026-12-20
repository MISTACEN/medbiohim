"use client";

/**
 * «Библиотека группы» (OS-CAT-03, стр. 83–87): список материалов группы,
 * загрузка (название, описание, файл или ссылка, 1..N групп, видимость и
 * политика скачивания), личные получатели, соуправляющие, запреты и карточка
 * прав `GroupLibraryMaterialAccess` у каждого материала.
 *
 * Данные — API воркера `/api/v1/group-library` (пак 211). Кнопки и поля
 * показываются по тем же правилам `src/lib/groupLibrary.ts`, что проверяет
 * сервер. Оформление — только токены темы (`var(--*)`), без сырых цветов.
 *
 * Форма загрузки, карточка материала и контролы доступа вынесены в соседние
 * файлы (`GroupLibraryUploadForm`, `GroupLibraryMaterialCard`,
 * `MaterialShareControls`, `MaterialAccessControls`) и реэкспортируются отсюда.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { FolderOpen, Loader2, Plus, RefreshCw } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { GroupLibraryMaterialCard } from "@/components/library/GroupLibraryMaterialCard";
import { GroupLibraryUploadForm } from "@/components/library/GroupLibraryUploadForm";
import {
  listGroupLibrary,
  listSelectableGroups,
  viewerFromUser,
  type GroupLibraryMaterialRow,
  type GroupOption,
} from "@/components/library/groupLibraryApi";
import { describeApiError } from "@/lib/errors";
import {
  isStaff,
  visibleGroupMaterials,
  type Viewer,
} from "@/lib/groupLibrary";

export { GroupLibraryMaterialCard } from "@/components/library/GroupLibraryMaterialCard";
export { GroupLibraryUploadForm } from "@/components/library/GroupLibraryUploadForm";
export { MaterialShareControls } from "@/components/library/MaterialShareControls";
export { MaterialAccessControls } from "@/components/library/MaterialAccessControls";

export type GroupLibraryPanelProps = {
  /** Ограничить список одной группой (`?group_id=`). */
  groupId?: string;
  /** Справочник групп; если не передан — подгружается `GET /groups?mine=1`. */
  groups?: GroupOption[];
  /** Зритель; если не передан — собирается из `useAuth()`. */
  viewer?: Viewer | null;
  /** Сразу открыть форму загрузки (например, по кнопке «Добавить материал»). */
  startWithForm?: boolean;
};

export function GroupLibraryPanel({ groupId, groups, viewer: viewerProp, startWithForm = false }: GroupLibraryPanelProps) {
  const auth = useAuth();
  const viewer = viewerProp !== undefined ? viewerProp : viewerFromUser(auth.user);
  const [items, setItems] = useState<GroupLibraryMaterialRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [showForm, setShowForm] = useState(startWithForm);
  const [openId, setOpenId] = useState("");
  const [fetchedGroups, setFetchedGroups] = useState<GroupOption[]>([]);

  const propKey = (groups ?? []).map((group) => `${group.id}:${group.name}`).join("|");
  const groupOptions = propKey ? (groups ?? []) : fetchedGroups;

  useEffect(() => {
    if (propKey) return;
    let alive = true;
    void listSelectableGroups().then((list) => {
      if (alive) setFetchedGroups(list);
    });
    return () => {
      alive = false;
    };
  }, [propKey]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const result = await listGroupLibrary(groupId);
    if (!result.ok) {
      setError(describeApiError(result.error));
      setLoading(false);
      return;
    }
    setItems(result.items);
    setLoading(false);
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(
    () => (viewer?.userId ? visibleGroupMaterials(viewer, items) : items),
    [items, viewer],
  );

  const canUpload = Boolean(viewer && (isStaff(viewer) || viewer.memberships.some((member) => member.isActive)));
  const groupName = useCallback(
    (id: string) => groupOptions.find((group) => group.id === id)?.name ?? id,
    [groupOptions],
  );

  return (
    <section className="card space-y-4 p-4" aria-labelledby="group-library-title" data-testid="group-library-panel">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="group-library-title" className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
            <FolderOpen className="h-5 w-5 text-[var(--primary)]" />
            Библиотека группы
          </h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            Конспекты, файлы и ссылки, которыми поделились участники группы. Добавить материал может любой участник.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!showForm && canUpload && visible.length > 0 && (
            <button
              type="button"
              onClick={() => { setShowForm(true); setNote(""); }}
              className="btn-primary inline-flex items-center gap-1.5 text-xs"
              data-testid="group-library-add-button"
            >
              <Plus className="h-4 w-4" />Добавить материал
            </button>
          )}
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Обновить список материалов группы"
            className="btn-secondary inline-flex items-center gap-1.5 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" />Обновить
          </button>
        </div>
      </header>

      {note && (
        <div role="status" className="rounded-xl bg-[var(--status-ok-bg)] px-3 py-2 text-sm text-[var(--status-ok-fg)]">
          {note}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--status-critical-bg)] px-3 py-2 text-sm text-[var(--status-critical-fg)]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-xl border border-[var(--border)] px-2 py-1 text-xs font-semibold"
          >
            Повторить
          </button>
        </div>
      )}

      {showForm && (
        <GroupLibraryUploadForm
          viewer={viewer}
          groups={groupOptions}
          defaultGroupId={groupId}
          onCancel={() => setShowForm(false)}
          onCreated={async (message) => {
            setNote(message);
            setShowForm(false);
            await load();
          }}
        />
      )}

      {loading && items.length === 0 ? (
        <p
          className="flex items-center gap-2 rounded-xl border border-dashed border-[var(--border)] p-4 text-sm text-[var(--muted)]"
          data-testid="group-library-loading"
        >
          <Loader2 className="h-4 w-4 animate-spin" />Загружаем материалы группы…
        </p>
      ) : visible.length === 0 ? (
        error ? null : (
          <div
            className="rounded-2xl border border-dashed border-[var(--border)] p-6 text-center"
            data-testid="group-library-empty"
          >
            <p className="text-sm font-semibold text-[var(--text)]">Пока никто не добавил материалы</p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Здесь появятся конспекты, файлы и ссылки, которыми поделятся участники группы.
            </p>
            {!showForm && canUpload && (
              <button
                type="button"
                onClick={() => { setShowForm(true); setNote(""); }}
                className="btn-primary mt-3 inline-flex items-center gap-1.5 text-sm"
                data-testid="group-library-add-button"
              >
                <Plus className="h-4 w-4" />Добавить материал
              </button>
            )}
            {!canUpload && !showForm && (
              <p className="mt-3 text-xs text-[var(--muted)]">Войдите как участник группы, чтобы добавить материал.</p>
            )}
          </div>
        )
      ) : (
        <ul className="space-y-3" data-testid="group-library-list">
          {visible.map((material) => (
            <li key={material.id}>
              <GroupLibraryMaterialCard
                viewer={viewer}
                material={material}
                groupName={groupName}
                open={openId === material.id}
                onToggle={() => setOpenId((current) => (current === material.id ? "" : material.id))}
                onChanged={load}
                onNotice={setNote}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default GroupLibraryPanel;
