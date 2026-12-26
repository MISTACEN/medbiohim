
/** Справочники глобального поиска и клиентские дополнения (без React). */
import {
  BookOpen, ClipboardCheck, FileQuestion, FileText, GraduationCap, Layers, Library, Microscope,
} from "lucide-react";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/endpoints";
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

/**
 * Конспекты портала: лёгкий индекс (id/предмет/название/ссылка), грузится один раз.
 *
 * Источник — API наборов `content_collections` (`lecture-set:<setId>`), а не
 * статический файл индекса лекций. При недоступности API
 * список пустой: статический файл больше не читается.
 */
export type LectureSearchItem = { id: string; setId: string; subject: string; title: string; href: string };
let lectureIndexCache: LectureSearchItem[] | null = null;

/** Наборы архивных конспектов и ссылки на вкладку «Портал» предмета. */
const LECTURE_SETS: Array<{ setId: string; subject: string; href: string }> = [
  { setId: "chem", subject: "Химия", href: "/subjects/organic_chemistry?tab=portal" },
  { setId: "chem-organic", subject: "Органическая химия", href: "/subjects/organic_chemistry?tab=portal" },
  { setId: "bio", subject: "Биология", href: "/subjects/biology?tab=portal" },
  // SUBJ-NORMALIZE этап 2 (26.12): контейнер math архивирован — ведём на мат. анализ.
  { setId: "math", subject: "Математический анализ", href: `/subjects/${encodeURIComponent("математический_анализ")}?tab=portal` },
  { setId: "phys", subject: "Физика", href: "/subjects/physics?tab=portal" },
  { setId: "hist", subject: "Гистология, цитология и эмбриология", href: "/subjects/histology?tab=portal" },
  { setId: "history", subject: "История", href: "/subjects/history?tab=portal" },
  { setId: "latin", subject: "Латынь", href: "/latin" },
  { setId: "english", subject: "Английский", href: "/english" },
];

type CollectionResponse = {
  collection?: { metadata?: { rest?: unknown; source_keys?: unknown } };
  items?: Array<{ data?: unknown }>;
};

/** Достаёт элементы набора из ответа `/content-collections/:key` (как restoreCollectionPayload). */
function collectionItems(payload: CollectionResponse | null | undefined): Array<{ id?: unknown; title?: unknown }> {
  const rows = Array.isArray(payload?.items) ? payload.items.map((row) => row?.data) : [];
  const meta = payload?.collection?.metadata;
  const rest = meta?.rest && typeof meta.rest === "object" && !Array.isArray(meta.rest)
    ? (meta.rest as Record<string, unknown>)
    : null;
  const sourceKeys = Array.isArray(meta?.source_keys) ? meta.source_keys.map(String) : [];
  if (rest) {
    const restKeys = new Set(Object.keys(rest));
    const missing = sourceKeys.filter((key) => !restKeys.has(key));
    if (missing.length === 1) {
      const value = rest[missing[0]];
      if (Array.isArray(value)) return value as Array<{ id?: unknown; title?: unknown }>;
      return rows as Array<{ id?: unknown; title?: unknown }>;
    }
  }
  if (rows.length === 1) {
    const only = rows[0] as { items?: unknown } | null;
    if (only && Array.isArray(only.items)) return only.items as Array<{ id?: unknown; title?: unknown }>;
  }
  return rows as Array<{ id?: unknown; title?: unknown }>;
}

export async function loadLectureIndex(): Promise<LectureSearchItem[]> {
  if (lectureIndexCache) return lectureIndexCache;
  const lists = await Promise.all(
    LECTURE_SETS.map(async (set) => {
      try {
        const result = await api<CollectionResponse>(
          endpoints.content.contentCollection(`lecture-set:${set.setId}`),
        );
        if (!result.ok) return [];
        return collectionItems(result.data)
          .filter((item) => item && item.id != null && item.title != null)
          .map((item) => ({
            id: `${set.setId}:${String(item.id)}`,
            setId: set.setId,
            subject: set.subject,
            title: String(item.title),
            href: set.href,
          }));
      } catch {
        return [];
      }
    }),
  );
  const items = lists
    .flat()
    .sort((a, b) => a.subject.localeCompare(b.subject, "ru") || a.title.localeCompare(b.title, "ru"));
  if (!items.length) return [];
  lectureIndexCache = items;
  return items;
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
 * Команды действий палитры (OS-COMMAND-CENTER, инкремент 1).
 *
 * В отличие от INTENTS это не разбор фразы, а готовый список «что сделать».
 * Данные молча не меняются: создать объект можно только на экране-приёмнике,
 * поэтому команда ведёт к существующей форме (`/builder`, `/cards?tab=packs`,
 * `/bookmarks`). Единственное действие без перехода — переключение светлой и
 * тёмной темы через ThemeProvider (обратимо, живёт в браузере).
 * Параметров, которые экран не читает, здесь нет: `?tab=packs` читает
 * `src/app/cards/page.tsx`, якорь `#section-interface` есть на `/settings`.
 */
export type PaletteAction = {
  id: string;
  label: string;
  keys: string;
  hint: string;
  /** Переход к существующему экрану-приёмнику. */
  href?: string;
  /** Клиентское действие без перехода; разбирается в HeaderSearch. */
  run?: "toggle-theme";
};

export const ACTIONS: readonly PaletteAction[] = [
  { id: "note", label: "Заметка", keys: "заметка заметки записать конспект notes", hint: "мои заметки в закладках", href: "/bookmarks" },
  { id: "card", label: "Карточка", keys: "карточка карточки srs пак колода создать", hint: "новый пак карточек · /cards?tab=packs", href: "/cards?tab=packs" },
  { id: "material", label: "Создать материал", keys: "создать материал конспект черновик конструктор builder", hint: "конструктор материалов и черновики", href: "/builder" },
  { id: "theme-toggle", label: "Переключить тему", keys: "тема темы светлая темная theme переключить", hint: "светлая ↔ тёмная (Classic)", run: "toggle-theme" },
  { id: "theme-settings", label: "Настройки темы", keys: "настройки темы интерфейс оформление theme settings", hint: "выбор темы в настройках", href: "/settings#section-interface" },
  { id: "help", label: "Помощь", keys: "помощь справка faq help", hint: "частые вопросы и как всё устроено", href: "/help" },
  // Инкремент 2: классы «спросить тьютора», «аналитика/прогресс», «мои тесты»,
  // «профиль». Адреса сверены с экранами-приёмниками: `/tools` читает `?tab=tutor`
  // (сам `/tutor` — лишь редирект туда), `/progress` — отдельная страница,
  // `/tests` читает `?view=history`, на `/settings` есть якорь `#section-account`.
  { id: "tutor", label: "Спросить тьютора", keys: "тьютор tutor ии ai спросить объясни вопрос чат", hint: "ИИ-тьютор · /tools?tab=tutor", href: "/tools?tab=tutor" },
  { id: "progress", label: "Прогресс", keys: "прогресс progress аналитика статистика результаты точность темы", hint: "прогресс по предметам и темам · /progress", href: "/progress" },
  { id: "my-tests", label: "Мои тесты", keys: "мои тесты сессия история попытки попыток результаты tests my", hint: "история попыток и результаты · /tests?view=history", href: "/tests?view=history" },
  { id: "profile", label: "Профиль", keys: "профиль аккаунт настройки settings profile учетная запись почта аватар", hint: "профиль и аккаунт · /settings#section-account", href: "/settings#section-account" },
];

/** Команды действий, отфильтрованные по тому, что набрано в палитре. */
export function actionCommands(query: string): PaletteAction[] {
  const term = normalizeLibraryText(String(query || "").trim());
  if (!term) return [...ACTIONS];
  return ACTIONS.filter((action) => normalizeLibraryText(action.label + " " + action.keys).includes(term));
}

/** Команда действия по её id (нужна блоку «Недавние»: там хранится только id). */
export function findAction(id: string): PaletteAction | undefined {
  const key = String(id || "").trim();
  if (!key) return undefined;
  return ACTIONS.find((action) => action.id === key);
}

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
