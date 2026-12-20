"use client";

import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Loader2, Upload } from "lucide-react";
import { parseIds } from "@/components/library/GroupLibraryUtils";
import {
  createGroupLibraryMaterial,
  type GroupLibraryUploadPayload,
  type GroupOption,
} from "@/components/library/groupLibraryApi";
import { uploadFile } from "@/lib/api/files";
import { describeApiError } from "@/lib/errors";
import {
  ACCESS_CHANGE_MESSAGES,
  MAX_PUBLISH_GROUPS,
  PUBLICATION_MESSAGES,
  canUploadToGroup,
  type DownloadPolicy,
  type MaterialListing,
  type Viewer,
} from "@/lib/groupLibrary";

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
