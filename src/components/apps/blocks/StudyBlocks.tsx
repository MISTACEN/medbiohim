"use client";

/**
 * Блоки-помощники мини-приложений: конспект-план с отметками, виджет
 * прогресса, хаб ресурсов и ИИ-ассистент по источнику. Все данные — реальные
 * (лекции, справочник, пространства, mastery), прогресс — в `os_app_runs`.
 */
import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Loader2, Send } from "lucide-react";
import { aiChat } from "@/lib/features-api";
import {
  loadLectureItems,
  loadMastery,
  loadRefPairs,
  loadStreakCurrent,
  loadWorkspaceResources,
  type LectureItem,
  type MasteryPayload,
  type RefPair,
  type WorkspaceResource,
} from "../data";
import { intParam, listParam, type BlockProps } from "../types";

function EmptyNote({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-[var(--muted)]">{children}</p>;
}

function includesTopic(text: string, topics: string[]): boolean {
  if (!topics.length) return true;
  const haystack = text.toLowerCase();
  return topics.some((topic) => haystack.includes(topic.toLowerCase()));
}

/* --------------------------------- syllabus -------------------------------- */

export function SyllabusBlock({ block, state, update }: BlockProps) {
  const [lectures, setLectures] = useState<LectureItem[] | null>(null);
  const [refs, setRefs] = useState<RefPair[] | null>(null);
  const [resources, setResources] = useState<WorkspaceResource[] | null>(null);
  const topics = listParam(block.params?.topics);
  const source = block.data_source;

  useEffect(() => {
    if (source === "lectures") void loadLectureItems().then(setLectures);
    else if (source === "content_links") void loadRefPairs().then(setRefs);
    else if (source === "workspace_items") void loadWorkspaceResources().then(setResources);
  }, [source]);

  const items = useMemo(() => {
    const out: Array<{ key: string; label: string; hint?: string }> = [];
    const seen = new Set<string>();
    const push = (key: string, label: string, hint?: string) => {
      const trimmed = label.trim();
      if (!trimmed || seen.has(trimmed)) return;
      seen.add(trimmed);
      out.push({ key, label: trimmed, hint });
    };
    for (const topic of topics) push(`topic:${topic}`, topic);
    if (source === "lectures" && lectures) {
      for (const lecture of lectures) if (includesTopic(lecture.title, topics)) push(`lecture:${lecture.id}`, lecture.title);
    } else if (source === "content_links" && refs) {
      for (const pair of refs) if (includesTopic(`${pair.term} ${pair.definition}`, topics)) push(`term:${pair.term}`, pair.term, pair.definition.slice(0, 90));
    } else if (source === "workspace_items" && resources) {
      for (const item of resources) if (includesTopic(item.title, topics)) push(`ws:${item.id}`, item.title, item.workspace);
    }
    return out.slice(0, 30);
  }, [topics.join(","), source, lectures, refs, resources]);

  const checked: Record<string, boolean> = state.checked && typeof state.checked === "object" ? state.checked : {};
  const doneCount = items.filter((item) => checked[item.key]).length;

  if ((source === "lectures" && lectures === null) || (source === "content_links" && refs === null) || (source === "workspace_items" && resources === null)) {
    return <p className="inline-flex items-center gap-2 text-sm text-[var(--muted)]"><Loader2 className="h-4 w-4 animate-spin" /> Загружаем план…</p>;
  }
  if (!items.length) return <EmptyNote>Пока нечего разбирать: укажите темы в настройках блока или добавьте лекции и материалы.</EmptyNote>;

  return (
    <div className="space-y-3">
      {block.text ? <p className="text-sm leading-6 text-[var(--muted)]">{block.text}</p> : null}
      <div>
        <div className="flex items-center justify-between text-xs text-[var(--muted)]">
          <span>Отмечено</span>
          <span className="font-semibold">{doneCount} из {items.length} · {Math.round((doneCount / items.length) * 100)}%</span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
          <div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{ width: `${Math.round((doneCount / items.length) * 100)}%` }} />
        </div>
      </div>
      <ul className="space-y-1.5">
        {items.map((item) => {
          const active = Boolean(checked[item.key]);
          return (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => update({ checked: { ...checked, [item.key]: !active } })}
                aria-pressed={active}
                className={
                  "flex w-full items-start gap-2 rounded-xl border px-3 py-2 text-left text-sm transition " +
                  (active ? "border-transparent bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]" : "border-[var(--border)] hover:border-[var(--primary)]/50")
                }
              >
                <span className={"mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] " + (active ? "border-transparent bg-[var(--status-ok-fg)] text-[var(--status-solid-ink)]" : "border-[var(--border)]")}>
                  {active ? "✓" : ""}
                </span>
                <span className="min-w-0">
                  <span className={"block " + (active ? "line-through" : "")}>{item.label}</span>
                  {item.hint ? <span className="mt-0.5 block text-[11px] text-[var(--muted)]">{item.hint}</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ----------------------------- progress_widget ----------------------------- */

export function ProgressWidgetBlock({ block, state }: BlockProps) {
  const [mastery, setMastery] = useState<MasteryPayload | null | undefined>(undefined);
  const [streak, setStreak] = useState<number | null | undefined>(undefined);
  const metric = String(block.params?.metric || "mastery");

  useEffect(() => {
    void loadMastery().then(setMastery);
    if (metric === "streak") void loadStreakCurrent().then(setStreak);
  }, [metric]);

  if (mastery === undefined) return <p className="inline-flex items-center gap-2 text-sm text-[var(--muted)]"><Loader2 className="h-4 w-4 animate-spin" /> Считаем прогресс…</p>;
  if (!mastery) return <EmptyNote>Прогресс пока не измерен — пройдите полный тест, и метрика появится.</EmptyNote>;

  const summary = mastery.summary || {};
  const topics = Array.isArray(mastery.topics) ? mastery.topics : [];
  const weak = topics.filter((topic) => Number(topic.percent ?? 0) < 70).slice(0, 6);
  const values: Record<string, { value: string; label: string }> = {
    mastery: { value: `${Number(summary.mastery_percent ?? 0)}%`, label: "освоенность по последнему полному тесту" },
    errors: { value: String(Number(summary.remaining ?? 0)), label: "вопросов осталось закрыть" },
    coverage: { value: String(topics.length), label: "тем в работе" },
    streak: { value: streak == null ? "—" : String(streak), label: "дней подряд с активностью" },
  };
  const shown = values[metric] || values.mastery;

  return (
    <div className="space-y-3">
      <div>
        <p className="text-3xl font-extrabold tracking-tight text-[var(--text)]">{shown.value}</p>
        <p className="mt-0.5 text-xs text-[var(--muted)]">{shown.label}{mastery.subject?.name ? ` · ${mastery.subject.name}` : ""}</p>
      </div>
      {weak.length ? (
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Слабые темы</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {weak.map((topic, index) => (
              <li key={topic.topic_id || `${topic.title}-${index}`} className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--muted)]">
                {topic.title || "Тема"} · {Number(topic.percent ?? 0)}%
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-xs text-[var(--muted)]">Тем ниже 70% в последнем срезе нет.</p>
      )}
    </div>
  );
}

/* ------------------------------ resource_list ------------------------------ */

type ResourceRow = { id: string; title: string; hint: string; href: string };

export function ResourceListBlock({ block }: BlockProps) {
  const [lectures, setLectures] = useState<LectureItem[] | null>(null);
  const [refs, setRefs] = useState<RefPair[] | null>(null);
  const [resources, setResources] = useState<WorkspaceResource[] | null>(null);
  const topics = listParam(block.params?.topics);
  const kinds = listParam(block.params?.kinds);
  const maxItems = intParam(block.params?.max_items, 20);
  const source = block.data_source;

  useEffect(() => {
    if (source === "lectures") void loadLectureItems().then(setLectures);
    else if (source === "content_links") void loadRefPairs().then(setRefs);
    else if (source === "workspace_items") void loadWorkspaceResources().then(setResources);
  }, [source]);

  const rows = useMemo<ResourceRow[]>(() => {
    let list: ResourceRow[] = [];
    if (source === "lectures" && lectures) {
      list = lectures.map((lecture) => ({ id: lecture.id, title: lecture.title, hint: lecture.subject, href: `/lectures/${lecture.id}` }));
    } else if (source === "content_links" && refs) {
      list = refs.map((pair) => ({ id: pair.term, title: pair.term, hint: pair.definition.slice(0, 120), href: "" }));
    } else if (source === "workspace_items" && resources) {
      list = resources
        .filter((item) => !kinds.length || kinds.includes(item.kind))
        .map((item) => ({ id: item.id, title: item.title, hint: `${item.workspace} · ${item.kind}`, href: item.href }));
    }
    return list.filter((row) => includesTopic(`${row.title} ${row.hint}`, topics)).slice(0, maxItems);
  }, [source, lectures, refs, resources, topics.join(","), kinds.join(","), maxItems]);

  if ((source === "lectures" && lectures === null) || (source === "content_links" && refs === null) || (source === "workspace_items" && resources === null)) {
    return <p className="inline-flex items-center gap-2 text-sm text-[var(--muted)]"><Loader2 className="h-4 w-4 animate-spin" /> Загружаем ресурсы…</p>;
  }
  if (!rows.length) return <EmptyNote>Ресурсов по выбранным темам пока нет — добавьте лекции или элементы пространств.</EmptyNote>;

  return (
    <ul className="space-y-1.5">
      {rows.map((row) => (
        <li key={row.id} className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border)] px-3 py-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--text)]">{row.title}</p>
            {row.hint ? <p className="mt-0.5 text-[11px] leading-4 text-[var(--muted)]">{row.hint}</p> : null}
          </div>
          {row.href ? (
            <a href={row.href} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--primary)]">
              Открыть <ExternalLink className="h-3 w-3" />
            </a>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------- ai_assistant ------------------------------ */

const PRESET_PROMPTS: Record<string, string> = {
  explain: "Объясни простыми словами",
  quiz: "Составь 5 вопросов для проверки понимания",
  summary: "Сделай краткий конспект",
  questions: "Составь вопросы для самопроверки с ответами",
  case: "Придумай учебный кейс и разбери его",
};

type AssistantTurn = { q: string; a: string };

export function AiAssistantBlock({ block, state, update }: BlockProps) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const history: AssistantTurn[] = Array.isArray(state.history) ? state.history.slice(-6) : [];
  const topics = listParam(block.params?.topics);
  const preset = PRESET_PROMPTS[String(block.params?.preset || "explain")] || PRESET_PROMPTS.explain;

  async function ask() {
    const question = input.trim();
    if (!question || busy) return;
    setBusy(true);
    setError(null);
    try {
      const scope = topics.length ? `Темы: ${topics.join(", ")}.` : block.text ? block.text : "";
      const res = await aiChat(
        [{ role: "user", content: `${preset}. ${scope}\n\nЗапрос: ${question}` }],
        "auto",
        { contextScope: "study" },
      );
      if (!res.ok) {
        setError(res.error?.message || "ИИ-ассистент не ответил");
        return;
      }
      const answer = String(res.data?.message?.content || "").slice(0, 1500);
      update({ history: [...history, { q: question, a: answer }].slice(-6) });
      setInput("");
    } catch {
      setError("ИИ-ассистент не ответил");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {block.text ? <p className="text-xs leading-5 text-[var(--muted)]">{block.text}</p> : null}
      {history.length ? (
        <ul className="space-y-2">
          {history.map((turn, index) => (
            <li key={index} className="rounded-xl border border-[var(--border)] px-3 py-2">
              <p className="text-xs font-semibold text-[var(--primary)]">Вы: {turn.q}</p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[var(--text)]">{turn.a}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="text-xs text-[var(--status-critical-fg)]">{error}</p> : null}
      <div className="flex gap-2">
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") void ask(); }}
          placeholder={`${preset}…`}
          className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
        />
        <button type="button" onClick={() => void ask()} disabled={busy || !input.trim()} className="btn-primary inline-flex min-h-9 items-center gap-1.5 text-xs disabled:opacity-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Спросить
        </button>
      </div>
    </div>
  );
}
