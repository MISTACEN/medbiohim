"use client";

/**
 * Личные занятия преподавателя (модуль teacher).
 *
 * Единый редактор RichLectureEditor — тот же, что в админ-консоли и у
 * студентов-авторов: формулы, chem-схемы, таблицы, индексы, вложения.
 * Хранение — маршруты /my-lectures: автор видит и правит только свои
 * занятия; публикация помечает их для общей проверки.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Loader2, Plus, Save } from "lucide-react";
import { RichLectureEditor } from "@/components/editor/RichLectureEditor";
import { SubjectSelect } from "@/components/SubjectSelect";
import {
  createMyLecture,
  deleteMyLecture,
  listMyLectures,
  publishMyLecture,
  reportMyLecture,
  updateMyLecture,
} from "@/lib/api/myLectures";
import { describeApiError } from "@/lib/errors";

type LectureItem = {
  id: string;
  title?: string;
  /** OS-CAT-04: предмет занятия — строка `subjects` (необязателен). */
  subject_id?: string;
  subject_slug?: string;
  topic?: string;
  body_md?: string;
  body_html?: string;
  status?: string;
  updated_at?: string;
};

type EditorAttachment = {
  type: "image" | "video" | "pdf" | "file";
  name: string;
  url: string;
  caption?: string;
  mime_type?: string;
};

const EMPTY = { title: "", subject_id: "", subject_slug: "", topic: "", body_md: "", body_html: "" };

export function MyLectures() {
  const [items, setItems] = useState<LectureItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [creating, setCreating] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState({ ...EMPTY });
  const [attachments, setAttachments] = useState<EditorAttachment[]>([]);
  // OS-CAT-04: фильтр списка по предмету — `?subject_id=` в /my-lectures.
  const [filterSubjectId, setFilterSubjectId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const result: any = await listMyLectures(filterSubjectId || undefined);
    if (result?.ok) setItems(Array.isArray(result.data?.items) ? result.data.items : []);
    else setError(describeApiError(result?.error));
    setLoading(false);
  }, [filterSubjectId]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setDraft({ ...EMPTY });
    setAttachments([]);
    setEditId(null);
    setCreating(true);
    setNote("");
  }

  function openEdit(lecture: LectureItem) {
    setDraft({
      title: String(lecture.title || ""),
      subject_id: String(lecture.subject_id || ""),
      subject_slug: String(lecture.subject_slug || ""),
      topic: String(lecture.topic || ""),
      body_md: String(lecture.body_md || ""),
      body_html: String(lecture.body_html || ""),
    });
    setAttachments(Array.isArray((lecture as any).attachments) ? ((lecture as any).attachments as EditorAttachment[]) : []);
    setCreating(false);
    setEditId(String(lecture.id));
    setNote("");
  }

  function close() {
    setCreating(false);
    setEditId(null);
    setDraft({ ...EMPTY });
  }

  async function save() {
    if (!draft.title.trim()) {
      setNote("Название занятия обязательно");
      return;
    }
    const payload = {
      title: draft.title,
      subject_id: draft.subject_id || null,
      subject_slug: draft.subject_slug || "general",
      topic: draft.topic,
      body_md: draft.body_md,
      body_html: draft.body_html,
      attachments,
    };
    setBusy("save");
    setNote("");
    const result: any = editId
      ? await updateMyLecture(editId, payload)
      : await createMyLecture(payload);
    setBusy("");
    if (result?.ok) {
      setNote(editId ? "Лекция сохранена" : "Лекция создана (черновик)");
      close();
      await load();
    } else {
      setNote(describeApiError(result?.error));
    }
  }

  async function publish(lecture: LectureItem) {
    setBusy("publish-" + lecture.id);
    const result: any = await publishMyLecture(lecture.id);
    setBusy("");
    setNote(result?.ok ? "Отправлено на публикацию" : describeApiError(result?.error));
    await load();
  }

  async function remove(lecture: LectureItem) {
    if (!lecture.id) return;
    setBusy("delete-" + lecture.id);
    setError("");
    const result: any = await deleteMyLecture(lecture.id);
    setBusy("");
    if (!result?.ok) {
      setError(describeApiError(result?.error));
      return;
    }
    setItems((current) => current.filter((item) => item.id !== lecture.id));
  }

  // OS-CAT-06: сообщение об ошибке в лекции — уходит в очередь content_reports.
  async function report(lecture: LectureItem) {
    if (!lecture.id) return;
    const message = window.prompt("Пожаловаться на лекцию: что не так? Опишите ошибку (минимум 3 символа)");
    if (message === null) return;
    if (message.trim().length < 3) {
      setNote("Опишите ошибку: минимум 3 символа");
      return;
    }
    setBusy("report-" + lecture.id);
    setError("");
    const result: any = await reportMyLecture(lecture.id, { kind: "error", message: message.trim() });
    setBusy("");
    setNote(result?.ok ? "Сообщение об ошибке отправлено" : describeApiError(result?.error));
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <BookOpen className="h-5 w-5 text-[var(--primary)]" /> Мои лекции
        </h2>
        <button type="button" onClick={openCreate} className="btn-secondary inline-flex items-center gap-1">
          <Plus className="h-4 w-4" /> Новая лекция
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <SubjectSelect
          value={filterSubjectId}
          onChange={(next) => setFilterSubjectId(next)}
          label="Фильтр по предмету"
          emptyLabel="Все предметы"
          testId="my-lectures-subject-filter"
        />
      </div>

      {note && <div className="rounded-xl border border-[var(--primary-border)] bg-[var(--primary-soft)] p-3 text-sm text-[var(--primary)]">{note}</div>}
      {error && <div className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-sm text-[var(--status-critical-fg)]">{error}</div>}
      {loading && (
        <div className="flex items-center gap-2 p-4 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" /> Загрузка…
        </div>
      )}

      {!loading && !creating && editId == null && (
        <div className="space-y-2">
          {items.length === 0 && (
            <div className="card p-5 text-sm text-[var(--muted)]">
              Пока нет личных занятий. Создайте первую лекцию — редактор поддерживает формулы, таблицы, схемы и вложения.
            </div>
          )}
          {items.map((lecture) => (
            <div key={lecture.id} className="card flex flex-wrap items-start justify-between gap-2 p-4">
              <div>
                <div className="font-semibold">{lecture.title || "Без названия"}</div>
                <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                  <span className="rounded-full bg-[var(--primary-soft)] px-2 py-0.5 font-semibold text-[var(--primary)]">
                    {lecture.subject_slug || "без предмета"}
                  </span>
                  {lecture.topic && <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 font-semibold text-[var(--text)]">{lecture.topic}</span>}
                  <span className={"rounded-full px-2 py-0.5 font-semibold " + (lecture.status === "published" ? "bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]" : "bg-[var(--surface-muted)] text-[var(--muted)]")}>
                    {lecture.status === "published" ? "опубликовано" : lecture.status || "черновик"}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/lectures/${encodeURIComponent(String(lecture.id))}`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl border px-3 py-1.5 text-xs font-semibold"
                >
                  Как видит студент
                </Link>
                <button type="button" onClick={() => openEdit(lecture)} className="rounded-xl border px-3 py-1.5 text-xs font-semibold">
                  Редактор
                </button>
                <button
                  type="button"
                  disabled={busy === "report-" + lecture.id}
                  onClick={() => void report(lecture)}
                  className="rounded-xl border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                  title="Сообщить об ошибке в лекции"
                >
                  {busy === "report-" + lecture.id ? "Отправляем…" : "Пожаловаться"}
                </button>
                {lecture.status !== "published" && (
                  <button
                    type="button"
                    disabled={busy === "publish-" + lecture.id}
                    onClick={() => void publish(lecture)}
                    className="rounded-xl bg-[var(--status-ok-fg)] px-3 py-1.5 text-xs font-semibold text-[var(--status-solid-ink)] disabled:opacity-50"
                  >
                    Опубликовать
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy === "delete-" + lecture.id}
                  onClick={() => {
                    if (!window.confirm(`Удалить «${lecture.title || "без названия"}»? Действие необратимо.`)) return;
                    void remove(lecture);
                  }}
                  className="rounded-xl border border-[var(--status-critical-border)] px-3 py-1.5 text-xs font-semibold text-[var(--status-critical-fg)] disabled:opacity-50"
                >
                  {busy === "delete-" + lecture.id ? "Удаляем…" : "Удалить"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {(creating || editId != null) && (
        <div className="card space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              className="rounded-xl border p-2 text-sm"
              placeholder="Название занятия"
            />
            <SubjectSelect
              value={draft.subject_id}
              onChange={(next, option) => setDraft({ ...draft, subject_id: next, subject_slug: option?.slug || "" })}
              testId="my-lectures-subject"
            />
            <input
              value={draft.topic}
              onChange={(e) => setDraft({ ...draft, topic: e.target.value })}
              className="rounded-xl border p-2 text-sm"
              placeholder="Тема"
            />
          </div>
          <RichLectureEditor
            value={draft.body_md}
            onChange={(next) => setDraft((d) => ({ ...d, body_md: next.markdown, body_html: next.html }))}
            attachments={attachments}
            setAttachments={(value) => setAttachments(value as EditorAttachment[])}
            subject={draft.subject_slug ? { slug: draft.subject_slug, name: draft.subject_slug } : null}
            topic={draft.topic}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy === "save"} onClick={() => void save()} className="btn-primary inline-flex items-center gap-2">
              <Save className="h-4 w-4" /> {busy === "save" ? "Сохраняю…" : "Сохранить"}
            </button>
            <button type="button" onClick={close} className="rounded-xl border px-4 py-2.5 text-sm font-semibold">
              Закрыть
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
