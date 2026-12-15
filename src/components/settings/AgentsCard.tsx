"use client";

/**
 * «Мои ИИ-агенты» (Том IV): паспорт — это явный договор, а не скрытая настройка.
 * Показываем три вещи без терминов: что агент знает (данные), что умеет
 * (действия) и включён ли он. Создание — свёрнуто, чтобы список не тонул в форме.
 */
import { useEffect, useState } from "react";
import { Bot, Loader2, Plus, Trash2 } from "lucide-react";
import {
  AGENT_ACTION_CHOICES,
  AGENT_DATA_CHOICES,
  AGENT_ROLE_CHOICES,
  createAgent,
  deleteAgent,
  fetchAgentPresets,
  fetchAgentSuggestion,
  listAgents,
  updateAgent,
  type AgentDraft,
  type AgentPassport,
  type AgentRolePreset,
} from "@/lib/api/agents";

const EMPTY: AgentDraft = {
  name: "",
  purpose: "",
  role: "mentor",
  allowed_data: ["own_answers"],
  allowed_actions: ["explain"],
  limits: { requests_per_day: 50, questions_per_run: 20 },
};

export function AgentsCard() {
  const [agents, setAgents] = useState<AgentPassport[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<AgentDraft>(EMPTY);
  const [presets, setPresets] = useState<AgentRolePreset[]>([]);

  // Кнопки ролей — из шаблонов сервера, когда они пришли: сервер уже отфильтровал по
  // правам (импортёр — только админу), поэтому заведомо запретной кнопки не будет.
  // Пока шаблоны не загрузились или сервер не ответил — полный список по умолчанию.
  const roleChoices = presets.length
    ? presets.map((item) => ({
        key: item.key,
        label: item.label,
        hint: AGENT_ROLE_CHOICES.find((choice) => choice.key === item.key)?.hint ?? "",
      }))
    : AGENT_ROLE_CHOICES;

  // Шаблоны ролей берём с сервера; если недоступны — форма работает по-старому,
  // просто без автозаполнения (паспорт всё равно проверяется на сервере).
  useEffect(() => {
    let alive = true;
    void (async () => {
      const list = await fetchAgentPresets();
      if (alive) setPresets(list);
    })();
    return () => { alive = false; };
  }, []);

  /** «Из моих ответов»: сервер дописывает в назначение мои слабые темы. */
  const [suggestBusy, setSuggestBusy] = useState(false);
  const applySuggestion = async () => {
    setSuggestBusy(true);
    try {
      const suggestion = await fetchAgentSuggestion(draft.role);
      if (suggestion) {
        setDraft((prev) => ({
          ...prev,
          purpose: suggestion.purpose,
          allowed_data: suggestion.allowed_data,
          allowed_actions: suggestion.allowed_actions,
          limits: suggestion.limits,
        }));
      }
    } finally {
      setSuggestBusy(false);
    }
  };

  /** Выбрали роль — берём её шаблон: назначение, права и пределы. Дальше правится руками. */
  const applyRole = (role: AgentDraft["role"]) => {
    const preset = presets.find((item) => item.key === role);
    setDraft((prev) => (preset
      ? {
          ...prev,
          role,
          purpose: preset.purpose,
          allowed_data: [...preset.allowed_data],
          allowed_actions: [...preset.allowed_actions],
          limits: preset.limits,
        }
      : { ...prev, role }));
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const list = await listAgents();
        if (alive) setAgents(list);
      } catch {
        if (alive) setError("Не удалось загрузить агентов");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const toggleIn = (key: "allowed_data" | "allowed_actions", value: string) =>
    setDraft((prev) => {
      const current = prev[key];
      return { ...prev, [key]: current.includes(value) ? current.filter((v) => v !== value) : [...current, value] };
    });

  async function onCreate() {
    setError(null);
    if (draft.name.trim().length < 3) { setError("Имя — минимум 3 символа"); return; }
    if (draft.purpose.trim().length < 10) { setError("Назначение — минимум 10 символов"); return; }
    setBusy("create");
    try {
      const result: any = await createAgent({
        ...draft,
        name: draft.name.trim(),
        purpose: draft.purpose.trim(),
      });
      if (!result?.ok) { setError(result?.error?.message || "Не получилось создать агента"); return; }
      setAgents((prev) => [result.data as AgentPassport, ...prev]);
      setDraft(EMPTY);
      setFormOpen(false);
    } finally {
      setBusy(null);
    }
  }

  async function onToggle(agent: AgentPassport) {
    setBusy(agent.id);
    try {
      const result: any = await updateAgent(agent.id, { is_active: !agent.is_active });
      if (result?.ok) setAgents((prev) => prev.map((a) => (a.id === agent.id ? { ...a, is_active: !a.is_active } : a)));
    } finally {
      setBusy(null);
    }
  }

  async function onDelete(agent: AgentPassport) {
    setBusy(agent.id);
    try {
      const result: any = await deleteAgent(agent.id);
      if (result?.ok) setAgents((prev) => prev.filter((a) => a.id !== agent.id));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card p-5" data-testid="agents-card">
      <h2 className="section-title flex items-center gap-2">
        <Bot className="h-5 w-5 text-[var(--primary)]" aria-hidden /> Мои ИИ-агенты
      </h2>
      <p className="section-hint mt-1">
        Паспорт агента: что ему разрешено знать и что делать. Без паспорта агент не получает ничего.
      </p>

      {error && <p className="mt-3 rounded-xl bg-[var(--status-warn-bg)] px-3 py-2 text-sm text-[var(--status-warn-fg)]">{error}</p>}

      {loading ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-[var(--muted)]"><Loader2 className="h-4 w-4 animate-spin" /> Загружаю…</p>
      ) : agents.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--muted)]">Пока ни одного. Начните с «Тьютор по теме»: он разбирает ошибки и не видит чужих ответов.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {agents.map((agent) => (
            <li key={agent.id} className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text)]">{agent.name}</p>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">{agent.purpose}</p>
                  <p className="mt-1 text-[11px] text-[var(--muted)]" data-testid="agent-role">
                    Роль: {AGENT_ROLE_CHOICES.find((choice) => choice.key === agent.role)?.label ?? "Наставник"}
                    {agent.limits ? ` · до ${agent.limits.requests_per_day} запросов в день` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void onToggle(agent)}
                    disabled={busy === agent.id}
                    aria-pressed={agent.is_active}
                    className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
                  >
                    {agent.is_active ? "Включён" : "Выключен"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDelete(agent)}
                    disabled={busy === agent.id}
                    aria-label={`Удалить агента ${agent.name}`}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border)] text-[var(--status-critical-fg)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {agent.allowed_data.map((key) => (
                  <span key={key} className="chip">{labelOf(AGENT_DATA_CHOICES, key)}</span>
                ))}
                {agent.allowed_actions.map((key) => (
                  <span key={key} className="chip">{labelOf(AGENT_ACTION_CHOICES, key)}</span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      {formOpen ? (
        <div className="mt-4 space-y-3" data-testid="agent-form">
          <label className="block">
            <span className="meta-label">Имя</span>
            <input
              value={draft.name}
              onChange={(event) => setDraft((p) => ({ ...p, name: event.target.value }))}
              placeholder="Тьютор по гистологии"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm"
            />
          </label>
          <fieldset>
            <legend className="meta-label">
              Роль<span className="ml-1 font-normal text-[var(--muted)]">— шаблон заполнит назначение и права, их можно поправить</span>
              <button
                type="button"
                onClick={() => void applySuggestion()}
                disabled={suggestBusy}
                className="ml-2 rounded-lg border border-[var(--border)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text)] disabled:opacity-50"
              >
                {suggestBusy ? "Смотрим…" : "Из моих ответов"}
              </button>
            </legend>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {roleChoices.map((choice) => (
                <button
                  key={choice.key}
                  type="button"
                  onClick={() => applyRole(choice.key)}
                  title={choice.hint}
                  aria-pressed={draft.role === choice.key}
                  className={
                    "min-h-[44px] rounded-xl border px-2.5 text-xs font-semibold "
                    + (draft.role === choice.key
                      ? "border-[var(--primary)] text-[var(--primary)]"
                      : "border-[var(--border)] text-[var(--text)]")
                  }
                >
                  {choice.label}
                </button>
              ))}
            </div>
            {draft.limits ? (
              <p className="mt-1 text-[11px] text-[var(--muted)]" data-testid="agent-limits">
                Пределы: до {draft.limits.requests_per_day} запросов в день, {draft.limits.questions_per_run} вопросов за прогон
              </p>
            ) : null}
          </fieldset>
          <label className="block">
            <span className="meta-label">Назначение</span>
            <textarea
              value={draft.purpose}
              onChange={(event) => setDraft((p) => ({ ...p, purpose: event.target.value }))}
              rows={2}
              placeholder="Разбирает мои ошибки в тренировке и объясняет препараты"
              className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </label>
          <fieldset>
            <legend className="meta-label">Что знает</legend>
            <div className="mt-1 grid gap-1 sm:grid-cols-3">
              {AGENT_DATA_CHOICES.map((choice) => (
                <label key={choice.key} className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border)] px-3 text-sm">
                  <input type="checkbox" checked={draft.allowed_data.includes(choice.key)} onChange={() => toggleIn("allowed_data", choice.key)} className="h-4 w-4" />
                  {choice.label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="meta-label">Что умеет</legend>
            <div className="mt-1 grid gap-1 sm:grid-cols-3">
              {AGENT_ACTION_CHOICES.map((choice) => (
                <label key={choice.key} className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border)] px-3 text-sm">
                  <input type="checkbox" checked={draft.allowed_actions.includes(choice.key)} onChange={() => toggleIn("allowed_actions", choice.key)} className="h-4 w-4" />
                  {choice.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void onCreate()} disabled={busy === "create"} className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-fg)]">
              {busy === "create" ? "Создаю…" : "Создать агента"}
            </button>
            <button type="button" onClick={() => { setFormOpen(false); setError(null); }} className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border)] px-4 text-sm">
              Отмена
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setFormOpen(true)}
          className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm font-semibold text-[var(--text)]"
        >
          <Plus className="h-4 w-4" /> Создать агента
        </button>
      )}
    </section>
  );
}

function labelOf(choices: readonly { key: string; label: string }[], key: string) {
  return choices.find((choice) => choice.key === key)?.label || key;
}
