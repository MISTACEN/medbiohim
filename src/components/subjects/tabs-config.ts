/**
 * Конфигурация вкладок страницы предмета (ЗАДАЧА A5, шаг 1): id, группы,
 * алиасы старых адресов, подписи. Чистые данные без React.
 */
import { describeApiError } from "@/lib/errors";
export type TabId = "plan" | "lessons" | "tests" | "practice" | "lectures" | "materials" | "trainer" | "trainers" | "labs" | "attestations" | "exam" | "progress" | "colloquium" | "portal" | "chem" | "latin" | "english";
export type GroupId = "plan" | "lessons" | "tests" | "materials" | "practice" | "attestations" | "progress" | "portal";

export const TAB_IDS: TabId[] = ["plan", "lessons", "tests", "practice", "lectures", "materials", "trainer", "trainers", "labs", "attestations", "exam", "progress", "colloquium", "portal", "chem", "latin", "english"];

// Вкладки сгруппированы: верхний ряд — крупные разделы, внутри — точные режимы.
// «Экзамен / Билеты», «Аттестации» и «Коллоквиум» — один раздел «Аттестации»
// с осью kind (`?tab=attestations&kind=exam`). Старые адреса ?tab=exam,
// ?tab=colloquium и ?tab=tickets остаются рабочими через алиасы в normalizeTab:
// внешние ссылки из планов кафедр и sitemap не должны попасть в 404.
export const GROUP_OF: Record<TabId, GroupId> = {
  plan: "plan",
  lessons: "lessons",
  tests: "tests",
  practice: "tests",
  lectures: "materials",
  materials: "materials",
  trainer: "practice",
  trainers: "practice",
  labs: "practice",
  attestations: "attestations",
  exam: "attestations",
  colloquium: "attestations",
  portal: "portal",
  progress: "progress",
  chem: "practice",
  latin: "practice",
  english: "materials",
};

export const GROUP_DEFAULT: Record<GroupId, TabId> = {
  plan: "plan",
  lessons: "lessons",
  tests: "tests",
  materials: "lectures",
  practice: "trainers",
  attestations: "attestations",
  portal: "portal",
  progress: "progress",
};

/**
 * Единый порядок разделов страницы предмета.
 *
 * Раньше один и тот же предмет мог показывать «Занятия» только у физиологии,
 * а «Лекции» — у всех, кроме физиологии: студент, переходя между предметами,
 * каждый раз искал разделы заново. Порядок объявлен здесь один раз; конкретный
 * предмет может лишь ВЫКЛЮЧИТЬ раздел (нет данных) — но не переставить.
 */
export const NAV_ORDER: GroupId[] = ["plan", "lessons", "tests", "materials", "practice", "portal", "attestations", "progress"];

/**
 * Разделы конкретного предмета: порядок всегда от NAV_ORDER, флаги только
 * включают/выключают раздел. Так «Тесты» не могут оказаться после «Практики»
 * ни у одного предмета.
 */
export type LayoutFlags = { lessons?: boolean; portal?: boolean };

/**
 * B-169: набор разделов одинаков у всех предметов — 8 из 8.
 *
 * Раньше «Занятия» были только у физиологии, а «Платформы» скрывались у
 * предметов без внешних ссылок: у одного предмета 7 вкладок, у другого 8, и
 * студент, перейдя между предметами, искал раздел заново. Теперь набор один,
 * а отсутствие данных показывается внутри раздела честным пустым состоянием
 * («Занятий по этому предмету нет»), а не исчезновением вкладки.
 *
 * Флаги сохранены в сигнатуре, потому что их считает `useSubjectPage`
 * (и там же решает, что показать внутри раздела), но на состав меню они
 * больше не влияют.
 */
export function navIdsFor(_flags: LayoutFlags = {}): GroupId[] {
  return [...NAV_ORDER];
}

export const NAV_LABELS: Record<GroupId, string> = {
  plan: "План",
  lessons: "Занятия",
  tests: "Тесты",
  materials: "Материалы",
  practice: "Практика",
  portal: "Платформы",
  attestations: "Аттестации",
  progress: "Прогресс",
};

/**
 * B-168: «Практика» — одно название для двух разных продуктов.
 * У гистологии это тренажёр по препаратам, у физиологии и химии — база вопросов
 * с эталонами. Подпись группы теперь называет то, что внутри.
 */
export function practiceNavLabel(slug?: string | null): string {
  return String(slug || "").trim() === "histology" ? "Практикум" : "База вопросов";
}

/** Подразделы «Тестов»: один набор и один порядок у всех предметов. */
export const TEST_SUBNAV = [
  { id: "tests" as TabId, label: "Тесты" },
  { id: "practice" as TabId, label: "База вопросов" },
];

/** Подразделы «Материалов»: лекции и файлы — у каждого предмета, без исключений. */
export const MATERIAL_SUBNAV = [
  { id: "lectures" as TabId, label: "Лекции" },
  { id: "materials" as TabId, label: "Материалы" },
];

/** Подразделы «Практики»: постоянные два, затем специфичные для предмета. */
export const PRACTICE_SUBNAV = [
  { id: "trainers" as TabId, label: "Тренажёры" },
  { id: "labs" as TabId, label: "Лабораторные" },
];

/**
 * Подразделы «Аттестаций» — один: типы работ (коллоквиум, контрольные,
 * зачёт, экзамен, билеты) переключаются внутри раздела и живут в `?kind=`.
 * Строка режимов не рисуется (SubjectModeNav молчит на одном пункте).
 */
export const ATTESTATION_SUBNAV = [{ id: "attestations" as TabId, label: "Аттестации" }];

export function normalizeTab(v: string) {
  // Алиасы старых адресов: «Экзамен / Билеты», «Аттестации» и «Коллоквиум» —
  // один раздел, а тип работы приходит из ?kind= (см. attestations-hub/config).
  if (v === "tickets" || v === "exam" || v === "colloquium") return "attestations" as TabId;
  if (v === "cards") return "trainers" as TabId;
  // «Микропрепараты» и «Тренажёры» — один экран практики: старый адрес
  // ?tab=trainer (атлас, ссылки из лекций и плана) ведёт туда же.
  if (v === "trainer") return "trainers" as TabId;
  return v as TabId;
}

export const slugNames: Record<string, string> = {
  "гистология, цитология": "histology",
  гистология: "histology",
  физиология: "physiology",
  "органическая и физическая химия": "chemistry_organic_physical",
};
export const semester = (n: number) => (n % 2 ? "Осенний" : "Весенний");

export function isTabId(v: string): v is TabId {
  return (TAB_IDS as string[]).includes(v);
}

export function materialTypeLabel(type?: string | null) {
  const map: Record<string, string> = { lecture: "Лекция", pdf: "PDF", pptx: "Презентация", docx: "Word", lab: "Лабораторная", table: "Таблица", html: "Страница", video: "Видео", other: "Материал" };
  return map[String(type || "")] || String(type || "Материал");
}

export function stripHtml(html?: string | null) {
  return String(html || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Длина превью в списках. Полный текст материала — это распознанный OCR
 * (до 82 534 символов), и он не должен попадать в DOM карточки: `line-clamp`
 * режет только вид, а не узлы, поэтому браузер держал весь текст разом (B-208).
 * Полный текст читается в читалке, туда он приходит отдельным запросом.
 */
export const LIST_PREVIEW_LIMIT = 240;

/** Превью для карточки списка: без разметки и не длиннее `limit` символов. */
export function previewText(html?: string | null, limit: number = LIST_PREVIEW_LIMIT) {
  const text = stripHtml(html);
  if (text.length <= limit) return text;
  // Режем по границе слова, чтобы не оставить половину термина.
  const cut = text.slice(0, limit);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > limit * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * Подпись формата оригинала для ссылки «скачать»: `.docx`, `.pdf`, `.pptx`.
 * Внутренний путь (`10_Методички/…docx`) студенту не показываем — только
 * человеческое имя файла и формат (B-212, B-122).
 */
export function sourceFormat(source?: { mime_type?: string | null; name?: string | null; original_name?: string | null; file_name?: string | null } | null) {
  const name = String(source?.file_name || source?.original_name || source?.name || "").trim();
  const fromName = /\.([a-z0-9]{2,5})$/i.exec(name)?.[1];
  if (fromName) return fromName.toLowerCase();
  const mime = String(source?.mime_type || "").toLowerCase();
  const byMime: Record<string, string> = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
    "application/vnd.ms-powerpoint": "ppt",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "image/jpeg": "jpg",
    "image/png": "png",
    "text/html": "html",
  };
  return byMime[mime] || "";
}

/** Текст ссылки на оригинал: «Скачать .docx» вместо голого «Исходник». */
export function originalLinkLabel(source?: Parameters<typeof sourceFormat>[0] | null) {
  const format = sourceFormat(source);
  return format ? `Скачать .${format}` : "Открыть оригинал";
}

/**
 * Почему лекция или материал не открылись. Гейт раздела и отсутствие записи —
 * разные состояния: студент должен видеть, закрыт ли раздел целиком или просто
 * нет самой записи. Раньше любой отказ сливался в «Не удалось выполнить
 * запрос» (B-139).
 */
export function openFailureMessage(
  result: { ok?: boolean; error?: { code?: string; message?: string } | null } | null | undefined,
  kind: "lecture" | "material",
): string {
  const code = String(result?.error?.code || "").toUpperCase();
  const isLecture = kind === "lecture";
  if (code === "MODULE_FORBIDDEN") {
    return isLecture
      ? "Раздел «Лекции» закрыт для вашей учётной записи. Попросите администратора выдать доступ."
      : "Раздел «Материалы» закрыт для вашей учётной записи. Попросите администратора выдать доступ.";
  }
  if (code === "FORBIDDEN") {
    return isLecture ? "Лекция недоступна для вашей учётной записи." : "Материал недоступен для вашей учётной записи.";
  }
  if (code === "NOT_FOUND") {
    return isLecture
      ? "Лекция не найдена: возможно, её сняли с публикации или перенесли."
      : "Материал не найден: возможно, его сняли с публикации.";
  }
  return describeApiError(result?.error) || (isLecture ? "Не удалось открыть лекцию." : "Не удалось открыть материал.");
}
