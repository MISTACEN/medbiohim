"use client";

/**
 * «План на сегодня» — реальный ИИ-план через POST /ai/chat с context_scope=study:
 * воркер сам собирает срез (расписание, ДЗ, слабые темы, SRS) и не сохраняет его
 * в историю. Фолбэк — детерминированный список из ближайших дел ленты, если ИИ
 * недоступен. Результат кэшируется на день в localStorage, обновление — вручную.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Sparkles, Loader2 } from "lucide-react";
import { aiChat } from "@/lib/features-api";
import { describeApiError } from "@/lib/errors";
import type { AgendaItem } from "@/lib/study/agenda";

const CACHE_PREFIX = "study.ai.day.v1:";

function isoToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function readCache(today: string): string[] | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + today);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { date?: string; items?: string[] };
    return parsed.date === today && Array.isArray(parsed.items) ? parsed.items : null;
  } catch {
    return null;
  }
}

function writeCache(today: string, items: string[]) {
  try {
    localStorage.setItem(CACHE_PREFIX + today, JSON.stringify({ date: today, items }));
  } catch { /* приватный режим — просто без кэша */ }
}

/** Фолбэк-план: «что готовить» по открытым делам ленты, без ИИ. */
export function fallbackPlan(agenda: AgendaItem[]): string[] {
  const open = agenda.filter((item) => item.done !== true);
  if (!open.length) return [];
  // Аттестации и ДЗ важнее рядовых занятий; сами занятия не «посещать», а
  // готовиться к ним — поэтому попадают в план только с подготовительным смыслом.
  const priority = (item: AgendaItem) =>
    ["exam", "credit", "colloquium", "control_work"].includes(item.kind)
      || item.label === "ДЗ"
      || item.urgent ? 0 : 1;
  const sorted = [...open].sort((a, b) => priority(a) - priority(b));
  return sorted.slice(0, 5).map((item) => {
    const when = item.date ? ` (${item.date.split("-").reverse().join(".")}${item.time ? " " + item.time : ""})` : "";
    return `${item.title}${when} — ${item.kind === "homework" || item.label === "ДЗ" ? "сдать задание" : "подготовиться"}`;
  });
}

/**
 * B-162: ИИ отвечает markdown — `**жирным**`, `#`, списками, ссылками и
 * обратными кавычками. В карточке это читалось как звёздочки и решётки.
 *
 * Нормализация сводит строку к одному разрешённому виду: обычный текст с
 * парными `**…**`. Всё остальное (`*курсив*`, `__жирный__`, `~~зачёркнутый~~`,
 * `[ссылка](url)`, одиночные маркеры) срезается до текста. Парный `**…**`
 * остаётся — его рисует renderInlinePlan.
 */
export function normalizeInlineMarkdown(raw: string): string {
  let text = String(raw || "");

  // Картинки и ссылки → их подпись.
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");

  // Жирный в любом написании → канонический `**…**`.
  text = text.replace(/\*{3}([^*]+)\*{3}/g, "**$1**");
  text = text.replace(/_{2,3}([^_]+)_{2,3}/g, "**$1**");

  // Парный жирный прячем, чтобы чистка одиночных маркеров его не съела.
  const bold: string[] = [];
  text = text.replace(/\*\*([^*]+)\*\*/g, (_match, inner: string) => {
    bold.push(String(inner).replace(/[*_`~]/g, "").trim());
    return `\u0000${bold.length - 1}\u0000`;
  });

  text = text.replace(/~~([^~]+)~~/g, "$1");
  text = text.replace(/\*([^*]+)\*/g, "$1");
  text = text.replace(/(^|[^0-9A-Za-zА-Яа-яЁё])_([^_]+)_(?![0-9A-Za-zА-Яа-яЁё])/g, "$1$2");
  text = text.replace(/[*_`~]/g, "");

  return text.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => `**${bold[Number(index)] ?? ""}**`);
}

/**
 * B-162: пункт списка. Маркер списка требует пробела после себя — иначе
 * `**Отработка**` терял первую звёздочку и в карточке оставался `*Отработка**`.
 */
export function parsePlan(text: string): string[] {
  return String(text || "")
    .split("\n")
    .map((line) =>
      normalizeInlineMarkdown(
        line
          .replace(/^\s*#{1,6}\s*/, "")
          .replace(/^\s*>\s?/, "")
          .replace(/^\s*(?:[-*+•]|\d+[.)])\s+/, "")
          .trim(),
      ),
    )
    .filter((line) => line.length > 3 && !/^(план|итог|примечание)/i.test(line))
    .slice(0, 7);
}

/** Инлайн-markdown пункта: **жирный** → <strong>, остальное — текстом. */
export function renderInlinePlan(text: string) {
  return String(text || "").split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : <span key={index}>{part.replace(/\*/g, "")}</span>,
  );
}

export function TodayPlan({ agenda }: { agenda: AgendaItem[] }) {
  // Ленивая генерация: на монтировании читаем только кэш за сегодня и
  // детерминированный фолбэк по срокам. POST /ai/chat уходит исключительно
  // по кнопке — открытие /study не платит за генерацию плана.
  const [aiItems, setAiItems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // busy обновляется асинхронно; ref ловит второй клик до ре-рендера.
  const inFlight = useRef(false);
  const today = useMemo(isoToday, []);

  useEffect(() => {
    const cached = readCache(today);
    if (cached?.length) setAiItems(cached);
  }, [today]);

  // Фолбэк не хранится в state: лента приходит позже монтирования, и план
  // «по срокам» должен появиться сразу, как только она загрузилась.
  const fallback = useMemo(() => fallbackPlan(agenda), [agenda]);
  const items = aiItems.length ? aiItems : fallback;
  const source: "ai" | "fallback" | null = aiItems.length ? "ai" : fallback.length ? "fallback" : null;

  const generate = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const open = agenda.filter((item) => item.done !== true).slice(0, 12);
      const agendaText = open.length
        ? open.map((item) => `- [${item.label}] ${item.title}${item.date ? `, дата ${item.date}` : ""}${item.meta ? ` (${item.meta})` : ""}`).join("\n")
        : "(открытых дел нет)";
      const response = await aiChat(
        [
          {
            role: "user",
            content:
              "Составь план подготовки на сегодня: нумерованный список из 3–6 коротких пунктов «что готовить». "
              + "Для каждого ближайшего занятия укажи тему лекции/практики из плана предмета (см. учебный контекст) "
              + "и что конкретно сделать: прочитать тему, пройти тест темы, собрать карточки, закрыть ДЗ с описанием. "
              + "Пункты вида «посетить занятие», «присутствовать на паре» запрещены — посещение само собой, "
              + "в плане только подготовка. Опирайся только на приведённые дела и учебный контекст — не придумывай событий и тем. "
              + "Порядок: сначала близкие аттестации (коллоквиум, контрольная, зачёт) и просроченное, потом остальное. "
              + "Без вступлений и заключений — только список.\n\nОткрытые дела:\n" + agendaText,
          },
        ],
        "auto",
        { contextScope: "study" },
      );
      if (!response.ok) {
        setError(describeApiError(response.error));
        return;
      }
      const parsed = parsePlan(response.data.message.content);
      // Пустой ответ не должен подменять фолбэк и попадать в кэш как «ИИ-план».
      if (!parsed.length) return;
      setAiItems(parsed);
      writeCache(today, parsed);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [agenda, today]);

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="inline-flex items-center gap-1.5 text-base font-bold tracking-tight">
            <Sparkles className="h-4 w-4 text-[var(--primary)]" /> План на сегодня
          </h2>
          {items.length ? (
            <p className="mt-0.5 text-xs text-[var(--muted)]">~{Math.max(1, items.length * 15)} минут на всё · {items.length} шагов</p>
          ) : null}
        </div>
        <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
          {source === "ai" ? <span>ИИ · {today.split("-").reverse().join(".")}</span> : source === "fallback" ? <span>по срокам</span> : null}
          <button
            type="button"
            onClick={() => void generate()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1.5 font-semibold text-[var(--primary)] transition hover:border-[var(--primary)]/50 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {source === "ai" ? "Обновить" : "Собрать план на день"}
          </button>
        </div>
      </div>
      {error ? <p className="mt-2 text-sm text-[var(--status-critical-fg)]">{error}</p> : null}
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--muted)]">
          Открытых дел в ленте нет. Нажмите «Собрать план на день» — ИИ предложит подготовку по вашему учебному контексту.
        </p>
      ) : (
        <ol className="mt-3 grid gap-2 sm:grid-cols-2">
          {items.map((item, index) => (
            <li
              key={index}
              className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 text-sm transition hover:border-[var(--primary)]/40"
            >
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-[var(--primary-soft)] text-[11px] font-bold tabular-nums text-[var(--primary)]">
                {index + 1}
              </span>
              <span className="min-w-0">{renderInlinePlan(item)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
