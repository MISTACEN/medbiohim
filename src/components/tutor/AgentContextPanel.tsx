"use client";

/**
 * «Что видит ИИ» — раскрывающаяся панель в тьюторе (OS-AI-ORCHESTRATION, инкремент 1).
 *
 * Показывает только источники контекста, которые уже есть в состоянии тьютора:
 * тему и предмет беседы, фрагменты последнего поиска (заголовок + короткий
 * отрывок), число сообщений истории и паспорт агента. Системный промпт,
 * служебные инструкции и полные тексты фрагментов сюда не выводятся.
 *
 * Инкремент 2: у каждого фрагмента и у всего блока «Материалы сайта» есть
 * переключатель «Не отправлять» — исключённое не уходит в модель (см.
 * `filterSiteMaterials` в knowledge.ts). Запросов к серверу панель не делает.
 */
import { useEffect, useRef, useState } from "react";
import { BookOpen, Bot, ChevronDown, ChevronUp, Eye, MessageSquare, ShieldCheck } from "lucide-react";

import { useSiteFocus } from "@/components/site-focus";
import { resolveSubject, sectionFromLocation } from "./knowledge";
import type { TutorChatView } from "./useTutorChat";

/** Подписи ролей паспорта — те же слова, что в settings/AgentsCard. */
const ROLE_LABEL: Record<string, string> = {
  mentor: "Наставник",
  methodist: "Методист",
  importer: "Импортёр",
  verifier: "Проверяющий",
};

type AgentPassportView = {
  id: string;
  name: string;
  role?: string;
  is_active?: boolean;
};

type AgentsState = "idle" | "loading" | "ready" | "error";

/** Русское склонение слова «сообщение» для счётчика истории. */
export function messagesWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "сообщение";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "сообщения";
  return "сообщений";
}

export function AgentContextPanel({ chat }: { chat: TutorChatView }) {
  const focus = useSiteFocus();
  const [open, setOpen] = useState(false);
  const [agents, setAgents] = useState<AgentPassportView[]>([]);
  const [agentsState, setAgentsState] = useState<AgentsState>("idle");
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Паспорт нужен только когда панель раскрыли: не грузим лишнее при входе в чат
  // и не ломаем тьютор, если /agents недоступен. Переход idle → loading не должен
  // отменять сам запрос (поэтому здесь нет cleanup на смену agentsState).
  useEffect(() => {
    if (!open || agentsState !== "idle") return;
    setAgentsState("loading");
    void import("@/lib/api/agents")
      .then((mod) => mod.listAgents())
      .then((list) => {
        if (!mounted.current) return;
        setAgents(
          Array.isArray(list)
            ? list.map((agent) => ({
                id: String(agent.id),
                name: String(agent.name || "Агент"),
                role: agent.role,
                is_active: agent.is_active,
              }))
            : [],
        );
        setAgentsState("ready");
      })
      .catch(() => {
        if (!mounted.current) return;
        setAgents([]);
        setAgentsState("error");
      });
  }, [open, agentsState]);

  const resolvedSubject = resolveSubject(chat.subjectSlug);
  const subjectName = chat.subjects.find((subject) => subject.slug === resolvedSubject)?.name
    || resolvedSubject
    || "не выбран";
  const section = focus?.sectionId || sectionFromLocation() || "";
  const title = (chat.conversation?.title || "").trim() || "Новый чат";
  const historyCount = chat.messages.filter((message) => message.role === "user" || message.role === "assistant").length;
  const fragments = chat.contextFragments;
  const activeAgents = agents.filter((agent) => agent.is_active !== false);
  // Исключения из контекста (OS-AI-ORCHESTRATION, инкремент 2): их ведёт
  // useTutorChat, панель только показывает состояние и переключает его.
  const excludedIds = chat.excludedFragmentIds || [];
  const excludeAll = Boolean(chat.excludeAllSources);
  const isExcluded = (id: string) => excludeAll || excludedIds.includes(id);
  const excludedCount = fragments
    ? (excludeAll ? fragments.length : fragments.filter((fragment) => excludedIds.includes(fragment.id)).length)
    : 0;

  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="tutor-agent-context-panel"
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--muted)] transition hover:border-[var(--primary)]/60 hover:text-[var(--primary)]"
      >
        <Eye className="h-3.5 w-3.5" aria-hidden />
        Что видит ИИ
        {fragments !== null && fragments.length > 0 && (
          <span className="rounded-full bg-[var(--primary-soft)] px-1.5 text-[10px] text-[var(--primary)]">
            {fragments.length}
          </span>
        )}
        {open ? <ChevronUp className="h-3.5 w-3.5" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden />}
      </button>

      {open && (
        <section
          id="tutor-agent-context-panel"
          aria-label="Что видит ИИ"
          className="mt-1.5 max-h-[45vh] space-y-2 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs"
        >
          <div>
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
              <Bot className="h-3 w-3" aria-hidden /> Тема
            </p>
            <p className="mt-1 font-semibold text-[var(--text)]">{title}</p>
            <p className="text-[var(--muted)]">
              Предмет: {subjectName}
              {section ? ` · раздел: ${section}` : ""}
              {` · режим: ${chat.mode === "precise" ? "Точный" : "Быстрый"}`}
            </p>
          </div>

          <div>
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
              <BookOpen className="h-3 w-3" aria-hidden /> Найденные фрагменты
              {fragments !== null && fragments.length > 0 && (
                <span className="ml-auto inline-flex items-center gap-1 normal-case tracking-normal">
                  <span className="rounded-full bg-[var(--primary-soft)] px-1.5 text-[10px] text-[var(--primary)]">
                    уйдёт в модель: {fragments.length - excludedCount} из {fragments.length}
                  </span>
                  {excludedCount > 0 && (
                    <span className="rounded-full bg-[var(--status-warn-bg)] px-1.5 text-[10px] text-[var(--status-warn-fg)]">
                      исключено {excludedCount}
                    </span>
                  )}
                </span>
              )}
            </p>
            {fragments === null ? (
              <p className="mt-1 text-[var(--muted)]">Появятся после вопроса: поиск идёт по последнему сообщению.</p>
            ) : fragments.length === 0 ? (
              <p className="mt-1 text-[var(--muted)]">По последнему вопросу материалов сайта не найдено.</p>
            ) : (
              <ul className="mt-1 space-y-1.5">
                {fragments.map((fragment) => {
                  const excluded = isExcluded(fragment.id);
                  return (
                    <li
                      key={fragment.id}
                      data-excluded={excluded ? "true" : undefined}
                      className="flex items-start justify-between gap-2"
                    >
                      <div className={excluded ? "line-through opacity-60" : undefined}>
                        <p className="font-semibold text-[var(--text)]">{fragment.title}</p>
                        <p className="text-[var(--muted)]">{fragment.excerpt}</p>
                      </div>
                      <button
                        type="button"
                        aria-pressed={excluded}
                        aria-label={`Не отправлять: ${fragment.title}`}
                        title={excluded ? "Вернуть фрагмент в контекст" : "Не отправлять этот фрагмент модели"}
                        onClick={() => chat.toggleFragment(fragment.id)}
                        className="shrink-0 rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)] transition hover:border-[var(--primary)]/60 hover:text-[var(--primary)]"
                      >
                        {excluded ? "Вернуть" : "Не отправлять"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {/* Общий запрет: весь блок «Материалы сайта» не уходит в модель. */}
            <button
              type="button"
              aria-pressed={excludeAll}
              aria-label="Не отправлять материалы сайта"
              onClick={() => (excludeAll ? chat.includeAll() : chat.excludeAll())}
              className="mt-1.5 rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)] transition hover:border-[var(--primary)]/60 hover:text-[var(--primary)]"
            >
              {excludeAll ? "Материалы сайта не отправляются" : "Не отправлять материалы сайта"}
            </button>
          </div>

          <div>
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
              <MessageSquare className="h-3 w-3" aria-hidden /> История диалога
            </p>
            <p className="mt-1 text-[var(--muted)]">
              {historyCount} {messagesWord(historyCount)} в переписке
            </p>
          </div>

          <div>
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
              <ShieldCheck className="h-3 w-3" aria-hidden /> Паспорт агента
            </p>
            {agentsState === "idle" || agentsState === "loading" ? (
              <p className="mt-1 text-[var(--muted)]">Загружаю…</p>
            ) : agentsState === "error" ? (
              <p className="mt-1 text-[var(--muted)]">Не удалось загрузить паспорт — чат работает как раньше.</p>
            ) : activeAgents.length === 0 ? (
              <p className="mt-1 text-[var(--muted)]">
                {agents.length ? "Все паспорта выключены." : "Паспорт не подключён."}
              </p>
            ) : (
              <ul className="mt-1 space-y-1">
                {activeAgents.map((agent) => (
                  <li key={agent.id} className="text-[var(--muted)]">
                    <span className="font-semibold text-[var(--text)]">{agent.name}</span>
                    {agent.role ? ` · ${ROLE_LABEL[agent.role] || agent.role}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <p className="border-t border-dashed border-[var(--border)] pt-2 text-[10px] text-[var(--muted)]">
            Системный промпт, служебные инструкции и полные тексты фрагментов не показываются.
            Исключённые источники не уходят в модель.
          </p>
        </section>
      )}
    </div>
  );
}
