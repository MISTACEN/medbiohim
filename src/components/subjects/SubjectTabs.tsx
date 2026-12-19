"use client";

/**
 * Единственный ряд вкладок страницы предмета (B-157).
 *
 * Вкладки — только крупные разделы (GROUP_OF/NAV_ORDER). Точные режимы
 * («Тесты / База вопросов») живут внутри панели, а не второй строкой под
 * вкладками: четыре уровня подряд превращались в «меню из меню».
 *
 * Поведение по WAI-ARIA Tabs (B-165, B-229): role="tab" + aria-selected +
 * aria-controls на общей панели, стрелки ←/→ и Home/End переключают раздел,
 * в табуляции участвует только активная вкладка (roving tabindex).
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
} from "react";
import { nextTabIndex, tabScrollEdges, tabScrollOverflows, type ScrollEdges } from "@/components/subjects/tab-nav";
import type { GroupId } from "@/components/subjects/tabs-config";

export type SubjectTabItem = {
  id: GroupId;
  label: string;
  Icon: ComponentType<{ className?: string }>;
  /** У-279: раздел пустой — не кликабелен. */
  disabled?: boolean;
};

/** Панель одна на все вкладки: aria-controls всегда ведёт на существующий узел. */
export const SUBJECT_PANEL_ID = "subject-panel";
export const subjectTabId = (id: GroupId) => `subject-tab-${id}`;

export function SubjectTabs({
  nav,
  active,
  onSelect,
  label = "Разделы предмета",
}: {
  nav: SubjectTabItem[];
  active: GroupId;
  onSelect: (id: GroupId) => void;
  label?: string;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState<ScrollEdges>({ left: false, right: false });
  const [overflows, setOverflows] = useState(false);

  // B-158: ряд шире экрана и прокручивается — у края рисуем градиент,
  // иначе «Экзамен · Аттестации» и «Прогресс» просто не находят.
  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setEdges(tabScrollEdges(el));
    setOverflows(tabScrollOverflows(el));
  }, []);

  useEffect(() => {
    measure();
    const el = scrollerRef.current;
    if (!el) return;
    el.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver === "function") {
      observer = new ResizeObserver(measure);
      observer.observe(el);
    }
    return () => {
      el.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [measure, nav.length]);

  // B-158: активная вкладка должна быть видна сразу — на 390 px ряд шире
  // экрана, и «Экзамен · Аттестации»/«Прогресс» оставались за краем. Скроллим
  // сам контейнер (scrollIntoView дёргал бы и страницу по вертикали).
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const node = typeof document !== "undefined" ? document.getElementById(subjectTabId(active)) : null;
    if (!(node instanceof HTMLElement)) return;
    const centered = node.offsetLeft - (el.clientWidth - node.clientWidth) / 2;
    el.scrollLeft = Math.max(0, centered);
    measure();
  }, [active, measure]);

  // У-279: клавиатура избегает disabled (пустых) вкладок — стрелки и Home/End
  // прыгают на ближайшую доступную, а не на пустую.
  function nextEnabledTarget(next: number, key: string): number | null {
    if (!nav[next]?.disabled) return next;
    if (key === "Home") {
      for (let i = 0; i < nav.length; i++) if (!nav[i]?.disabled) return i;
      return null;
    }
    if (key === "End") {
      for (let i = nav.length - 1; i >= 0; i--) if (!nav[i]?.disabled) return i;
      return null;
    }
    const dir = key === "ArrowLeft" ? -1 : 1;
    for (let step = 1; step < nav.length; step++) {
      const j = (next + dir * step + nav.length * 2) % nav.length;
      if (!nav[j]?.disabled) return j;
    }
    return null;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = nextTabIndex(index, event.key, nav.length);
    if (next == null) return; // Tab/Enter/Space остаются браузеру
    const target = nextEnabledTarget(next, event.key);
    if (target == null) return; // все разделы пустые — ничего не открываем
    event.preventDefault();
    const targetItem = nav[target];
    if (!targetItem) return;
    onSelect(targetItem.id);
    // Фокус переезжает вместе с выбором: вкладки отрисованы всегда,
    // поэтому узел уже существует.
    const node = typeof document !== "undefined" ? document.getElementById(subjectTabId(targetItem.id)) : null;
    if (node instanceof HTMLElement) node.focus();
  }

  return (
    <div className="relative" data-subject-tabs="1">
      <div
        ref={scrollerRef}
        role="tablist"
        aria-label={label}
        aria-orientation="horizontal"
        data-edge-left={edges.left ? "true" : "false"}
        data-edge-right={edges.right ? "true" : "false"}
        data-overflows={overflows ? "true" : "false"}
        className="mobile-scroll-x -mx-1.5 flex flex-nowrap gap-2 overflow-x-auto p-1.5 md:flex-wrap"
      >
        {nav.map(({ id, label: itemLabel, Icon, disabled }, index) => {
          const selected = active === id;
          return (
            <button
              key={id}
              id={subjectTabId(id)}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={SUBJECT_PANEL_ID}
              aria-disabled={disabled ? "true" : undefined}
              disabled={disabled || undefined}
              tabIndex={selected && !disabled ? 0 : -1}
              onClick={() => {
                if (!disabled) onSelect(id);
              }}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={
                "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)] " +
                /* B-164: активная вкладка идёт от темы. Литерал indigo-600
                   не перекрашивался в тёмных темах, а белый на --primary там
                   же даёт 3.4–4.0:1 — берём --primary-dark и --on-primary. */
                (selected
                  ? "border-[var(--primary)] bg-[var(--primary-dark)] text-[var(--on-primary)] shadow-sm"
                  : "border-[var(--border)] bg-[var(--card)] text-[var(--text)]") +
                  (disabled ? " cursor-not-allowed opacity-50" : " hover:bg-[var(--primary-soft)]")
              }
            >
              <Icon className="h-4 w-4" />
              {itemLabel}
            </button>
          );
        })}
      </div>

      {/* Градиенты у краёв: показывают, что ряд продолжается за экраном. */}
      {edges.left && (
        <span
          aria-hidden="true"
          data-scroll-shadow="left"
          className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[var(--background)] via-[var(--background)]/80 to-transparent"
        />
      )}
      {edges.right && (
        <span
          aria-hidden="true"
          data-scroll-shadow="right"
          className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[var(--background)] via-[var(--background)]/80 to-transparent"
        />
      )}
    </div>
  );
}
