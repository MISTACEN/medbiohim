"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpen, ChevronDown, ClipboardList, FlaskConical, Loader2, PencilRuler, Search } from "lucide-react";
import { ChemRichText } from "@/modules/subjects/submodules/chem-text";
import {
  loadHobaExtra,
  loadHobaPractical,
  loadHobaTasks,
  loadHobaTheory,
  type PortalHobaExtra,
  type PortalHobaPractical,
  type PortalHobaTasks,
  type PortalHobaTheory,
} from "@/lib/portalContent";

type Mode = "theory" | "practical" | "tasks" | "extra";

const MODES: { id: Mode; label: string; Icon: typeof BookOpen }[] = [
  { id: "theory", label: "Теория", Icon: BookOpen },
  { id: "practical", label: "Практика", Icon: FlaskConical },
  { id: "tasks", label: "Задачи", Icon: PencilRuler },
  { id: "extra", label: "Оценка", Icon: ClipboardList },
];

function useReveal() {
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const toggle = (id: number) =>
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const reset = () => setRevealed(new Set());
  return { revealed, toggle, reset };
}

export default function HobaPortal() {
  const [theory, setTheory] = useState<PortalHobaTheory | null>(null);
  const [practical, setPractical] = useState<PortalHobaPractical | null>(null);
  const [tasks, setTasks] = useState<PortalHobaTasks | null>(null);
  const [extra, setExtra] = useState<PortalHobaExtra | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("theory");
  const [module, setModule] = useState<number | null>(null);
  const [topic, setTopic] = useState<string>("");
  const [query, setQuery] = useState("");
  const reveal = useReveal();

  useEffect(() => {
    let alive = true;
    Promise.all([
      loadHobaTheory(),
      loadHobaPractical().catch(() => null),
      loadHobaTasks().catch(() => null),
      loadHobaExtra().catch(() => null),
    ])
      .then(([t, p, k, e]) => {
        if (!alive) return;
        setTheory(t);
        setPractical(p);
        setTasks(k);
        setExtra(e);
      })
      .catch((e) => alive && setError(String(e?.message || e)));
    return () => {
      alive = false;
    };
  }, []);

  const activeItems = useMemo(() => {
    if (mode === "theory") return theory?.items ?? [];
    if (mode === "practical") return practical?.items ?? [];
    if (mode === "extra") return [];
    return tasks?.items ?? [];
  }, [mode, theory, practical, tasks]);

  const modules = useMemo(() => {
    const ids = [...new Set(activeItems.map((x: any) => Number(x.module)).filter(Boolean))].sort((a, b) => a - b);
    return ids;
  }, [activeItems]);

  const topics = useMemo(() => {
    const list = activeItems
      .filter((x: any) => module == null || Number(x.module) === module)
      .map((x: any) => String(x.topic || ""));
    return [...new Set(list)];
  }, [activeItems, module]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeItems
      .filter((x: any) => (module == null || Number(x.module) === module) && (!topic || x.topic === topic))
      .filter((x: any) => {
        if (!q) return true;
        return (
          String(x.question || x.problem || "").toLowerCase().includes(q) ||
          String(x.answer || x.solution || "").toLowerCase().includes(q)
        );
      });
  }, [activeItems, module, topic, query]);

  useEffect(() => {
    reveal.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, module, topic, query]);

  if (error) return <div className="card p-5 text-sm text-[var(--status-critical-fg)]">{error}</div>;
  if (!theory) {
    return (
      <div className="card flex items-center gap-2 p-5 text-sm text-[var(--muted)]">
        <Loader2 className="size-4 animate-spin" /> Загружаем материалы неорганической химии…
      </div>
    );
  }

  // «ХОБА» — историческое имя папки-источника, на сайте не показываем
  const subject = theory.subject.replace(/\s*\(ХОБА\)\s*/g, "");

  return (
    <div className="space-y-4">
      <section className="card p-5">
        <h2 className="text-lg font-bold">{subject}</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Коллоквиум: {theory.items.length} теоретических вопросов
          {practical ? `, ${practical.items.length} практических` : ""}
          {tasks ? `, ${tasks.items.length} задач с решениями` : ""}. Курс {theory.course}, семестр {theory.semester}.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {MODES.map(({ id, label, Icon }) => {
            const available =
              id === "theory" ||
              (id === "practical" && practical) ||
              (id === "tasks" && tasks) ||
              (id === "extra" && extra);
            if (!available) return null;
            const IconC = Icon;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMode(id);
                  setModule(null);
                  setTopic("");
                }}
                className={
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition " +
                  (mode === id ? "bg-[var(--primary-soft)] text-[var(--primary)]" : "bg-[var(--surface-muted)] text-[var(--muted)] hover:bg-[var(--surface-muted)]")
                }
              >
                <IconC className="size-3.5" /> {label}
              </button>
            );
          })}
        </div>
      </section>

      {mode !== "extra" && (
      <section className="card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-56">
            <Search className="absolute left-2.5 top-2.5 size-4 text-[var(--muted)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по вопросам и ответам…"
              className="w-full rounded-xl border bg-white py-2 pl-8 pr-3 text-sm outline-none focus:border-[var(--primary)]"
            />
          </div>
          {modules.length > 0 && (
            <select
              value={module ?? ""}
              onChange={(e) => {
                setModule(e.target.value ? Number(e.target.value) : null);
                setTopic("");
              }}
              className="rounded-xl border bg-white px-3 py-2 text-sm"
            >
              <option value="">Все модули</option>
              {modules.map((m) => (
                <option key={m} value={m}>Модуль {m}</option>
              ))}
            </select>
          )}
        </div>
        {topics.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setTopic("")}
              className={"rounded-full px-2.5 py-1 text-xs font-semibold " + (!topic ? "bg-[var(--primary-soft)] text-[var(--primary)]" : "text-[var(--muted)] hover:bg-[var(--surface-muted)]")}
            >
              Все темы
            </button>
            {topics.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTopic(t === topic ? "" : t)}
                className={
                  "rounded-full px-2.5 py-1 text-xs font-semibold " +
                  (topic === t ? "bg-[var(--primary-soft)] text-[var(--primary)]" : "text-[var(--muted)] hover:bg-[var(--surface-muted)]")
                }
              >
                {t}
              </button>
            ))}
          </div>
        )}
      </section>
      )}

      {mode === "extra" && (
        <div className="grid gap-3">
          {!extra && <div className="card p-5 text-sm text-[var(--muted)]">Загружаем оценочные материалы…</div>}
          {extra && (
            <>
              <ExtraCard
                title={extra.criteria.title}
                subtitle="Структура билета и требования к ответу"
                html={extra.criteria.html}
                open={reveal.revealed.has(CRITERIA_ID)}
                onToggle={() => reveal.toggle(CRITERIA_ID)}
              />
              {extra.modules.map((m) => (
                <ExtraCard
                  key={m.module}
                  title={m.title}
                  subtitle="Темы, цели изучения и лабораторные работы"
                  html={m.html}
                  open={reveal.revealed.has(CRITERIA_ID + m.module)}
                  onToggle={() => reveal.toggle(CRITERIA_ID + m.module)}
                />
              ))}
            </>
          )}
        </div>
      )}

      {mode !== "extra" && (
      <div className="grid gap-3">
        {filtered.length === 0 && <div className="card p-5 text-sm text-[var(--muted)]">Ничего не найдено.</div>}
        {filtered.map((item: any) => {
          const open = reveal.revealed.has(item.id);
          const isTask = mode === "tasks";
          return (
            <article key={item.id} className="card p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-[var(--muted)]">
                    {[item.number ? `№ ${item.number}` : "", item.topic, isTask && item.type ? item.type : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  <h3 className="mt-0.5 font-semibold text-[var(--text)]">
                    {isTask ? item.title || "Задача" : item.question}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => reveal.toggle(item.id)}
                  className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-bold text-[var(--muted)] hover:bg-[var(--surface-muted)]"
                >
                  <ChevronDown className={"size-3.5 transition " + (open ? "rotate-180" : "")} />
                  {open ? "Скрыть" : "Ответ"}
                </button>
              </div>
              {isTask && item.problem && (
                <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--muted)]">{item.problem}</p>
              )}
              {open && (
                <div className="mt-3 space-y-2 rounded-xl bg-[var(--surface-muted)] p-3">
                  {isTask && item.formulas?.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {item.formulas.map((f: string, i: number) => (
                        <code key={i} className="rounded bg-white px-2 py-0.5 text-xs text-[var(--primary)] border">{f}</code>
                      ))}
                    </div>
                  ) : null}
                  <ChemRichText text={isTask ? item.solution || "" : item.answer} asHtml />
                  {(isTask ? item.explanation : item.explanation) ? (
                    <p className="border-t pt-2 text-xs text-[var(--muted)]">{item.explanation}</p>
                  ) : null}
                </div>
              )}
            </article>
          );
        })}
      </div>
      )}
    </div>
  );
}

const CRITERIA_ID = 1000;

function ExtraCard({
  title,
  subtitle,
  html,
  open,
  onToggle,
}: {
  title: string;
  subtitle: string;
  html: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <article className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-[var(--text)]">{title}</h3>
          <p className="mt-0.5 text-xs text-[var(--muted)]">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-bold text-[var(--muted)] hover:bg-[var(--surface-muted)]"
        >
          <ChevronDown className={"size-3.5 transition " + (open ? "rotate-180" : "")} />
          {open ? "Скрыть" : "Открыть"}
        </button>
      </div>
      {open && (
        <div className="mt-3 rounded-xl bg-[var(--surface-muted)] p-3">
          <ChemRichText text={html} asHtml />
        </div>
      )}
    </article>
  );
}
