"use client";

/**
 * Редактор мини-приложения: вид, название, блоки из реестра `blocks.ts` с
 * параметрами и предпросмотром схемы. Схема проверяется тем же валидатором,
 * что и на сервере, до отправки.
 */
import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import {
  APP_KINDS,
  BLOCK_SPECS,
  BLOCK_TYPES,
  SCHEMA_LIMITS,
  dataSourcesFor,
  validateAppDefinition,
  type AppKind,
  type BlockType,
  type DataSource,
} from "@/lib/apps/blocks";
import { createApp, updateApp, type AppBlock, type OsAppRow } from "@/lib/api/apps";
import { ENUM_LABELS, errorMessage, KIND_HINTS, KIND_LABELS, makeBlock, normalizeBlockForSave, PARAM_LABELS, parseList } from "./model";

type Props = {
  initial?: OsAppRow | null;
  onSaved: (app: OsAppRow) => void;
  onCancel: () => void;
};

export default function AppEditor({ initial, onSaved, onCancel }: Props) {
  const [kind, setKind] = useState<AppKind>(initial?.kind || "dashboard");
  const [title, setTitle] = useState(initial?.title || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [isPublic, setIsPublic] = useState(Boolean(initial?.is_public));
  const [blocks, setBlocks] = useState<AppBlock[]>(
    initial?.schema?.blocks?.length ? initial.schema.blocks.map((block) => ({ ...block, params: { ...(block.params || {}) } })) : [makeBlock("question_drill", 0)],
  );
  const [addType, setAddType] = useState<BlockType>("question_drill");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);

  function patchBlock(index: number, patch: Partial<AppBlock>) {
    setBlocks((prev) => prev.map((block, i) => (i === index ? { ...block, ...patch } : block)));
  }

  function patchParam(index: number, key: string, value: unknown) {
    setBlocks((prev) =>
      prev.map((block, i) => (i === index ? { ...block, params: { ...(block.params || {}), [key]: value } } : block)),
    );
  }

  function changeType(index: number, type: BlockType) {
    setBlocks((prev) => prev.map((block, i) => (i === index ? { ...makeBlock(type, i), id: block.id, title: block.title } : block)));
  }

  function move(index: number, delta: number) {
    setBlocks((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function addBlock() {
    setBlocks((prev) => [...prev, makeBlock(addType, prev.length)]);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setProblems([]);
    const draft = {
      kind,
      title: title.trim(),
      description: description.trim() || undefined,
      is_public: isPublic,
      schema: { blocks: blocks.map(normalizeBlockForSave) },
    };
    const validation = validateAppDefinition(draft);
    if (!validation.ok) {
      setProblems(validation.errors);
      return;
    }
    setBusy(true);
    const result = initial ? await updateApp(initial.id, draft) : await createApp(draft);
    setBusy(false);
    if (!result.ok) {
      setError(errorMessage(result, "Не удалось сохранить приложение"));
      const details = (result.error as { details?: { errors?: string[] } } | undefined)?.details;
      if (Array.isArray(details?.errors)) setProblems(details.errors);
      return;
    }
    onSaved(result.data.app);
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-[var(--text)]">{initial ? "Редактировать приложение" : "Новое приложение"}</h2>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onCancel} className="btn-secondary min-h-9 text-xs">Отмена</button>
          <button type="submit" disabled={busy} className="btn-primary inline-flex min-h-9 items-center gap-1.5 text-xs disabled:opacity-50">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} {initial ? "Сохранить изменения" : "Создать приложение"}
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-[var(--muted)]">
          Вид приложения
          <select value={kind} onChange={(event) => setKind(event.target.value as AppKind)} className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm font-normal text-[var(--text)]">
            {APP_KINDS.map((value) => (
              <option key={value} value={value}>{KIND_LABELS[value]}</option>
            ))}
          </select>
          <span className="mt-1 block text-[11px] font-normal text-[var(--muted)]">{KIND_HINTS[kind]}</span>
        </label>
        <label className="text-xs font-semibold text-[var(--muted)]">
          Название
          <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={SCHEMA_LIMITS.titleMax} required placeholder="Например, Пульт перед зачётом" className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm font-normal text-[var(--text)]" />
        </label>
        <label className="text-xs font-semibold text-[var(--muted)] sm:col-span-2">
          Описание
          <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={SCHEMA_LIMITS.descriptionMax} placeholder="Зачем это приложение и что в нём делать" className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm font-normal text-[var(--text)]" />
        </label>
      </div>

      <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
        <input type="checkbox" checked={isPublic} onChange={(event) => setIsPublic(event.target.checked)} />
        Показывать другим студентам (публичное приложение)
      </label>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text)]">Блоки ({blocks.length})</h3>
          <div className="flex items-center gap-1.5">
            <select value={addType} onChange={(event) => setAddType(event.target.value as BlockType)} className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--text)]">
              {BLOCK_TYPES.map((type) => (
                <option key={type} value={type}>{BLOCK_SPECS[type].title}</option>
              ))}
            </select>
            <button type="button" onClick={addBlock} className="btn-secondary inline-flex min-h-8 items-center gap-1 text-xs">
              <Plus className="h-3.5 w-3.5" /> Добавить блок
            </button>
          </div>
        </div>

        {blocks.map((block, index) => {
          const spec = BLOCK_SPECS[block.type];
          return (
            <div key={`${block.id || block.type}-${index}`} className="rounded-xl border border-[var(--border)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <select value={block.type} onChange={(event) => changeType(index, event.target.value as BlockType)} className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text)]">
                  {BLOCK_TYPES.map((type) => (
                    <option key={type} value={type}>{BLOCK_SPECS[type].title}</option>
                  ))}
                </select>
                <select
                  value={block.data_source}
                  onChange={(event) => patchBlock(index, { data_source: event.target.value as DataSource })}
                  className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--text)]"
                  aria-label="Источник данных"
                >
                  {dataSourcesFor(block.type).map((source) => (
                    <option key={source} value={source}>{source}</option>
                  ))}
                </select>
                <input
                  value={block.title || ""}
                  onChange={(event) => patchBlock(index, { title: event.target.value })}
                  maxLength={SCHEMA_LIMITS.blockTitleMax}
                  placeholder="Заголовок блока (необязательно)"
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--text)]"
                />
                <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Выше" className="rounded-xl border border-[var(--border)] p-1.5 disabled:opacity-40"><ArrowUp className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => move(index, 1)} disabled={index === blocks.length - 1} aria-label="Ниже" className="rounded-xl border border-[var(--border)] p-1.5 disabled:opacity-40"><ArrowDown className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => setBlocks((prev) => prev.filter((_, i) => i !== index))} aria-label="Удалить блок" className="rounded-xl border border-[var(--border)] p-1.5 text-[var(--status-critical-fg)]"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {Object.entries(spec.params).map(([key, param]) => {
                  const value = block.params?.[key];
                  const label = PARAM_LABELS[key] || key;
                  if (param.kind === "boolean") {
                    return (
                      <label key={key} className="inline-flex items-center gap-2 text-xs text-[var(--muted)]">
                        <input type="checkbox" checked={value === true} onChange={(event) => patchParam(index, key, event.target.checked)} /> {label}
                      </label>
                    );
                  }
                  if (param.kind === "enum") {
                    return (
                      <label key={key} className="text-xs text-[var(--muted)]">
                        {label}
                        <select value={String(value ?? param.values?.[0] ?? "")} onChange={(event) => patchParam(index, key, event.target.value)} className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--text)]">
                          {(param.values || []).map((option) => (
                            <option key={option} value={option}>{ENUM_LABELS[key]?.[option] || option}</option>
                          ))}
                        </select>
                      </label>
                    );
                  }
                  if (param.kind === "int") {
                    return (
                      <label key={key} className="text-xs text-[var(--muted)]">
                        {label}
                        <input type="number" min={param.min} max={param.max} value={value === undefined ? "" : Number(value)} onChange={(event) => patchParam(index, key, event.target.value === "" ? undefined : Number(event.target.value))} className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--text)]" />
                      </label>
                    );
                  }
                  if (param.kind === "string[]") {
                    return (
                      <label key={key} className="text-xs text-[var(--muted)] sm:col-span-2">
                        {label}
                        <input value={Array.isArray(value) ? value.join(", ") : ""} onChange={(event) => patchParam(index, key, parseList(event.target.value))} placeholder="через запятую" className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--text)]" />
                      </label>
                    );
                  }
                  return (
                    <label key={key} className="text-xs text-[var(--muted)]">
                      {label}
                      <input value={String(value ?? "")} maxLength={param.max} onChange={(event) => patchParam(index, key, event.target.value)} className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--text)]" />
                    </label>
                  );
                })}
                <label className="text-xs text-[var(--muted)] sm:col-span-2">
                  Заметка или инструкция к блоку
                  <textarea value={block.text || ""} onChange={(event) => patchBlock(index, { text: event.target.value })} rows={2} maxLength={SCHEMA_LIMITS.textMax} className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--text)]" />
                </label>
              </div>
            </div>
          );
        })}
      </div>

      {problems.length ? (
        <ul className="space-y-1 rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-3 py-2 text-xs text-[var(--status-critical-fg)]">
          {problems.map((problem, index) => <li key={index}>{problem}</li>)}
        </ul>
      ) : null}
      {error ? <p className="text-sm text-[var(--status-critical-fg)]">{error}</p> : null}
    </form>
  );
}
