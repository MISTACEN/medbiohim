"use client";

/**
 * Админские «Материалы» — таблица `public.materials` (P-109).
 *
 * Раньше вкладка читала `public.files` (пусто) и создавала только файлы, поэтому
 * 87 материалов сайта в админке не было видно. Здесь: список с публикацией,
 * переименование, снятие с публикации и загрузка файла, которая сразу создаёт
 * материал-черновик.
 */

import { useCallback, useEffect, useState } from "react";
import {
  adminCreateMaterial,
  adminListMaterials,
  adminUnpublishMaterial,
  adminUpdateMaterial,
  listSubjects,
  uploadFile,
} from "@/lib/api";
import { typeLabel } from "@/components/materials/model";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { describeApiError } from "@/lib/errors";

type Props = { onMessage?: (message: string, error?: boolean) => void };
type Row = Record<string, any>;

/** Тип материала по расширению: публичная страница понимает эти значения. */
function guessType(name: string) {
  const ext = name.toLowerCase().split(".").pop() || "";
  if (ext === "pdf") return "pdf";
  if (ext === "pptx" || ext === "ppt") return "pptx";
  if (ext === "docx" || ext === "doc") return "docx";
  if (ext === "html" || ext === "htm") return "html";
  if (ext === "mp4" || ext === "webm") return "video";
  if (ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "webp") return "table";
  return "other";
}

function subjectName(row: Row): string {
  const subject = Array.isArray(row.subjects) ? row.subjects[0] : row.subjects;
  return String(subject?.name || "");
}

function fileName(row: Row): string {
  const file = Array.isArray(row.files) ? row.files[0] : row.files;
  return String(file?.original_name || "");
}

export function MaterialsPanel({ onMessage }: Props) {
  const { confirm, dialog } = useConfirm();
  const [items, setItems] = useState<Row[]>([]);
  const [subjects, setSubjects] = useState<Row[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  const reload = useCallback(async () => {
    const r = await adminListMaterials();
    if (r.ok) setItems(r.data.items || []);
    else onMessage?.(describeApiError(r.error), true);
  }, [onMessage]);

  useEffect(() => {
    void reload();
    void (async () => {
      const s = await listSubjects();
      if (s.ok) setSubjects(s.data.items as Row[]);
    })();
  }, [reload]);

  async function upload(file: File) {
    setBusy(true);
    const uploaded = await uploadFile(file);
    if (!uploaded.ok) {
      setBusy(false);
      return onMessage?.(describeApiError(uploaded.error), true);
    }
    const created = await adminCreateMaterial({
      title: file.name.replace(/\.[^.]+$/, ""),
      type: guessType(file.name),
      file_id: uploaded.data?.file?.id,
      subject_id: subjectId || undefined,
    });
    setBusy(false);
    if (!created.ok) return onMessage?.(describeApiError(created.error), true);
    await reload();
    onMessage?.("Материал создан черновиком — проверьте название и опубликуйте");
  }

  async function patch(id: string, payload: Record<string, unknown>, message: string) {
    const r = await adminUpdateMaterial(id, payload);
    if (!r.ok) return onMessage?.(describeApiError(r.error), true);
    await reload();
    onMessage?.(message);
  }

  async function unpublish(id: string) {
    const agreed = await confirm({
      title: "Снять материал с публикации?",
      description: "Материал пропадёт со страницы /materials, но останется в базе и вернётся кнопкой «Опубликовать».",
      confirmLabel: "Снять",
      danger: true,
    });
    if (!agreed) return;
    const r = await adminUnpublishMaterial(id);
    if (!r.ok) return onMessage?.(describeApiError(r.error), true);
    await reload();
    onMessage?.("Материал снят с публикации");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-4">
        <label className="btn-primary cursor-pointer">
          Загрузить файл
          <input
            type="file"
            className="hidden"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file);
              event.currentTarget.value = "";
            }}
          />
        </label>
        <select
          value={subjectId}
          onChange={(event) => setSubjectId(event.target.value)}
          className="min-h-10 rounded-xl border px-3 text-sm"
          aria-label="Предмет нового материала"
        >
          <option value="">Предмет — не указан</option>
          {subjects.map((subject) => (
            <option key={String(subject.id)} value={String(subject.id)}>
              {String(subject.name)}
            </option>
          ))}
        </select>
        <span className="text-xs text-[var(--muted)]">
          До 12 МБ · файл сразу становится материалом-черновиком.
        </span>
      </div>

      <div className="text-xs text-[var(--muted)]">
        Всего материалов: {items.length} · опубликовано: {items.filter((item) => item.is_published).length}
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item, index) => {
          const id = String(item.id || index);
          return (
            <div key={id} className="rounded-xl border p-3">
              {editingId === id ? (
                <div className="flex gap-2">
                  <input
                    value={editingTitle}
                    onChange={(event) => setEditingTitle(event.target.value)}
                    className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
                    aria-label="Название материала"
                  />
                  <button
                    type="button"
                    className="rounded bg-[var(--primary-solid)] px-2 py-1 text-xs text-[var(--on-primary)]"
                    onClick={async () => {
                      if (!editingTitle.trim()) return onMessage?.("Укажите название", true);
                      await patch(id, { title: editingTitle.trim() }, "Название сохранено");
                      setEditingId(null);
                    }}
                  >
                    Сохранить
                  </button>
                </div>
              ) : (
                <div className="font-medium line-clamp-2">{String(item.title || "Без названия")}</div>
              )}
              <div className="mt-1 text-xs text-[var(--muted)]">
                {typeLabel(String(item.type || ""))}
                {subjectName(item) ? ` · ${subjectName(item)}` : ""}
                {fileName(item) ? ` · ${fileName(item)}` : ""}
              </div>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                <span
                  className={
                    item.is_published
                      ? "rounded-full bg-[var(--status-ok-bg)] px-2 py-0.5 text-[var(--status-ok-fg)]"
                      : "rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[var(--muted)]"
                  }
                >
                  {item.is_published ? "опубликован" : "черновик"}
                </span>
                <button
                  type="button"
                  className="rounded-xl border px-2 py-0.5"
                  onClick={() => {
                    setEditingId(id);
                    setEditingTitle(String(item.title || ""));
                  }}
                >
                  Переименовать
                </button>
                {item.is_published ? (
                  <button type="button" className="text-[var(--status-critical-fg)]" onClick={() => void unpublish(id)}>
                    Снять с публикации
                  </button>
                ) : (
                  <button
                    type="button"
                    className="rounded-xl border px-2 py-0.5"
                    onClick={() => void patch(id, { is_published: true }, "Материал опубликован")}
                  >
                    Опубликовать
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {items.length === 0 && <div className="text-sm text-[var(--muted)]">Материалов пока нет.</div>}
      {dialog}
    </div>
  );
}
