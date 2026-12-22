"use client";

/**
 * OS-PERSONAL-SPACE (pack-276): панель пространства — элементы и удаление.
 *
 * Вынесена из `WorkspacesDashboard`: сама грузит `GET /workspaces/:id`, держит
 * форму элемента и подтверждение удаления. О удалённом пространстве сообщает
 * наверх через `onDeleted`, о закрытии — через `onClose`.
 */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Link2, Trash2 } from "lucide-react";
import {
  addWorkspaceItem,
  deleteWorkspace,
  deleteWorkspaceItem,
  getWorkspace,
  type WorkspaceItemRow,
  type WorkspaceRow,
} from "@/lib/api/workspaces";
import {
  buildItemPayload,
  itemHeadline,
  itemTypeLabel,
  kindLabel,
  validateItemDraft,
  WORKSPACE_ITEM_TYPES,
} from "./model";
import { errorMessage, kindChipClass } from "./ui";

type Props = {
  workspaceId: string;
  onClose: () => void;
  onDeleted: (id: string) => void;
};

export default function WorkspaceDetailPanel({ workspaceId, onClose, onDeleted }: Props) {
  const [detail, setDetail] = useState<{ workspace: WorkspaceRow; items: WorkspaceItemRow[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [confirmDeleteWorkspace, setConfirmDeleteWorkspace] = useState(false);
  const [workspaceBusy, setWorkspaceBusy] = useState(false);

  const [itemType, setItemType] = useState<(typeof WORKSPACE_ITEM_TYPES)[number]["value"]>("link");
  const [itemId, setItemId] = useState("");
  const [itemText, setItemText] = useState("");
  const [itemBusy, setItemBusy] = useState(false);
  const [itemError, setItemError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async (id: string, fresh = false) => {
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    setConfirmDeleteWorkspace(false);
    setItemError(null);
    setItemType("link");
    setItemId("");
    setItemText("");
    try {
      // fresh — ручной повтор: мимо окна склейки GET, иначе вернулся бы тот же отказ.
      const result = await getWorkspace(id, fresh ? { cache: "reload" } : {});
      if (result.ok && result.data?.workspace) {
        setDetail({ workspace: result.data.workspace, items: Array.isArray(result.data?.items) ? result.data.items : [] });
      } else {
        setDetailError(errorMessage(result, "Не удалось загрузить пространство"));
      }
    } catch {
      setDetailError("Не удалось загрузить пространство");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace(workspaceId);
  }, [workspaceId, loadWorkspace]);

  const handleDeleteWorkspace = useCallback(async () => {
    if (!detail) return;
    const ws = detail.workspace;
    setWorkspaceBusy(true);
    setDetailError(null);
    try {
      const result = await deleteWorkspace(ws.id);
      if (result.ok) {
        onDeleted(ws.id);
        onClose();
      } else {
        setDetailError(errorMessage(result, "Не удалось удалить пространство"));
      }
    } catch {
      setDetailError("Не удалось удалить пространство");
    } finally {
      setWorkspaceBusy(false);
      setConfirmDeleteWorkspace(false);
    }
  }, [detail, onDeleted, onClose]);

  const handleAddItem = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!detail) return;
      setItemError(null);
      const draft = { itemType, itemId, text: itemText };
      const validationError = validateItemDraft(draft);
      if (validationError) {
        setItemError(validationError);
        return;
      }
      setItemBusy(true);
      try {
        const result = await addWorkspaceItem(detail.workspace.id, buildItemPayload(draft));
        if (result.ok && result.data?.item) {
          const added = result.data.item;
          setDetail((prev) => (prev ? { ...prev, items: [...prev.items, added] } : prev));
          setItemId("");
          setItemText("");
        } else {
          setItemError(errorMessage(result, "Не удалось добавить элемент"));
        }
      } catch {
        setItemError("Не удалось добавить элемент");
      } finally {
        setItemBusy(false);
      }
    },
    [detail, itemType, itemId, itemText],
  );

  const handleDeleteItem = useCallback(
    async (itemIdValue: string) => {
      if (!detail) return;
      setItemError(null);
      setItemBusy(true);
      try {
        const result = await deleteWorkspaceItem(detail.workspace.id, itemIdValue);
        if (result.ok) {
          setDetail((prev) => (prev ? { ...prev, items: prev.items.filter((entry) => entry.id !== itemIdValue) } : prev));
        } else {
          setItemError(errorMessage(result, "Не удалось удалить элемент"));
        }
      } catch {
        setItemError("Не удалось удалить элемент");
      } finally {
        setItemBusy(false);
      }
    },
    [detail],
  );

  const sortedItems = detail ? [...detail.items].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)) : [];

  return (
    <section className="card space-y-4" aria-labelledby="workspaces-detail-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button type="button" onClick={onClose} className="btn-secondary inline-flex items-center gap-2 min-h-9 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Все пространства
          </button>
          <h2 id="workspaces-detail-title" className="mt-2 text-lg font-bold text-[var(--text)]">
            {detail?.workspace?.title ?? "Пространство"}
          </h2>
          {detail ? (
            <span className={`mt-1 inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${kindChipClass(detail.workspace.kind)}`}>
              {kindLabel(detail.workspace.kind)}
            </span>
          ) : null}
        </div>
        {detail && !detailLoading ? (
          <div className="flex flex-wrap items-center gap-2">
            {confirmDeleteWorkspace ? (
              <>
                <button type="button" onClick={() => void handleDeleteWorkspace()} disabled={workspaceBusy} className="btn-danger inline-flex items-center gap-2 min-h-9 text-xs">
                  {workspaceBusy ? "Удаление…" : "Да, удалить"}
                </button>
                <button type="button" onClick={() => setConfirmDeleteWorkspace(false)} className="btn-secondary inline-flex items-center gap-2 min-h-9 text-xs">
                  Отмена
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteWorkspace(true)}
                className="btn-secondary inline-flex items-center gap-2 min-h-9 text-xs"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Удалить пространство
              </button>
            )}
          </div>
        ) : null}
      </div>

      {detailError ? (
        <div className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-4" role="alert">
          <p className="text-sm font-semibold text-[var(--status-critical-fg)]">Не удалось открыть пространство</p>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{detailError}</p>
          <button type="button" onClick={() => void loadWorkspace(workspaceId, true)} className="btn-secondary mt-3 min-h-9 text-xs">
            Попробовать снова
          </button>
        </div>
      ) : null}

      {detailLoading ? <div className="card text-sm text-[var(--muted)]">Загрузка пространства…</div> : null}

      {detail && !detailLoading && !detailError ? (
        <>
          {/* Добавление элемента */}
          <form onSubmit={handleAddItem} noValidate className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--background)]/60 p-4" aria-label="Добавить элемент">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="workspace-item-type" className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                Тип
              </label>
              <select
                id="workspace-item-type"
                value={itemType}
                onChange={(event) => setItemType(event.target.value as typeof itemType)}
                aria-label="Тип элемента"
                className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)]"
              >
                {WORKSPACE_ITEM_TYPES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            {itemType === "link" ? (
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                Ссылка (http(s)://…)
                <input
                  type="url"
                  value={itemText}
                  onChange={(event) => setItemText(event.target.value)}
                  placeholder="https://example.com/material"
                  aria-label="URL ссылки"
                  className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm normal-case tracking-normal text-[var(--text)] outline-none focus:border-[var(--primary)]"
                />
              </label>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                  ID объекта
                  <input
                    type="text"
                    value={itemId}
                    onChange={(event) => setItemId(event.target.value)}
                    placeholder="идентификатор заметки, файла, карточки…"
                    aria-label="Идентификатор объекта"
                    className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm normal-case tracking-normal text-[var(--text)] outline-none focus:border-[var(--primary)]"
                  />
                </label>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Подпись (необязательно)
                  <input
                    type="text"
                    value={itemText}
                    onChange={(event) => setItemText(event.target.value)}
                    placeholder="Небольшая подпись"
                    aria-label="Подпись элемента"
                    className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm normal-case tracking-normal text-[var(--text)] outline-none focus:border-[var(--primary)]"
                  />
                </label>
              </div>
            )}
            {itemError ? <p className="text-xs text-[var(--status-critical-fg)]" role="alert">{itemError}</p> : null}
            <button type="submit" className="btn-primary inline-flex items-center gap-2 min-h-10 text-xs" disabled={itemBusy}>
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              {itemBusy ? "Добавление…" : "Добавить элемент"}
            </button>
          </form>

          {/* Список элементов */}
          {sortedItems.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)]/60 p-4 text-center text-sm text-[var(--muted)]">
              Пока элементов нет — добавьте ссылку или материал.
            </p>
          ) : (
            <ul className="space-y-2">
              {sortedItems.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
                        {itemTypeLabel(item.item_type)}
                      </span>
                      {item.item_type === "link" ? (
                        <a
                          href={item.text || "#"}
                          target="_blank"
                          rel="noreferrer"
                          className="break-all text-sm font-semibold text-[var(--primary)] underline"
                        >
                          {itemHeadline(item)}
                        </a>
                      ) : (
                        <span className="break-all text-sm font-semibold text-[var(--text)]">{itemHeadline(item)}</span>
                      )}
                    </div>
                    {item.item_type !== "link" && item.text ? (
                      <p className="mt-1 text-xs text-[var(--muted)]">{item.text}</p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteItem(item.id)}
                    disabled={itemBusy}
                    aria-label={`Удалить элемент ${itemHeadline(item)}`}
                    className="btn-secondary inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 text-xs"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Удалить
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </section>
  );
}
