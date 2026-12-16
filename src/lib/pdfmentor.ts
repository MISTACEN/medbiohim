/**
 * У-807: контекстный handoff из MEDBIOHIM в PdfMentor.
 *
 * PdfMentor — отдельный документный движок, второй PDF-viewer в MEDBIOHIM не
 * заводим. При переходе передаём в query только то, что помогает тьютору и
 * читалке: предмет, тему, документ, страницу/фрагмент и исходную учебную
 * ссылку. Пустые поля в URL не попадают, порядок параметров стабильный —
 * одинаковый контекст всегда даёт одинаковую ссылку (удобно для кэша и тестов).
 */

/**
 * Базовый адрес PdfMentor. Одно место правды: прод-домен перекрывается
 * NEXT_PUBLIC_PDFMENTOR_URL, дефолт не даёт сборке упасть без переменной.
 */
export const PDFMENTOR_BASE = (
  process.env.NEXT_PUBLIC_PDFMENTOR_URL || "https://pdfmentor.vercel.app"
)
  .trim()
  .replace(/\/+$/, "");

export type PdfMentorContext = {
  /** Предмет: slug или название. */
  subject?: string | null;
  /** Тема: topicKey или название занятия. */
  topic?: string | null;
  /** Документ/лекция/материал, который открываем в PdfMentor. */
  document?: string | null;
  /** Страница документа (1-based). */
  page?: string | number | null;
  /** Фрагмент/якорь внутри документа. */
  fragment?: string | null;
  /** Учебная ссылка, с которой студент пришёл (pathname MEDBIOHIM). */
  fromUrl?: string | null;
};

/** Пары «поле контекста → имя query-параметра» в фиксированном порядке. */
const PARAM_ORDER: ReadonlyArray<readonly [keyof PdfMentorContext, string]> = [
  ["subject", "subject"],
  ["topic", "topic"],
  ["document", "document"],
  ["page", "page"],
  ["fragment", "fragment"],
  ["fromUrl", "from"],
];

function clean(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function normalizeBase(base: string | null | undefined): string {
  return String(base ?? "").trim().replace(/\/+$/, "");
}

/**
 * Собирает URL PdfMentor с контекстом.
 *
 * `base` можно передать явно (например, адрес из конфигурации страницы);
 * по умолчанию берётся PDFMENTOR_BASE. Пустые/пробельные значения пропускаются,
 * кириллица и спецсимволы кодируются через URLSearchParams (encodeURIComponent).
 */
export function buildPdfMentorUrl(
  base: string = PDFMENTOR_BASE,
  context: PdfMentorContext = {},
): string {
  const params = new URLSearchParams();
  for (const [field, param] of PARAM_ORDER) {
    const value = clean(context[field]);
    if (value) params.set(param, value);
  }
  const query = params.toString();
  const root = normalizeBase(base);
  if (!query) return root || "/";
  return root ? `${root}?${query}` : `?${query}`;
}

/**
 * Обратное чтение контекста из query-строки (или полного URL).
 * Возвращает только непустые поля; неизвестные параметры игнорируются.
 */
export function parsePdfMentorContext(search: string): PdfMentorContext {
  const raw = String(search ?? "").trim();
  if (!raw) return {};

  let params: URLSearchParams;
  if (/^https?:\/\//i.test(raw)) {
    try {
      params = new URL(raw).searchParams;
    } catch {
      return {};
    }
  } else {
    params = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
  }

  const context: PdfMentorContext = {};
  for (const [field, param] of PARAM_ORDER) {
    const value = (params.get(param) ?? "").trim();
    if (value) context[field] = value;
  }
  return context;
}

/** Короткая подпись контекста для интерфейса: что именно уйдёт в PdfMentor. */
export function describePdfMentorContext(context: PdfMentorContext): string {
  const parts: string[] = [];
  const subject = clean(context.subject);
  const topic = clean(context.topic);
  const documentId = clean(context.document);
  const page = clean(context.page);
  const fragment = clean(context.fragment);
  if (subject) parts.push(`предмет: ${subject}`);
  if (topic) parts.push(`тема: ${topic}`);
  if (documentId) parts.push(`документ: ${documentId}`);
  if (page) parts.push(`стр. ${page}`);
  if (fragment) parts.push(`фрагмент: ${fragment}`);
  return parts.join(" · ");
}
