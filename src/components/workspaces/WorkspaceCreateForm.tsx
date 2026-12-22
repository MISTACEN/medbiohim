"use client";

/**
 * OS-PERSONAL-SPACE (pack-276): форма создания пространства.
 *
 * Вынесена из `WorkspacesDashboard`: своё состояние черновика и ленивые
 * справочники предметов/групп. О созданном пространстве сообщает наверх через
 * `onCreated`, чтобы список обновился без перезагрузки.
 */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { FolderOpen } from "lucide-react";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/endpoints";
import { createWorkspace, type WorkspaceKind, type WorkspaceRow } from "@/lib/api/workspaces";
import { buildWorkspacePayload, validateWorkspaceDraft, WORKSPACE_KINDS } from "./model";
import { errorMessage } from "./ui";

const EMPTY_DRAFT = { kind: "personal" as WorkspaceKind, title: "", subjectId: "", groupId: "" };

type SubjectOption = { id: string; name: string };
type GroupOption = { id: string; name: string };

export default function WorkspaceCreateForm({ onCreated }: { onCreated: (workspace: WorkspaceRow) => void }) {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createNotice, setCreateNotice] = useState<string | null>(null);

  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [referenceError, setReferenceError] = useState<string | null>(null);

  // Ленивые справочники для формы создания.
  useEffect(() => {
    if (draft.kind !== "subject" || subjects.length > 0) return;
    let alive = true;
    setReferenceError(null);
    api<{ items?: Array<Record<string, unknown>> }>(endpoints.subjects.list())
      .then((result) => {
        if (!alive) return;
        if (!result.ok) {
          setReferenceError(errorMessage(result, "Не удалось загрузить список предметов"));
          return;
        }
        setSubjects(
          (result.data?.items ?? [])
            .map((row) => ({ id: String(row?.id ?? ""), name: String(row?.name ?? row?.slug ?? "") }))
            .filter((row) => Boolean(row.id)),
        );
      })
      .catch(() => alive && setReferenceError("Не удалось загрузить список предметов"));
    return () => {
      alive = false;
    };
  }, [draft.kind, subjects.length]);

  useEffect(() => {
    if (draft.kind !== "group" || groups.length > 0) return;
    let alive = true;
    setReferenceError(null);
    api<{ items?: Array<Record<string, unknown>> }>(endpoints.subjects.groups("mine=1"))
      .then((result) => {
        if (!alive) return;
        if (!result.ok) {
          setReferenceError(errorMessage(result, "Не удалось загрузить список групп"));
          return;
        }
        setGroups(
          (result.data?.items ?? [])
            .map((row) => ({
              id: String(row?.id ?? ""),
              name: String(row?.display_name ?? row?.name ?? row?.id ?? ""),
            }))
            .filter((row) => Boolean(row.id)),
        );
      })
      .catch(() => alive && setReferenceError("Не удалось загрузить список групп"));
    return () => {
      alive = false;
    };
  }, [draft.kind, groups.length]);

  const handleCreate = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      setCreateError(null);
      setCreateNotice(null);
      const validationError = validateWorkspaceDraft(draft);
      if (validationError) {
        setCreateError(validationError);
        return;
      }
      setCreateBusy(true);
      try {
        const result = await createWorkspace(buildWorkspacePayload(draft));
        if (result.ok && result.data?.workspace) {
          const created = result.data.workspace;
          onCreated(created);
          setDraft(EMPTY_DRAFT);
          setCreateNotice("Пространство создано");
        } else {
          setCreateError(errorMessage(result, "Не удалось создать пространство"));
        }
      } catch {
        setCreateError("Не удалось создать пространство");
      } finally {
        setCreateBusy(false);
      }
    },
    [draft, onCreated],
  );

  return (
    <section className="card" aria-labelledby="workspaces-create-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="workspaces-create-title" className="text-base font-bold text-[var(--text)]">
          Новое пространство
        </h2>
        <span className="text-xs text-[var(--muted)]">Личное — только вы · Учебное — по предмету · Групповое — для группы</span>
      </div>
      <form onSubmit={handleCreate} noValidate className="mt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Тип пространства">
          {WORKSPACE_KINDS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={draft.kind === option.value}
              onClick={() => setDraft((prev) => ({ ...prev, kind: option.value }))}
              className={[
                "rounded-full px-4 py-1.5 text-xs font-semibold transition",
                draft.kind === option.value ? "bg-[var(--primary)] text-[var(--on-primary)]" : "border border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:border-[var(--primary)]",
              ].join(" ")}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="text-xs leading-5 text-[var(--muted)]">{WORKSPACE_KINDS.find((option) => option.value === draft.kind)?.hint}</p>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
            Название
            <input
              type="text"
              value={draft.title}
              onChange={(event) => setDraft((prev) => ({ ...prev, title: event.target.value }))}
              placeholder="Например: Психология — конспект"
              maxLength={120}
              aria-label="Название пространства"
              className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm normal-case tracking-normal text-[var(--text)] outline-none focus:border-[var(--primary)]"
            />
          </label>

          {draft.kind === "subject" ? (
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Предмет
              <select
                value={draft.subjectId}
                onChange={(event) => setDraft((prev) => ({ ...prev, subjectId: event.target.value }))}
                aria-label="Предмет пространства"
                className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm normal-case tracking-normal text-[var(--text)] outline-none focus:border-[var(--primary)]"
              >
                <option value="">Выберите предмет…</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </select>
            </label>
          ) : draft.kind === "group" ? (
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Группа
              <select
                value={draft.groupId}
                onChange={(event) => setDraft((prev) => ({ ...prev, groupId: event.target.value }))}
                aria-label="Группа пространства"
                className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm normal-case tracking-normal text-[var(--text)] outline-none focus:border-[var(--primary)]"
              >
                <option value="">Выберите группу…</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="flex items-end text-xs leading-5 text-[var(--muted)]">
              Личное пространство — без привязок, видно только вам.
            </div>
          )}
        </div>

        {referenceError ? <p className="text-xs text-[var(--status-critical-fg)]" role="alert">{referenceError}</p> : null}
        {createError ? <p className="text-xs text-[var(--status-critical-fg)]" role="alert">{createError}</p> : null}
        {createNotice ? <p className="text-xs text-[var(--status-ok-fg)]">{createNotice}</p> : null}

        <button type="submit" className="btn-primary inline-flex items-center gap-2" disabled={createBusy}>
          <FolderOpen className="h-4 w-4" aria-hidden="true" />
          {createBusy ? "Создание…" : "Создать пространство"}
        </button>
      </form>
    </section>
  );
}
