"use client";

/** Таблица разреза журнала AI-вызовов: день, функция, провайдер, модель. */
type SplitRow = { key: string; calls: number; ok: number; errors: number; rate_limited: number; avg_latency_ms: number; p95_latency_ms: number };

/**
 * Человекочитаемые подписи провайдеров и моделей (B-036). В журнале лежат
 * технические ключи (`@cf/meta/llama...`, `gemini-2.0-flash`); показывать их
 * как есть — значит заставлять админа расшифровывать идентификаторы. Сам ключ
 * остаётся в `title` ячейки, чтобы его можно было сверить с логами.
 */
export const PROVIDER_LABELS: Record<string, string> = {
  cloudflare: "Cloudflare Workers AI",
  workers_ai: "Cloudflare Workers AI",
  gigachat: "GigaChat",
  openai: "OpenAI",
  gemini: "Google Gemini",
  google: "Google Gemini",
  ocr: "OCR-провайдер",
  /** У-772: не провайдер, а попадание в кэш — столько запросов к модели не ушло. */
  cache: "Кэш (без вызова модели)",
  unknown: "Не определён",
};

export const MODEL_LABELS: Record<string, string> = {
  "gpt-4o-mini": "OpenAI GPT-4o mini",
  "gemini-2.0-flash": "Google Gemini 2.0 Flash",
  "@cf/meta/llama-3.1-8b-instruct-fp8": "Cloudflare Llama 3.1 8B",
  "@cf/meta/llama-3.2-3b-instruct": "Cloudflare Llama 3.2 3B",
  "xiaomi-ocr-0": "Xiaomi OCR",
};

/** Неизвестный ключ не скрываем, но снимаем служебный префикс и подчёркивания. */
export function prettyModelKey(key: string): string {
  const known = MODEL_LABELS[key];
  if (known) return known;
  const readable = key.replace(/^@cf\//, "").replace(/[-_]+/g, " ").trim();
  return readable || key;
}

export function pct(ok: number, calls: number): string {
  if (!calls) return "—";
  return Math.round((ok / calls) * 100) + "%";
}

export function ms(value: number): string {
  if (!value) return "—";
  return value >= 1000 ? (value / 1000).toFixed(1) + " с" : value + " мс";
}

export function SplitTable({ title, rows, labels, formatters }: { title: string; rows: SplitRow[]; labels?: Record<string, string>; formatters?: Record<string, (key: string) => string> }) {
  if (!rows.length) return null;
  const label = (key: string) => formatters?.[title]?.(key) ?? labels?.[key] ?? key;
  // Подпись человеческая, ключ — в подсказке: по нему сверяются с журналом и SQL.
  const titleFor = (key: string) => (label(key) === key ? key : `${label(key)} · ${key}`);
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-sm font-bold">{title}</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="text-xs uppercase tracking-wide text-[var(--muted)]">
              {["", "Вызовов", "OK", "Ошибки", "Лимит", "Средняя", "p95"].map((h) => (
                <th key={h} className="px-3 py-2 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-t border-[var(--border)]">
                <td className="px-3 py-2 font-semibold" title={titleFor(row.key)}>{label(row.key)}</td>
                <td className="px-3 py-2 tabular-nums">{row.calls}</td>
                <td className="px-3 py-2 tabular-nums text-[var(--status-ok-fg)]">{pct(row.ok, row.calls)}</td>
                <td className="px-3 py-2 tabular-nums">{row.errors ? <span className="text-[var(--status-critical-fg)]">{row.errors}</span> : "0"}</td>
                <td className="px-3 py-2 tabular-nums">{row.rate_limited || "0"}</td>
                <td className="px-3 py-2 tabular-nums">{ms(row.avg_latency_ms)}</td>
                <td className="px-3 py-2 tabular-nums">{ms(row.p95_latency_ms)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export type { SplitRow };

/** Все ключи `AI_FEATURES` воркера: иначе в таблицах видны английские имена. */
export const FEATURE_LABELS: Record<string, string> = {
  tutor_chat: "Ответы тьютора",
  oral_exam: "Устный экзамен",
  notes_file: "Конспект из файла",
  notes_audio: "Конспект из аудио",
  voice_turn: "Голосовые реплики звонка",
  lecture_cloze: "Конспект с пропусками",
  lecture_podcast: "Подкаст лекции",
  lecture_cheatsheet: "Шпаргалка лекции",
  lecture_slides: "Слайды лекции",
  card_pack: "Паки карточек",
  lecture_generate: "Черновики лекций",
  telegram_sort: "Сортировка Telegram",
  diagnostics: "Диагностика провайдеров",
  diagnosticum_text: "Проверка свободного ответа",
  // B-036: эти две функции воркер пишет давно, а подписи не было — в таблице
  // висели сырые `tests_open` / `practice_open`.
  tests_open: "Проверка открытого ответа в тесте",
  practice_open: "Проверка открытого ответа в практикуме",
  unknown: "Не определено",
};
