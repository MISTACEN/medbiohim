"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
} from "lucide-react";
import {
  HOME_SPAN_CLASS,
  HOME_SPAN_LABELS,
  HOME_WIDGET_HINTS,
  HOME_WIDGET_LABELS,
  hiddenWidgetIds,
  isDefaultLayout,
  moveWidget,
  type HomeLayout,
  type HomeSpan,
  type HomeSyncState,
  type HomeWidget,
  type HomeWidgetId,
} from "@/lib/home-layout";

type Props = {
  layout: HomeLayout;
  note: string;
  sync: HomeSyncState;
  widgets: Partial<Record<HomeWidgetId, ReactNode>>;
  onChange: (layout: HomeLayout) => void;
  onReset: () => void;
};

const SYNC_TEXT: Record<HomeSyncState, string> = {
  idle: "",
  saving: "Сохраняю…",
  saved: "Сохранено в аккаунте",
  local: "Сохранено на устройстве",
  error: "Не удалось сохранить в аккаунт — осталось на устройстве",
};

const SPAN_OPTIONS: HomeSpan[] = ["third", "half", "full"];

/** Квадратная кнопка-иконка 44×44: палец и клавиатура попадают без прицела. */
const ICON_BTN =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--card)] hover:text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-40";

function moveById(layout: HomeLayout, fromId: HomeWidgetId, toId: HomeWidgetId): HomeLayout {
  const from = layout.findIndex((widget) => widget.id === fromId);
  const to = layout.findIndex((widget) => widget.id === toId);
  return moveWidget(layout, from, to);
}

export function HomeDashboard({ layout, note, sync, widgets, onChange, onReset }: Props) {
  const [editing, setEditing] = useState(false);
  const [dragId, setDragId] = useState<HomeWidgetId | null>(null);
  const [overId, setOverId] = useState<HomeWidgetId | null>(null);

  const missing = hiddenWidgetIds(layout);
  const atDefault = isDefaultLayout(layout, note);

  const patch = (id: HomeWidgetId, changes: Partial<HomeWidget>) => {
    onChange(layout.map((widget) => (widget.id === id ? { ...widget, ...changes } : widget)));
  };

  const remove = (id: HomeWidgetId) => {
    onChange(layout.filter((widget) => widget.id !== id));
  };

  const add = (id: HomeWidgetId) => {
    const base = layout.find((widget) => widget.id === id);
    if (base) return;
    const restored = { id, span: "half" as HomeSpan };
    onChange([...layout, restored]);
  };

  const move = (id: HomeWidgetId, delta: number) => {
    const index = layout.findIndex((widget) => widget.id === id);
    const next = index + delta;
    if (index < 0 || next < 0 || next >= layout.length) return;
    onChange(moveWidget(layout, index, next));
  };

  return (
    <section aria-label="Мои блоки главной" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="section-title">Моя главная</h2>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-[var(--muted)]">
            {editing
              ? "Перетащите блок за ручку, выберите ширину или уберите лишнее. Изменения сохраняются автоматически."
              : "Блоки можно менять местами, скрывать и добавлять — или вернуть исходный вид."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {SYNC_TEXT[sync] ? (
            <span role="status" aria-live="polite" className="text-xs text-[var(--muted)]">
              {SYNC_TEXT[sync]}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => setEditing((value) => !value)}
            aria-pressed={editing}
            className={`cl-btn ${editing ? "cl-btn-primary" : "cl-btn-quiet"}`}
          >
            {editing ? <Check className="h-4 w-4" aria-hidden="true" /> : <Settings2 className="h-4 w-4" aria-hidden="true" />}
            {editing ? "Готово" : "Настроить"}
          </button>
          <button
            type="button"
            onClick={onReset}
            disabled={atDefault}
            title={atDefault ? "Это уже исходный вид" : "Вернуть стандартный набор и порядок блоков"}
            className="cl-btn cl-btn-quiet"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Вернуть как было
          </button>
        </div>
      </div>

      {editing && missing.length ? (
        <div className="cl-card border-dashed p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
            <Plus className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> Добавить блок
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {missing.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => add(id)}
                className="cl-btn cl-btn-quiet min-h-[44px]"
              >
                <Plus className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                {HOME_WIDGET_LABELS[id]}
                <span className="hidden text-xs font-normal text-[var(--muted)] sm:inline">
                  — {HOME_WIDGET_HINTS[id]}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {layout.length === 0 ? (
        <div className="cl-card border-dashed p-8 text-center">
          <p className="text-sm text-[var(--muted)]">Все блоки скрыты.</p>
          <button type="button" onClick={onReset} className="cl-btn cl-btn-primary mt-4">
            <RotateCcw className="h-4 w-4" aria-hidden="true" /> Вернуть исходный вид
          </button>
        </div>
      ) : (
        // Сетка главной: 1 колонка на телефоне, 2 на планшете и ноутбуке,
        // 6 только с 1280px. Ширины блоков задаёт HOME_SPAN_CLASS (sm:*/xl:*).
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-6">
          {layout.map((widget) => {
            const node = widgets[widget.id];
            if (!node) return null;
            return (
              <div
                key={widget.id}
                // min-w-0 не даёт длинному содержимому распирать колонку, а
                // fallback спасает раскладки со старой/битой шириной: без класса
                // блок занимал одну колонку из шести и выглядел обрезанным.
                className={`min-w-0 ${HOME_SPAN_CLASS[widget.span] ?? HOME_SPAN_CLASS.half} ${
                  overId === widget.id ? "rounded-2xl ring-2 ring-[var(--primary)]" : ""
                } ${editing ? "rounded-2xl border border-dashed border-[var(--primary-line)] bg-[var(--surface-sunk)]" : ""}`}
                onDragOver={(event) => {
                  if (!editing || !dragId) return;
                  event.preventDefault();
                  if (dragId !== widget.id) setOverId(widget.id);
                }}
                onDragLeave={() => setOverId((current) => (current === widget.id ? null : current))}
                onDrop={(event) => {
                  if (!editing || !dragId) return;
                  event.preventDefault();
                  if (dragId !== widget.id) onChange(moveById(layout, dragId, widget.id));
                  setDragId(null);
                  setOverId(null);
                }}
              >
                {editing ? (
                  <div className="flex flex-wrap items-center gap-1 rounded-t-2xl border-b border-[var(--hairline)] px-2 py-1 text-xs text-[var(--muted)]">
                    <button
                      type="button"
                      draggable
                      onDragStart={(event) => {
                        setDragId(widget.id);
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", widget.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverId(null);
                      }}
                      className={`${ICON_BTN} cursor-grab active:cursor-grabbing`}
                      aria-label={`Перетащить блок «${HOME_WIDGET_LABELS[widget.id]}»`}
                      title="Перетащить"
                    >
                      <GripVertical className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span className="font-semibold text-[var(--text)]">{HOME_WIDGET_LABELS[widget.id]}</span>
                    <span className="ml-auto flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => move(widget.id, -1)}
                        className={ICON_BTN}
                        aria-label="Выше"
                        title="Выше"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(widget.id, 1)}
                        className={ICON_BTN}
                        aria-label="Ниже"
                        title="Ниже"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <select
                        value={widget.span}
                        onChange={(event) => patch(widget.id, { span: event.target.value as HomeSpan })}
                        aria-label={`Ширина блока «${HOME_WIDGET_LABELS[widget.id]}»`}
                        className="min-h-[44px] rounded-xl border border-[var(--hairline-strong)] bg-[var(--card)] px-2 text-xs text-[var(--text)]"
                      >
                        {SPAN_OPTIONS.map((span) => (
                          <option key={span} value={span}>
                            {HOME_SPAN_LABELS[span]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => remove(widget.id)}
                        className={`${ICON_BTN} hover:text-[var(--status-critical-fg)]`}
                        aria-label={`Убрать блок «${HOME_WIDGET_LABELS[widget.id]}»`}
                        title="Убрать"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </span>
                  </div>
                ) : null}
                <div className={editing ? "p-2" : ""}>{node}</div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
