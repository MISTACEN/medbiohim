
/** Справочники глобального поиска и клиентские дополнения (без React). */
import {
  BookOpen, ClipboardCheck, FileQuestion, FileText, GraduationCap, Layers, Library, Microscope,
} from "lucide-react";
import type { SearchHit, SearchSuggestion } from "@/lib/features-api";
import { subjectTitle } from "@/lib/lectures/submodules";
import { normalizeLibraryText, searchLibrary } from "@/lib/library";

/**
 * Значения должны совпадать со словарём Worker'а (`workers/api/src/routes/search.ts`),
 * иначе фильтр снова начнёт возвращать 422 на любой выбор.
 */
export const TYPE_OPTIONS = [
  { value: "", label: "Все типы" },
  { value: "preparations", label: "Препараты" },
  { value: "materials", label: "Учебники и материалы" },
  { value: "subjects", label: "Предметы" },
  { value: "tests", label: "Тесты" },
  { value: "questions", label: "Вопросы" },
  { value: "tickets", label: "Билеты" },
  { value: "lectures", label: "Лекции" },
  { value: "packs", label: "Паки карточек" },
];

export const TYPE_LABEL: Record<string, string> = {
  preparation: "Микропрепарат",
  subject: "Предмет",
  material: "Материал",
  question: "Вопрос",
  ticket: "Билет",
  lecture: "Лекция",
  test: "Тест",
  pack: "Пак карточек",
};

export const TYPE_ICON: Record<string, typeof BookOpen> = {
  preparation: Microscope,
  subject: Library,
  material: FileText,
  question: FileQuestion,
  ticket: GraduationCap,
  lecture: BookOpen,
  test: ClipboardCheck,
  pack: Layers,
};

export const OPEN_LABEL: Record<string, string> = {
  preparation: "Открыть препарат →",
  subject: "Открыть предмет →",
  material: "Открыть материал →",
  lecture: "Открыть лекции →",
  question: "Открыть вопросы →",
  ticket: "Открыть билеты →",
  test: "Открыть тест →",
  pack: "Открыть пак →",
};

export const DEFAULT_EXAMPLES = [
  "препарат почка",
  "кровь мазок",
  "учебник по гистологии",
  "учебник по физиологии",
  "билет физиология",
];

/** Старые ссылки с типом «question»/«ticket» продолжают работать. */
export const TYPE_ALIASES: Record<string, string> = {
  question: "questions",
  questions: "questions",
  ticket: "tickets",
  tickets: "tickets",
  test: "tests",
  tests: "tests",
  lecture: "lectures",
  lectures: "lectures",
  material: "materials",
  materials: "materials",
  textbook: "materials",
  textbooks: "materials",
  preparation: "preparations",
  preparations: "preparations",
  subject: "subjects",
  subjects: "subjects",
};

/**
 * Статические пособия (физиология) не лежат в таблице materials, поэтому
 * подмешиваем их на клиенте. Дубли с API отбрасываем по нормализованному
 * названию, фильтры типа и предмета — те же, что у сервера.
 */
export function withLibrary(
  hits: SearchHit[],
  query: string,
  type?: string,
  subjectSlug?: string
): SearchHit[] {
  if (type && type !== "materials") return hits;
  const local = searchLibrary(query, subjectSlug || undefined);
  if (!local.length) return hits;
  const seen = new Set(hits.map((hit) => normalizeLibraryText(hit.title)));
  const extra = local.filter((hit) => !seen.has(normalizeLibraryText(hit.title)));
  if (!extra.length) return hits;
  return [...hits, ...extra].sort((a, b) => (b.score || 0) - (a.score || 0));
}

/**
 * Метаданные результата поиска для человека (B-011).
 *
 * Worker отдаёт `subject`/`topic` как есть: у части карточек там служебная
 * метка («unclassified», «preparation») или внутренний слаг. В карточке
 * показываем название предмета или «Без раздела», а технические ключи не
 * выводим вовсе.
 */
const SERVICE_META: Record<string, string> = {
  unclassified: "Без раздела",
  preparation: "",
  "preparation-card": "",
  identify: "",
  mbh: "",
  none: "",
  null: "",
  undefined: "",
};

export function searchMetaLabel(value?: string | null): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const key = raw.toLowerCase().replace(/\s+/g, "_");
  if (key in SERVICE_META) return SERVICE_META[key];
  if (/^[a-z0-9_]+$/.test(raw)) return subjectTitle(key);
  return raw;
}

export function librarySuggestions(query: string): SearchSuggestion[] {
  return searchLibrary(query).slice(0, 3).map((hit) => ({
    id: hit.href,
    type: hit.type,
    type_label: hit.type_label,
    title: hit.title,
    subject: hit.subject,
    hint: hit.hint,
    href: hit.href,
    count: 1,
  }));
}

/** Конспекты портала: лёгкий индекс (id/предмет/название/ссылка), грузится один раз. */
export type LectureSearchItem = { id: string; setId: string; subject: string; title: string; href: string };
let lectureIndexCache: LectureSearchItem[] | null = null;

export async function loadLectureIndex(): Promise<LectureSearchItem[]> {
  if (lectureIndexCache) return lectureIndexCache;
  try {
    const response = await fetch("/content/lectures-search-index.json", { cache: "no-cache" });
    if (!response.ok) return [];
    const data = (await response.json()) as { items: LectureSearchItem[] };
    lectureIndexCache = data.items ?? [];
  } catch {
    lectureIndexCache = [];
  }
  return lectureIndexCache;
}

export function searchLectures(items: LectureSearchItem[], query: string): LectureSearchItem[] {
  const normalized = query.trim().toLowerCase().replace(/[–—−]/g, "-");
  if (!normalized) return [];
  const tight = normalized.replace(/[^a-zа-яё0-9]/gi, "");
  return items
    .filter((item) => {
      const title = item.title.toLowerCase().replace(/[–—−]/g, "-");
      return title.includes(normalized) || title.replace(/[^a-zа-яё0-9]/gi, "").includes(tight);
    })
    .slice(0, 8);
}

/** Разбор частичного ответа API: `partial` — необязательный контракт воркера. */
export type PartialFailure = { failed: string[]; total: number };
export function parsePartial(value: unknown): PartialFailure | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const failed = Array.isArray(v.failed) ? v.failed.map((item) => String(item ?? "").trim()).filter(Boolean) : [];
  if (!failed.length) return null;
  const total = typeof v.total === "number" && Number.isFinite(v.total) && v.total >= failed.length ? Math.round(v.total) : failed.length;
  return { failed, total };
}

/**
 * Команда-намерение (Том V, OS-02): «повторение», «материалы гемостаз».
 *
 * Палитра умеет только статическую навигацию, поэтому фраза «повторить
 * карточки» никуда не вела. Здесь текст разбирается на намерение и аргумент;
 * каждая цель — существующий экран, который умеет принимать параметр:
 * `/materials?q=` заполняет фильтр (проверено по `useMaterialsPage`),
 * `/tests?view=history` — история попыток, `/cards` — повторение.
 * Выдуманных параметров нет: если экран их не читает, команда их и не ставит.
 */
export type IntentCommand = { label: string; href: string; hint: string };

const INTENTS: Array<{
  test: RegExp;
  build: (argument: string) => IntentCommand;
}> = [
  {
    test: /^(сегодня|на сегодня|сейчас)$/i,
    build: () => ({
      label: "Режим «сегодня»",
      href: "/today",
      hint: "один шаг, норма дня и занятия",
    }),
  },
  {
    // Аргумент — тема или предмет, но фильтра по нему в карточках пока нет,
    // поэтому аргумент уходит в подсказку, а не в URL: не делаем вид, что фильтр есть.
    test: /^(повторение|повторить|карточки|карточка)(?=\s|$)\s*(.*)$/i,
    build: (argument) => ({
      label: "Повторение карточек",
      href: "/cards",
      hint: argument ? `карточки · ${argument}` : "повторение по расписанию",
    }),
  },
  {
    test: /^(материалы|учебник|лекция|книга|методичка)(?=\s|$)\s+(.+)$/i,
    build: (argument) => ({
      label: `Материалы: ${argument}`,
      href: `/materials?q=${encodeURIComponent(argument)}`,
      hint: `фильтр «${argument}» в материалах`,
    }),
  },
  {
    // Целиком, а не с любой приставкой: «ошибки адаптации» — это запрос, а не переход.
    test: /^(история|история попыток|попытки|разбор ошибок|ошибки)$/i,
    build: () => ({
      label: "История попыток",
      href: "/tests?view=history",
      hint: "прошлые попытки и разбор ошибок",
    }),
  },
  {
    test: /^(банк|банк вопросов|вопросы|практика|тренировка)$/i,
    build: () => ({
      label: "Тренировка по вопросам",
      href: "/tests?view=questions",
      hint: "все вопросы с поиском",
    }),
  },
];

/**
 * Разбирает текст палитры в команду-намерение.
 *
 * Границы слов заданы через `(?=\s|$)` и якоря `^…$`, а не через `\b`: в
 * JavaScript `\b` считает словом только латиницу, и шаблон с кириллицей молча
 * не совпадает (тот же капкан, что в проверке медбезопасности).
 *
 * Возвращает `null`, когда текст не похож на команду — тогда палитра работает
 * как обычный поиск. Разбор намеренно строгий (команда с начала строки):
 * иначе запрос «ошибки адаптации» превращался бы в переход на историю попыток.
 */
export function intentCommand(query: string): IntentCommand | null {
  const text = String(query || "").trim().replace(/\s+/g, " ");
  if (!text) return null;
  for (const intent of INTENTS) {
    const match = text.match(intent.test);
    if (!match) continue;
    return intent.build(String(match[2] ?? "").trim());
  }
  return null;
}
