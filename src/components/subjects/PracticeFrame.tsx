"use client";

/**
 * У-274 — «Практика» как единый экран: общая рамка (заголовок, режимы,
 * фильтры, старт), наполнение приходит данными.
 *
 * Правило из архитектурной несогласованности (§6.3): рамка одинакова у всех
 * предметов — у гистологии это препараты и режимы, у физиологии и химии —
 * база вопросов с фильтрами. Поэтому здесь нет ни одного `if (slug === …)`:
 * режимы и фильтры приходят пропсами (данными), а `kind` из манифеста только
 * помечает тип наполнения (data-атрибут для тестов и стилей).
 *
 * Компонент чисто презентационный: не грузит данные и не знает про API.
 * В карточку предмета вставляется вместо самописных заголовков вкладок
 * «Практика»/«Тренажёры» (см. отчёт: место вставки — SubjectStudyPanels /
 * SubjectPracticePanels, отдельная правка вне пака).
 */
import type { ReactNode } from "react";
import { subjectManifest, type PracticeKind } from "@/lib/subjects-manifest";

export interface PracticeMode {
  id: string;
  label: string;
}

export interface PracticeFrameProps {
  /** Слаг предмета: задаёт заголовок по умолчанию из манифеста. */
  slug?: string | null;
  /** Тип наполнения из манифеста; на вёрстку рамки не влияет. */
  kind?: PracticeKind;
  /** Заголовок экрана; по умолчанию — «Практика» из манифеста. */
  title?: string;
  /** Пояснение под заголовком (необязательно). */
  description?: string;
  /** Режимы экрана (переключатели); пусто — строка режимов не рисуется. */
  modes?: PracticeMode[];
  activeMode?: string;
  onModeChange?: (id: string) => void;
  /** Слот фильтров: приходит данными/разметкой предмета. */
  filters?: ReactNode;
  /** Подпись кнопки старта; по умолчанию «Начать». */
  startLabel?: string;
  onStart?: () => void;
  startDisabled?: boolean;
  /** Наполнение экрана под рамкой (результаты, список и т. п.). */
  children?: ReactNode;
}

export function PracticeFrame({
  slug,
  kind,
  title,
  description,
  modes = [],
  activeMode,
  onModeChange,
  filters,
  startLabel = "Начать",
  onStart,
  startDisabled = false,
  children,
}: PracticeFrameProps) {
  const manifest = subjectManifest(slug);
  const header = title ?? manifest.practice.frame.header;
  const resolvedKind = kind ?? manifest.practice.kind;
  return (
    <section className="card p-5" data-practice-kind={resolvedKind} aria-labelledby="practice-frame-title">
      <header>
        <h2 id="practice-frame-title" className="text-lg font-bold">
          {header}
        </h2>
        {description && <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted)]">{description}</p>}
      </header>

      {modes.length > 0 && (
        <div role="tablist" aria-label="Режимы практики" className="mt-4 flex flex-wrap gap-2">
          {modes.map((mode) => {
            const active = mode.id === activeMode;
            return (
              <button
                key={mode.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onModeChange?.(mode.id)}
                className={
                  active
                    ? "min-h-11 rounded-xl bg-[var(--primary-soft)] px-3 py-2 text-sm font-semibold text-[var(--on-primary-soft)]"
                    : "min-h-11 rounded-xl border border-[var(--border)] px-3 py-2 text-sm hover:bg-[var(--primary-soft)]"
                }
              >
                {mode.label}
              </button>
            );
          })}
        </div>
      )}

      {filters && (
        <div className="mt-4 flex flex-wrap items-center gap-2" data-practice-filters>
          {filters}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn-primary inline-flex items-center disabled:cursor-not-allowed disabled:opacity-50"
          disabled={startDisabled}
          onClick={onStart}
        >
          {startLabel}
        </button>
      </div>

      {children && <div className="mt-4">{children}</div>}
    </section>
  );
}

export default PracticeFrame;
