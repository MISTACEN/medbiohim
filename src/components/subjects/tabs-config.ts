/**
 * Конфигурация вкладок страницы предмета (ЗАДАЧА A5, шаг 1): id, группы,
 * алиасы старых адресов, подписи. Чистые данные без React.
 */
export type TabId = "plan" | "lessons" | "tests" | "practice" | "lectures" | "materials" | "trainer" | "trainers" | "labs" | "attestations" | "exam" | "progress" | "colloquium" | "portal" | "chem" | "latin" | "english";
export type GroupId = "plan" | "lessons" | "tests" | "materials" | "practice" | "attestations" | "progress" | "portal";

export const TAB_IDS: TabId[] = ["plan", "lessons", "tests", "practice", "lectures", "materials", "trainer", "trainers", "labs", "attestations", "exam", "progress", "colloquium", "portal", "chem", "latin", "english"];

// Вкладки сгруппированы: верхний ряд — крупные разделы, внутри — точные режимы.
// «Билеты» и «Вопросы к экзамену» объединены во вкладку exam («Экзамен / Билеты»):
// билеты и есть вопросы к экзамену. Старые адреса ?tab=tickets продолжают
// работать через алиас в normalizeTab — внешние ссылки из планов кафедр и
// sitemap не должны попасть в 404.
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
  attestations: "exam",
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

export function navIdsFor(flags: LayoutFlags = {}): GroupId[] {
  return NAV_ORDER.filter((id) => {
    if (id === "lessons") return Boolean(flags.lessons);
    if (id === "portal") return Boolean(flags.portal);
    return true;
  });
}

export const NAV_LABELS: Record<GroupId, string> = {
  plan: "План",
  lessons: "Занятия",
  tests: "Тесты",
  materials: "Материалы",
  practice: "Практика",
  portal: "Платформы",
  attestations: "Экзамен · Аттестации",
  progress: "Прогресс",
};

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

/** Подразделы «Экзамена»: постоянные два, «Коллоквиум» — если он есть. */
export const ATTESTATION_SUBNAV = [
  { id: "exam" as TabId, label: "Экзамен / Билеты" },
  { id: "attestations" as TabId, label: "Аттестации" },
];

export function normalizeTab(v: string) {
  // Алиасы старых адресов: билеты теперь живут во вкладке «Экзамен / Билеты».
  if (v === "tickets") return "exam" as TabId;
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