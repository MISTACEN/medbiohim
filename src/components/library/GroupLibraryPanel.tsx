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
 */
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import {
  Download, FileText, FolderOpen, Link2, Loader2, Lock, Plus, RefreshCw, ShieldOff,
  Upload, UserPlus, Users,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { GroupLibraryMaterialAccess } from "@/components/library/GroupLibraryMaterialAccess";
import {
  addGroupLibraryBlock,
  addGroupLibraryManager,
  createGroupLibraryMaterial,
  groupLibraryDownloadUrl,
  listGroupLibrary,
  listSelectableGroups,
  shareGroupLibraryMaterial,
  unshareGroupLibraryMaterial,
  viewerFromUser,
  type GroupLibraryMaterialRow,
  type GroupLibraryUploadPayload,
  type GroupOption,
} from "@/components/library/groupLibraryApi";
import { uploadFile } from "@/lib/api/files";
import { describeApiError } from "@/lib/errors";
import {
  ACCESS_CHANGE_MESSAGES,
  MAX_BLOCKED,
  MAX_CO_MANAGERS,
  MAX_PERSONAL_RECIPIENTS,
  MAX_PUBLISH_GROUPS,
  PUBLICATION_MESSAGES,
  SHARE_MESSAGES,
  canDownloadMaterial,
  canManageAccess,
  canShareMaterial,
  canUploadToGroup,
  isStaff,
  visibleGroupMaterials,
  type DownloadPolicy,
  type GroupLibraryMaterial,
  type MaterialListing,
  type Viewer,
} from "@/lib/groupLibrary";

const LISTING_LABELS: Record<MaterialListing, string> = {
  group: "Видна группе",
  recipients: "Только получателям",
};

const DOWNLOAD_LABELS: Record<DownloadPolicy, string> = {
  viewers: "Скачивание всем, кому видно",
  managers: "Скачивание только управляющим",
};

function parseIds(value: string): string[] {
  const out: string[] = [];
  for (const part of value.split(/[\s,;]+/)) {
    const id = part.trim();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function formatUploadedAt(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
}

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

/** Карточка материала: сведения, скачивание, права и управление доступом. */
export function GroupLibraryMaterialCard({
  viewer,
  material,
  groupName,
  open,
  onToggle,
  onChanged,
  onNotice,
}: {
  viewer: Viewer | null;
  material: GroupLibraryMaterialRow;
  groupName: (id: string) => string;
  open: boolean;
  onToggle: () => void;
  onChanged: () => Promise<void> | void;
  onNotice: (message: string) => void;
}) {
  const uploaded = formatUploadedAt(material.uploadedAt);
  const downloadAllowed = canDownloadMaterial(viewer, material);
  const shareAllowed = canShareMaterial(viewer, material);
  const accessAllowed = canManageAccess(viewer, material);
  const groupNames = material.groupIds.map(groupName);

  return (
    <article
      className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3"
      data-testid={`group-library-material-${material.id}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-[var(--text)]">{material.title}</h3>
          {material.description && (
            <p className="mt-0.5 text-xs text-[var(--muted)]">{material.description}</p>
          )}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--muted)]">
            {uploaded && <span>{uploaded}</span>}
            {groupNames.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <Users className="h-3 w-3" />{groupNames.join(", ")}
              </span>
            )}
            {material.fileId ? (
              <span className="inline-flex items-center gap-1"><FileText className="h-3 w-3" />файл</span>
            ) : material.externalUrl ? (
              <span className="inline-flex items-center gap-1"><Link2 className="h-3 w-3" />ссылка</span>
            ) : null}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[var(--muted)]">
              {LISTING_LABELS[material.access.listing]}
            </span>
            <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[var(--muted)]">
              {DOWNLOAD_LABELS[material.access.download]}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {downloadAllowed && (
            <a
              href={groupLibraryDownloadUrl(material.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold hover:border-[var(--primary)]"
            >
              <Download className="h-3.5 w-3.5" />Скачать
            </a>
          )}
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-label={`Права и доступ: ${material.title}`}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold hover:border-[var(--primary)]"
          >
            <Lock className="h-3.5 w-3.5" />Права и доступ
          </button>
        </div>
      </div>
      {open && (
        <div className="mt-3 space-y-3">
          <GroupLibraryMaterialAccess viewer={viewer} material={material} />
          {shareAllowed && (
            <MaterialShareControls material={material} onChanged={onChanged} onNotice={onNotice} />
          )}
          {accessAllowed && (
            <MaterialAccessControls material={material} onChanged={onChanged} onNotice={onNotice} />
          )}
        </div>
      )}
    </article>
  );
}

/** Список ID с вводом: личные получатели, соуправляющие, запреты. */
function IdListEditor({
  title,
  hint,
  ids,
  inputLabel,
  placeholder,
  addLabel,
  max,
  busy,
  onAdd,
  onRemove,
  testId,
}: {
  title: string;
  hint?: string;
  ids: string[];
  inputLabel: string;
  placeholder: string;
  addLabel: string;
  max?: number;
  busy: boolean;
  onAdd: (raw: string) => Promise<void> | void;
  onRemove?: (userId: string) => Promise<void> | void;
  testId: string;
}) {
  const inputId = useId();
  const [value, setValue] = useState("");
  return (
    <div className="rounded-xl border border-[var(--border)] p-3" data-testid={testId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-[var(--text)]">{title}</h4>
        {typeof max === "number" && (
          <span className="text-[11px] text-[var(--muted)]">{ids.length}/{max}</span>
        )}
      </div>
      {hint && <p className="mt-0.5 text-[11px] text-[var(--muted)]">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {ids.length === 0 ? (
          <span className="text-[11px] text-[var(--muted)]">Пока никого</span>
        ) : (
          ids.map((id) => (
            <span
              key={id}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--text)]"
            >
              {id}
              {onRemove && (
                <button
                  type="button"
                  onClick={() => void onRemove(id)}
                  disabled={busy}
                  aria-label={`Убрать: ${id}`}
                  className="rounded-full text-[var(--muted)] hover:text-[var(--danger)] disabled:opacity-50"
                >
                  ×
                </button>
              )}
            </span>
          ))
        )}
      </div>
      <form
        className="mt-2 flex flex-wrap items-center gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          const raw = value.trim();
          if (!raw) return;
          setValue("");
          void onAdd(raw);
        }}
      >
        <label htmlFor={inputId} className="sr-only">{inputLabel}</label>
        <input
          id={inputId}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={placeholder}
          className="min-w-[160px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs text-[var(--text)]"
        />
        <button
          type="submit"
          disabled={busy || !value.trim()}
          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-2 py-1 text-xs font-semibold disabled:opacity-50"
        >
          <UserPlus className="h-3.5 w-3.5" />{addLabel}
        </button>
      </form>
    </div>
  );
}

/** Личные получатели материала (стр. 84): `POST /:id/shares`, `DELETE /:id/shares/:userId`. */
function MaterialShareControls({
  material,
  onChanged,
  onNotice,
}: {
  material: GroupLibraryMaterial;
  onChanged: () => Promise<void> | void;
  onNotice: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add(raw: string) {
    const ids = parseIds(raw);
    if (!ids.length) return;
    if (material.sharedWithUserIds.length + ids.length > MAX_PERSONAL_RECIPIENTS) {
      setError(SHARE_MESSAGES.TOO_MANY_RECIPIENTS);
      return;
    }
    setBusy(true);
    setError("");
    for (const userId of ids) {
      const result = await shareGroupLibraryMaterial(material.id, userId);
      if (!result.ok) {
        setError(describeApiError(result.error));
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    onNotice("Личный доступ выдан.");
    await onChanged();
  }

  async function remove(userId: string) {
    setBusy(true);
    setError("");
    const result = await unshareGroupLibraryMaterial(material.id, userId);
    setBusy(false);
    if (!result.ok) {
      setError(describeApiError(result.error));
      return;
    }
    onNotice("Получатель убран.");
    await onChanged();
  }

  return (
    <div className="space-y-1.5">
      <IdListEditor
        title="Личные получатели"
        hint="Видят материал, даже если он опубликован только для получателей."
        ids={material.sharedWithUserIds}
        inputLabel="ID пользователя для личного доступа"
        placeholder="ID пользователя или несколько через запятую"
        addLabel="Добавить получателя"
        max={MAX_PERSONAL_RECIPIENTS}
        busy={busy}
        onAdd={add}
        onRemove={remove}
        testId="group-library-shares"
      />
      {error && <p role="alert" className="text-xs text-[var(--status-critical-fg)]">{error}</p>}
    </div>
  );
}

/** Соуправляющие и запреты (стр. 87): только управляющий доступом. */
function MaterialAccessControls({
  material,
  onChanged,
  onNotice,
}: {
  material: GroupLibraryMaterial;
  onChanged: () => Promise<void> | void;
  onNotice: (message: string) => void;
}) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function addManagers(raw: string) {
    const ids = parseIds(raw);
    if (!ids.length) return;
    if (material.access.coManagerUserIds.length + ids.length > MAX_CO_MANAGERS) {
      setError(`Соуправляющих — не больше ${MAX_CO_MANAGERS}`);
      return;
    }
    setBusy("managers");
    setError("");
    for (const userId of ids) {
      const result = await addGroupLibraryManager(material.id, userId);
      if (!result.ok) {
        setError(describeApiError(result.error));
        setBusy("");
        return;
      }
    }
    setBusy("");
    onNotice("Соуправляющий добавлен.");
    await onChanged();
  }

  async function addBlocks(raw: string) {
    const ids = parseIds(raw);
    if (!ids.length) return;
    if (material.access.blockedUserIds.length + ids.length > MAX_BLOCKED) {
      setError(`В списке запрета — не больше ${MAX_BLOCKED}`);
      return;
    }
    if (ids.includes(material.ownerId)) {
      setError(ACCESS_CHANGE_MESSAGES.OWNER_BLOCKED);
      return;
    }
    setBusy("blocks");
    setError("");
    for (const userId of ids) {
      const result = await addGroupLibraryBlock(material.id, userId);
      if (!result.ok) {
        setError(describeApiError(result.error));
        setBusy("");
        return;
      }
    }
    setBusy("");
    onNotice("Доступ запрещён.");
    await onChanged();
  }

  return (
    <div className="space-y-1.5">
      <IdListEditor
        title="Соуправляющие"
        hint="Редактируют описание и распространяют материал, но не меняют правила доступа."
        ids={material.access.coManagerUserIds}
        inputLabel="ID соуправляющего"
        placeholder="ID пользователя или несколько через запятую"
        addLabel="Добавить соуправляющего"
        max={MAX_CO_MANAGERS}
        busy={busy !== ""}
        onAdd={addManagers}
        testId="group-library-managers"
      />
      <IdListEditor
        title="Запрет доступа"
        hint="Запрет сильнее любого разрешения, кроме прав автора."
        ids={material.access.blockedUserIds}
        inputLabel="ID пользователя для запрета"
        placeholder="ID пользователя или несколько через запятую"
        addLabel="Запретить доступ"
        max={MAX_BLOCKED}
        busy={busy !== ""}
        onAdd={addBlocks}
        testId="group-library-blocks"
      />
      {error && (
        <p role="alert" className="inline-flex items-center gap-1 text-xs text-[var(--status-critical-fg)]">
          <ShieldOff className="h-3.5 w-3.5" />{error}
        </p>
      )}
    </div>
  );
}

/** Форма загрузки материала (стр. 83–87): файл или ссылка, 1..N групп. */
export function GroupLibraryUploadForm({
  viewer,
  groups,
  defaultGroupId,
  onCancel,
  onCreated,
}: {
  viewer: Viewer | null;
  groups: GroupOption[];
  defaultGroupId?: string;
  onCancel: () => void;
  onCreated: (message: string) => void | Promise<void>;
}) {
  const titleId = useId();
  const descId = useId();
  const linkId = useId();
  const fileId = useId();
  const listingId = useId();
  const downloadId = useId();
  const recipientsId = useId();

  const allowedGroups = useMemo(
    () => groups.filter((group) => canUploadToGroup(viewer, group.id)),
    [groups, viewer],
  );

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [selected, setSelected] = useState<string[]>(() => {
    const preferred = String(defaultGroupId ?? "").trim();
    if (preferred && groups.some((group) => group.id === preferred) && canUploadToGroup(viewer, preferred)) {
      return [preferred];
    }
    return [];
  });
  const [listing, setListing] = useState<MaterialListing>("group");
  const [downloadPolicy, setDownloadPolicy] = useState<DownloadPolicy>("viewers");
  const [recipients, setRecipients] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    // Справочник групп мог прийти после открытия формы — подставляем домашнюю группу.
    const preferred = String(defaultGroupId ?? "").trim();
    if (!preferred) return;
    if (!groups.some((group) => group.id === preferred) || !canUploadToGroup(viewer, preferred)) return;
    setSelected((current) => (current.length ? current : [preferred]));
  }, [defaultGroupId, groups, viewer]);

  function toggleGroup(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const cleanTitle = title.trim();
    const targetIds = selected.filter((id) => allowedGroups.some((group) => group.id === id));
    const recipientIds = parseIds(recipients);
    if (!cleanTitle) {
      setError("Укажите название материала");
      return;
    }
    if (targetIds.length === 0) {
      setError(PUBLICATION_MESSAGES.EMPTY_TARGETS);
      return;
    }
    if (targetIds.length > MAX_PUBLISH_GROUPS) {
      setError(PUBLICATION_MESSAGES.TOO_MANY_GROUPS);
      return;
    }
    if (listing === "recipients" && recipientIds.length === 0) {
      setError(ACCESS_CHANGE_MESSAGES.RECIPIENTS_REQUIRED);
      return;
    }
    // Материал-заметка без файла допустим (file_id = null) — сервер решает сам.

    setBusy("upload");
    let fileIdValue: string | null = null;
    if (file) {
      setBusy("file");
      const uploaded = await uploadFile(file, targetIds[0]);
      if (!uploaded.ok) {
        setError(describeApiError(uploaded.error));
        setBusy("");
        return;
      }
      const uploadedFile = (uploaded.data as { file?: { id?: unknown }; id?: unknown } | null)?.file;
      fileIdValue = String(uploadedFile?.id ?? (uploaded.data as { id?: unknown } | null)?.id ?? "").trim() || null;
      if (!fileIdValue) {
        setError("Сервер не вернул идентификатор файла");
        setBusy("");
        return;
      }
      setBusy("upload");
    }

    const payload: GroupLibraryUploadPayload = {
      title: cleanTitle,
      group_ids: targetIds,
      listing,
      download_policy: downloadPolicy,
      file_id: fileIdValue,
    };
    if (description.trim()) payload.description = description.trim();
    if (link.trim()) payload.external_url = link.trim();
    if (recipientIds.length) payload.recipient_user_ids = recipientIds;

    const result = await createGroupLibraryMaterial(payload);
    setBusy("");
    if (!result.ok) {
      setError(describeApiError(result.error));
      return;
    }
    await onCreated("Материал добавлен в библиотеку группы.");
  }

  return (
    <form
      className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
      onSubmit={(event) => void submit(event)}
      aria-labelledby="group-library-upload-title"
      data-testid="group-library-upload-form"
    >
      <h3 id="group-library-upload-title" className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
        <Upload className="h-4 w-4" />Новый материал
      </h3>

      <div className="grid gap-3 sm:grid-cols-2">
        <label htmlFor={titleId} className="text-sm">
          <span className="mb-1 block text-xs font-semibold text-[var(--muted)]">Название</span>
          <input
            id={titleId}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={240}
            aria-required="true"
            placeholder="Например: конспект по ферментам"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--text)]"
          />
        </label>
        <label htmlFor={linkId} className="text-sm">
          <span className="mb-1 block text-xs font-semibold text-[var(--muted)]">Ссылка на материал</span>
          <input
            id={linkId}
            type="url"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="https://…"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--text)]"
          />
        </label>
      </div>

      <label htmlFor={descId} className="block text-sm">
        <span className="mb-1 block text-xs font-semibold text-[var(--muted)]">Описание</span>
        <textarea
          id={descId}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={2}
          maxLength={1000}
          placeholder="Коротко: что внутри и для чего"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--text)]"
        />
      </label>

      <label htmlFor={fileId} className="block text-sm">
        <span className="mb-1 block text-xs font-semibold text-[var(--muted)]">Файл (PDF, DOCX, TXT, изображение)</span>
        <input
          id={fileId}
          type="file"
          accept=".pdf,.txt,.doc,.docx,image/jpeg,image/png,image/webp"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--text)]"
        />
      </label>

      <fieldset>
        <legend className="text-xs font-semibold text-[var(--muted)]">
          Группы публикации (1–{MAX_PUBLISH_GROUPS})
        </legend>
        {allowedGroups.length === 0 ? (
          <p className="mt-1 text-xs text-[var(--muted)]">Нет групп, куда вы можете публиковать.</p>
        ) : (
          <div className="mt-1 flex flex-wrap gap-2">
            {allowedGroups.map((group) => (
              <label
                key={group.id}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-2 py-1 text-xs text-[var(--text)]"
              >
                <input
                  type="checkbox"
                  checked={selected.includes(group.id)}
                  onChange={() => toggleGroup(group.id)}
                />
                {group.name}
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <label htmlFor={listingId} className="text-sm">
          <span className="mb-1 block text-xs font-semibold text-[var(--muted)]">Кто видит материал</span>
          <select
            id={listingId}
            value={listing}
            onChange={(event) => setListing(event.target.value === "recipients" ? "recipients" : "group")}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--text)]"
          >
            <option value="group">Вся группа</option>
            <option value="recipients">Только личные получатели</option>
          </select>
        </label>
        <label htmlFor={downloadId} className="text-sm">
          <span className="mb-1 block text-xs font-semibold text-[var(--muted)]">Кто может скачивать</span>
          <select
            id={downloadId}
            value={downloadPolicy}
            onChange={(event) => setDownloadPolicy(event.target.value === "managers" ? "managers" : "viewers")}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--text)]"
          >
            <option value="viewers">Все, кому видно</option>
            <option value="managers">Только управляющие</option>
          </select>
        </label>
      </div>

      {listing === "recipients" && (
        <label htmlFor={recipientsId} className="block text-sm">
          <span className="mb-1 block text-xs font-semibold text-[var(--muted)]">
            Личные получатели (ID через запятую)
          </span>
          <input
            id={recipientsId}
            value={recipients}
            onChange={(event) => setRecipients(event.target.value)}
            placeholder="user-id-1, user-id-2"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--text)]"
          />
        </label>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-[var(--status-critical-bg)] px-3 py-2 text-sm text-[var(--status-critical-fg)]">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy !== ""} className="btn-primary inline-flex items-center gap-1.5 text-sm">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {busy === "file" ? "Загружаем файл…" : "Опубликовать материал"}
        </button>
        <button type="button" onClick={onCancel} disabled={busy !== ""} className="btn-secondary text-sm">
          Отмена
        </button>
        {!viewer && <span className="text-xs text-[var(--muted)]">Нужно войти, чтобы добавить материал.</span>}
      </div>
    </form>
  );
}

export default GroupLibraryPanel;
