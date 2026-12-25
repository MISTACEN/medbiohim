"use client";

/**
 * OS-AUTOMATION, этап 2: форма правила «триггер → условие → действие».
 *
 * Отправляет только разрешённые коды этапа 1 (time.daily_at,
 * event.test_attempt_completed; notify.inapp, srs.create_card). Ошибки 422 от
 * сервера показываются списком как есть, без подмены текста.
 */
import { useState, type FormEvent } from "react";
import { apiErrorLines, buildRulePayload, formFromRule, EMPTY_FORM, type RuleFormState } from "./model";
import { createAutomation, updateAutomation, type AutomationRuleRow } from "@/lib/api/automations";
import { TRIGGER_OPTIONS, TRIGGER_FIELDS, OP_OPTIONS, ACTION_OPTIONS, HREF_OPTIONS, FIELD_LABELS } from "./model";

type Props = {
  initial?: AutomationRuleRow | null;
  onSaved: (rule: AutomationRuleRow) => void;
  onCancel: () => void;
};

export default function RuleForm({ initial, onSaved, onCancel }: Props) {
  const [form, setForm] = useState<RuleFormState>(() => (initial ? formFromRule(initial) : EMPTY_FORM));
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const set = <K extends keyof RuleFormState>(key: K, value: RuleFormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const fields = TRIGGER_FIELDS[form.triggerCode] || [];

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrors([]);
    const payload = buildRulePayload(form);
    const result = initial ? await updateAutomation(initial.id, payload) : await createAutomation(payload);
    setBusy(false);
    if (result.ok && result.data?.rule) {
      onSaved(result.data.rule);
      return;
    }
    setErrors(apiErrorLines(result, "Не удалось сохранить правило"));
  }

  if (!initial && !form) return null;

  return (
    <form onSubmit={(event) => void submit(event)} className="card space-y-4" aria-label="Правило автоматизации">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-[var(--text)]">{initial ? "Изменить правило" : "Новое правило"}</p>
        <button type="button" onClick={onCancel} className="btn-secondary min-h-8 text-xs">
          Отмена
        </button>
      </div>

      {errors.length > 0 ? (
        <div className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3" role="alert">
          {errors.map((line, index) => (
            <p key={index} className="text-xs leading-5 text-[var(--status-critical-fg)]">
              {line}
            </p>
          ))}
        </div>
      ) : null}

      <label className="block text-xs font-semibold text-[var(--muted)]">
        Название
        <input
          type="text"
          value={form.title}
          onChange={(event) => set("title", event.target.value)}
          maxLength={120}
          required
          placeholder="Например: напоминание о повторении"
          className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
        />
      </label>

      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold text-[var(--muted)]">Триггер</legend>
        <select
          value={form.triggerCode}
          onChange={(event) => setForm((prev) => ({ ...prev, triggerCode: event.target.value, conditionField: "", conditionValue: "" }))}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
          aria-label="Триггер"
        >
          {TRIGGER_OPTIONS.map((option) => (
            <option key={option.code} value={option.code}>
              {option.label}
            </option>
          ))}
        </select>
        <p className="text-[11px] leading-4 text-[var(--muted)]">
          {TRIGGER_OPTIONS.find((option) => option.code === form.triggerCode)?.hint}
        </p>
        {form.triggerCode === "time.daily_at" ? (
          <label className="block text-xs font-semibold text-[var(--muted)]">
            Время (Владивосток)
            <input
              type="time"
              value={form.at}
              onChange={(event) => set("at", event.target.value)}
              className="mt-1 w-32 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            />
          </label>
        ) : (
          <label className="block text-xs font-semibold text-[var(--muted)]">
            Минимум вопросов в попытке (необязательно)
            <input
              type="number"
              min={1}
              max={500}
              value={form.minQuestions}
              onChange={(event) => set("minQuestions", event.target.value)}
              placeholder="например 10"
              className="mt-1 w-32 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            />
          </label>
        )}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold text-[var(--muted)]">Условие (необязательно)</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          <select
            value={form.conditionField}
            onChange={(event) => set("conditionField", event.target.value)}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            aria-label="Поле условия"
          >
            <option value="">— без условия —</option>
            {fields.map((field) => (
              <option key={field.code} value={field.code}>
                {field.label}
              </option>
            ))}
          </select>
          <select
            value={form.conditionOp}
            onChange={(event) => set("conditionOp", event.target.value)}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            aria-label="Оператор условия"
            disabled={!form.conditionField}
          >
            {OP_OPTIONS.map((option) => (
              <option key={option.code} value={option.code}>
                {option.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={form.conditionValue}
            onChange={(event) => set("conditionValue", event.target.value)}
            placeholder={form.conditionField ? "Значение" : "Сначала выберите поле"}
            aria-label="Значение условия"
            disabled={!form.conditionField}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
          />
        </div>
        {form.conditionField ? (
          <p className="text-[11px] leading-4 text-[var(--muted)]">
            Поле: {FIELD_LABELS[form.conditionField] || form.conditionField}. Для «в списке» значения через запятую.
          </p>
        ) : null}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold text-[var(--muted)]">Действие</legend>
        <select
          value={form.actionType}
          onChange={(event) => set("actionType", event.target.value)}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
          aria-label="Действие"
        >
          {ACTION_OPTIONS.map((option) => (
            <option key={option.code} value={option.code}>
              {option.label}
            </option>
          ))}
        </select>

        {form.actionType === "notify.inapp" ? (
          <div className="grid gap-2">
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Заголовок уведомления
              <input
                type="text"
                value={form.notifyTitle}
                onChange={(event) => set("notifyTitle", event.target.value)}
                maxLength={120}
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Текст (необязательно)
              <input
                type="text"
                value={form.notifyBody}
                onChange={(event) => set("notifyBody", event.target.value)}
                maxLength={500}
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Куда ведёт
              <select
                value={form.notifyHref}
                onChange={(event) => set("notifyHref", event.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
              >
                {HREF_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-[11px] leading-4 text-[var(--muted)]">
              Можно вставить переменные из триггера, например {"{percent}"} или {"{date}"}.
            </p>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Лицевая сторона
              <input
                type="text"
                value={form.cardFront}
                onChange={(event) => set("cardFront", event.target.value)}
                maxLength={1000}
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Обратная сторона
              <input
                type="text"
                value={form.cardBack}
                onChange={(event) => set("cardBack", event.target.value)}
                maxLength={1000}
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Тег предмета (необязательно)
              <input
                type="text"
                value={form.cardTag}
                onChange={(event) => set("cardTag", event.target.value)}
                maxLength={40}
                placeholder="например chemistry"
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
          </div>
        )}
      </fieldset>

      <div className="flex flex-wrap items-center gap-4">
        <label className="text-xs font-semibold text-[var(--muted)]">
          Не больше срабатываний в сутки
          <input
            type="number"
            min={1}
            max={200}
            value={form.maxRuns}
            onChange={(event) => set("maxRuns", event.target.value)}
            className="ml-2 w-20 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--text)]"
          />
        </label>
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(event) => set("isActive", event.target.checked)}
          />
          Правило включено
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className="btn-primary min-h-9 text-xs disabled:opacity-50">
          {busy ? "Сохраняем…" : initial ? "Сохранить изменения" : "Создать правило"}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary min-h-9 text-xs">
          Отмена
        </button>
      </div>
    </form>
  );
}
