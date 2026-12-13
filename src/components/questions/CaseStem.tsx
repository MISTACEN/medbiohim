"use client";

/**
 * Условие кейса над вопросом (механика №5 из матрицы «Решу ЕГЭ»).
 *
 * Кейс — это одно условие на 2–5 вопросов. Показывать его целиком перед каждым
 * вопросом бессмысленно: текст длинный, а вопрос простой. Поэтому свёрнутый
 * блок: заголовок кейса всегда виден, условие открывается тапом. Состояние
 * запоминается на уровне кейса, чтобы при переходе к следующему вопросу того же
 * кейса не разворачивать заново (sessionStorage — переживает переходы, но не
 * тянется на следующий день).
 */
import { useEffect, useState } from "react";
import { BookOpen, ChevronDown } from "lucide-react";

export type CaseStemData = { id: string; title: string; stem: string };

const STORAGE_KEY = "mbh:case-open";

function readOpen(caseId: string): boolean | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, boolean>;
    return typeof map?.[caseId] === "boolean" ? map[caseId] : null;
  } catch {
    return null;
  }
}

function writeOpen(caseId: string, open: boolean): void {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    map[caseId] = open;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* приватный режим — просто не запоминаем */
  }
}

export function CaseStem({ data }: { data?: CaseStemData | null }) {
  const caseId = data?.id ?? "";
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!caseId) return;
    const saved = readOpen(caseId);
    if (saved !== null) setOpen(saved);
  }, [caseId]);

  if (!data?.stem || !caseId) return null;

  function toggle() {
    setOpen((value) => {
      writeOpen(caseId, !value);
      return !value;
    });
  }

  return (
    <section
      data-testid="case-stem"
      data-case-id={caseId}
      className="mb-3 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]"
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-left"
      >
        <BookOpen className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden />
        <span className="min-w-0 flex-1 text-sm font-semibold text-[var(--foreground)]">
          Условие кейса{data.title ? `: ${data.title}` : ""}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      {open ? (
        <div className="whitespace-pre-line border-t border-[var(--border)] px-3 py-2 text-sm leading-relaxed text-[var(--foreground)]">
          {data.stem}
        </div>
      ) : null}
    </section>
  );
}
