/** Статический контент легаси-порталов (ХОБА, паразитология, legacy MC-тесты),
 *  импортированный tools/portals/import_portals.py в seeds/content/portals. */

export type PortalHobaTheoryItem = {
  id: number;
  module: number;
  topic: string;
  number?: string;
  question: string;
  answer: string;
};

export type PortalHobaPracticalItem = {
  id: number;
  module: number;
  topic: string;
  question: string;
  answer: string;
  explanation?: string;
  difficulty?: number;
  keywords?: string[];
};

export type PortalHobaTaskItem = {
  id: number;
  type?: string;
  title?: string;
  problem: string;
  solution?: string;
  explanation?: string;
  formulas?: string[];
  difficulty?: number;
};

export type PortalHobaTheory = { subject: string; course: number; semester: number; kind: string; items: PortalHobaTheoryItem[] };
export type PortalHobaPractical = { subject: string; course: number; semester: number; kind: string; items: PortalHobaPracticalItem[] };
export type PortalHobaTasks = { subject: string; course: number; semester: number; kind: string; items: PortalHobaTaskItem[] };

export type PortalHobaExtraModule = { module: number; title: string; html: string };
/** Оценочные материалы и обзоры модулей из hoba/pages + hoba/modules. */
export type PortalHobaExtra = {
  subject: string;
  kind: string;
  criteria: { title: string; html: string };
  modules: PortalHobaExtraModule[];
};

export type PortalMatchingColumn = { key: string; label: string };
export type PortalMatchingRow = Record<string, string>;
/** Готовый вопрос контрольной работы по конкретному виду. */
export type PortalMatchingQuizQuestion = {
  species?: string;
  text: string;
  options: string[];
  correct: string;
};
export type PortalMatchingTest = {
  id: string;
  title: string;
  columns: PortalMatchingColumn[];
  rows: PortalMatchingRow[];
  /** Вопросы КР из исходного банка предмета (если есть). */
  quiz?: PortalMatchingQuizQuestion[];
};
export type PortalMatchingBank = { subject: string; tests: PortalMatchingTest[] };

export type PortalMcQuestion = {
  id: string | number;
  text: string;
  options: string[];
  kind?: "choice" | "text";
  correct?: number;
  answer?: string;
  acceptedAnswers?: string[];
  note?: string;
  topic?: string;
  /** Картинка к вопросу (спектр, схема) — путь от корня сайта. */
  image?: string;
  /** Размеры картинки: без них ленивая загрузка не грузит файл (блок 2×2). */
  imageWidth?: number;
  imageHeight?: number;
  /**
   * Вопрос требует рисунка из методички: варианты в источнике были изображением,
   * в банке остался только буквенный ключ. Такой вопрос показываем, но не оцениваем.
   */
  needsFigure?: boolean;
  /** Вопрос самопроверки из банка без эталона (`answer_status: "missing"`). */
  selfCheck?: boolean;
};
export type PortalMcTest = {
  id: string;
  title: string;
  subject: string;
  subjectId: string;
  course?: number | null;
  semester?: number | null;
  topic?: string;
  questions: PortalMcQuestion[];
};
export type PortalMcIndexEntry = { id: string; title: string; subject: string; subjectId: string; topic: string; count: number };
export type PortalMcIndex = { tests: PortalMcIndexEntry[] };

export type LegacyPortalConfig = {
  /** Подпись вкладки на странице предмета. */
  tabLabel: string;
  hoba?: boolean;
  parasitology?: boolean;
  /** Химия-шпаргалка sdf: тесты с пояснениями, билеты, шпаргалка. */
  sdf?: boolean;
  /** Архивные HTML-лекции course/ + конспекты: "bio" | "math" | "chem" | "phys" | "latin" | "english" | "history" | "hist". */
  lectures?: "bio" | "math" | "chem" | "phys" | "latin" | "english" | "history" | "hist";
  /** Авторские лекции по органической химии (курс МБХ-201): lectures-chem-organic.json. */
  lecturesOrganic?: boolean;
  /** subjectId легаси MC-тестов, которые относятся к этому предмету. */
  mcSubjectIds?: string[];
};

/** Какие предметы получают вкладку легаси-портала. */
export const LEGACY_PORTALS: Record<string, LegacyPortalConfig> = {
  inorganic_chemistry: { tabLabel: "Коллоквиум", hoba: true, sdf: true },
  // Канонический slug предмета в каталоге: химия живёт внутри предмета.
  chemistry_organic_physical: {
    tabLabel: "Химия",
    sdf: true,
    lectures: "chem",
    lecturesOrganic: true,
    mcSubjectIds: ["chemistry"],
  },
  biology: { tabLabel: "Портал", parasitology: true, lectures: "bio", mcSubjectIds: ["biology"] },
  organic_chemistry: { tabLabel: "Портал", lectures: "chem", lecturesOrganic: true, mcSubjectIds: ["chemistry"] },
  physics: { tabLabel: "Портал", lectures: "phys" },
  // SUBJ-NORMALIZE этап 2 (26.12): коллекции lecture-set:math / ticket-bank:math
  // переехали в математический_анализ; контейнер math погашен — вкладку не отдаём.
  математический_анализ: { tabLabel: "Портал", lectures: "math" },
  mechanics_electricity: { tabLabel: "Портал" },
  optics: { tabLabel: "Портал" },
  history: { tabLabel: "Портал", lectures: "history", mcSubjectIds: ["history"] },
  // У этих предметов вкладку создаёт только блок внешних платформ.
  physiology: { tabLabel: "Портал" },
  histology: { tabLabel: "Портал", lectures: "hist", mcSubjectIds: ["histology"] },
  first_aid: { tabLabel: "Портал" },
};

export function legacyPortalConfig(slug?: string | null): LegacyPortalConfig | null {
  return (slug && LEGACY_PORTALS[slug]) || null;
}

/**
 * Предметы с опубликованными тестами в БД — единственный вход в сильный
 * движок тестов (`/subjects/<slug>/tests`, `src/components/test-prep/**`):
 * один вопрос на экране, мгновенный вердикт и разбор ошибок. Карточка
 * предмета показывает переход отдельным заметным блоком только у них,
 * вместо того чтобы оставлять студента в легаси-ленте (все вопросы одной
 * простыней, «Проверить» только после ответа на всё).
 *
 * Факт (read-only SELECT по прод-БД 2026-12-21, `tests.is_published = true`,
 * см. `docs/CATALOG-CURRICULUM-AUDIT-2026-12-21.md` §5 п.6):
 *   chemistry_organic_physical — 100 банков,
 *   physiology — 78,
 *   histology — 46,
 *   biology — 8.
 * SUBJ-NORMALIZE этап 2 (SQL применён 26.12): контейнер `math` погашен
 * (`slug=null`), его 4 теста (full:legacy_qbs:математический_анализ 31,
 * full:legacy_qbs:math 40, portal_mc_test:math-math-derivatives-basic 4,
 * …-vectors-basic 5) живут на `математический_анализ`; у `mechanics_electricity`
 * (93 вопроса) и `optics` (4) появились свои банки и по одному опубликованному
 * тесту (portal_mc_test:physics-phys-mech / -optics). Это тематические банки в
 * БД — они входят в список и получают сильный движок. У `physics`-контейнера
 * остался только посевной `full:legacy_qbs:physics` (119) и 22 общих вопроса —
 * как у истории и неорганики, в список не входит.
 */
export const SUBJECTS_WITH_DB_TESTS: Record<string, number> = {
  // CURR-API-UI: числа синхронизированы с прод-БД (read-only SELECT 2026-12-21,
  // tests.is_published=true): было 43/72/42/2, стало 100/78/46/8.
  chemistry_organic_physical: 100,
  organic_chemistry: 100,
  physiology: 78,
  histology: 46,
  biology: 8,
  // SUBJ-NORMALIZE этап 2 (26.12): счётчики — tests.is_published=true по новой
  // раскладке (математический_анализ 4: 31+40+4+5; механика 1; оптика 1).
  математический_анализ: 4,
  mechanics_electricity: 1,
  optics: 1,
};

/** Сколько банков лежит в сильном движке (`null` — у предмета их нет). */
export function publishedDbTestCount(slug?: string | null): number | null {
  if (!slug) return null;
  const count = SUBJECTS_WITH_DB_TESTS[slug];
  return typeof count === "number" ? count : null;
}

/**
 * Предметы, где легаси-лента MC-тестов остаётся входом в тесты: банков в БД
 * нет (история и неорганика) либо в JSON лежит контент, которого в БД нет
 * (самопроверки физхимии `physchem-selfcheck-1..5` у органической и физической
 * химии — 150 вопросов к занятиям). У биологии и гистологии JSON-лента не
 * нужна: их банки целиком живут в БД (проверено 2026-12-10, ни одного id из
 * `mc-index.json` в таблице `tests` нет).
 * SUBJ-NORMALIZE этап 2 (26.12): portal_mc_test-банки физики переехали в
 * mechanics_electricity/optics, банки математики — в математический_анализ;
 * эти три дисциплины теперь идут через сильный движок (SUBJECTS_WITH_DB_TESTS).
 * У контейнера physics легаси-ленты больше нет (и вкладка без mcSubjectIds).
 */
export const LEGACY_TEST_FEEDS: Record<string, true> = {
  chemistry_organic_physical: true,
  organic_chemistry: true,
  history: true,
};

/** Показывать ли легаси-ленту MC-тестов на карточке предмета. */
export function legacyTestFeedAvailable(slug?: string | null): boolean {
  return Boolean(slug && LEGACY_TEST_FEEDS[slug] === true);
}

import { fetchTestBank, fetchTestsCatalog, loadCollection, restoreCollectionPayload } from "./collectionContent";
import { mediaUrl } from "./media-url";

export { restoreCollectionPayload };

const getCollection = loadCollection;

export function loadHobaTheory() {
  return getCollection<PortalHobaTheory>("portal:hoba-theory");
}
export function loadHobaPractical() {
  return getCollection<PortalHobaPractical>("portal:hoba-practical");
}
export function loadHobaTasks() {
  return getCollection<PortalHobaTasks>("portal:hoba-tasks");
}
export function loadHobaExtra() {
  return getCollection<PortalHobaExtra>("portal:hoba-extra");
}
export function loadParasitologyBank() {
  return getCollection<PortalMatchingBank>("portal:parasitology-tests");
}
const LEGACY_MC_SUBJECTS: Record<string, string> = {
  chemistry_organic_physical: "chemistry",
  organic_chemistry: "chemistry",
  inorganic_chemistry: "inorganic",
};

type LegacyMcCatalogEntry = PortalMcIndexEntry & { apiId: string };
let legacyMcCatalog: Promise<LegacyMcCatalogEntry[] | null> | null = null;

/**
 * Архивные банки кафедры (решение bd16c89d — лента каталога не меняется).
 * С MIGRATE-15 W8 они опубликованы в БД (`portal_mc_test:*`, is_published=true),
 * поэтому API их отдаёт, но в списке каталога они не показываются: открываются
 * только по прямой ссылке из поиска знаний (`?mc=chem-archive-l1`).
 */
function isArchiveBankId(id: string): boolean {
  return id.startsWith("chem-archive-") || id === "orgchem-chem-kinetics";
}

async function loadLegacyMcCatalog(): Promise<LegacyMcCatalogEntry[] | null> {
  if (!legacyMcCatalog) {
    legacyMcCatalog = (async () => {
      const items = await fetchTestsCatalog();
      if (!items) return null;
      const entries = items
        .filter((item) => String(item.source_key || "").startsWith("portal_mc_test:"))
        .map((item) => {
          const id = String(item.source_key).slice("portal_mc_test:".length);
          const slug = String(item.subject_slug || "");
          return {
            id,
            title: String(item.title || id),
            subject: String(item.subject_name || slug),
            subjectId: LEGACY_MC_SUBJECTS[slug] || slug,
            topic: "",
            count: Number(item.questions_count) || 0,
            apiId: String(item.id),
            order: Number(item.order_index) || 0,
          };
        })
        .sort((a, b) => a.order - b.order)
        .map(({ order: _order, ...entry }) => entry);
      return entries;
    })();
  }
  return legacyMcCatalog;
}

export async function loadMcIndex(): Promise<PortalMcIndex> {
  // Каталог — только API (`public.tests`, `source_key=portal_mc_test:*`):
  // статический `mc-index.json` в рантайме не читается (MIGRATE-15, Wave 2).
  // Архивные банки (опубликованы в W8) из ленты каталога исключены — bd16c89d.
  const entries = await loadLegacyMcCatalog();
  if (!entries) throw new Error("Каталог тестов недоступен. Проверьте соединение и обновите страницу.");
  return { tests: entries.filter((entry) => !isArchiveBankId(entry.id)).map(({ apiId: _apiId, ...entry }) => entry) };
}

function mapLegacyQuestion(q: any): PortalMcQuestion | null {
  const options = Array.isArray(q?.options)
    ? q.options.map((opt: any) => (typeof opt === "string" ? opt : String(opt?.label ?? opt?.text ?? "")))
    : [];
  const answerIndexes = Array.isArray(q?.answer_indexes)
    ? q.answer_indexes.map(Number).filter(Number.isInteger)
    : [];
  const answer = typeof q?.answer === "string" ? q.answer : "";
  const media = Array.isArray(q?.media) && q.media[0]?.url ? mediaUrl(String(q.media[0].url)) || undefined : undefined;
  // `self_check` — вопрос-самопроверка физхимии без эталона (B-109, answer_status).
  const selfCheck = q?.answer_status === "missing" || q?.answer_status === "self_check" || q?.has_answer === false;
  if (selfCheck) {
    return {
      id: q.id,
      text: String(q.text || ""),
      options,
      kind: "choice",
      selfCheck: true,
      note: q.explanation ?? undefined,
      image: media,
    };
  }
  const isText = q?.is_closed === false || q?.type === "short_answer" || q?.type === "open" || options.length === 0;
  if (isText) {
    const textAnswer = answer || (answerIndexes.length ? options[answerIndexes[0]] : "");
    if (!textAnswer) return null;
    return {
      id: q.id,
      text: String(q.text || ""),
      options: [],
      kind: "text",
      answer: textAnswer,
      acceptedAnswers: answer ? [answer] : undefined,
      note: q.explanation ?? undefined,
      image: media,
    };
  }
  if (!answerIndexes.length) return null;
  return {
    id: q.id,
    text: String(q.text || ""),
    options,
    kind: "choice",
    correct: answerIndexes[0],
    answer: answer || options[answerIndexes[0]],
    note: q.explanation ?? undefined,
    image: media,
  };
}

export async function loadMcTest(id: string): Promise<PortalMcTest> {
  const catalog = await loadLegacyMcCatalog();
  if (!catalog) throw new Error("Каталог тестов недоступен. Проверьте соединение и обновите страницу.");
  const entry = catalog.find((item) => item.id === id);
  if (entry) {
    const detail = await fetchTestBank(entry.apiId);
    const rows = Array.isArray(detail?.questions) ? detail.questions : [];
    const questions = rows.map(mapLegacyQuestion).filter(Boolean) as PortalMcQuestion[];
    if (!questions.length) throw new Error(`Тест «${entry.title}» недоступен. Попробуйте обновить страницу.`);
    const test = detail.test || {};
    return {
      id,
      title: String(test.title || entry.title),
      subject: String(test.subject_name || entry.subject),
      subjectId: entry.subjectId,
      course: test.course_number ?? null,
      semester: test.semester ?? null,
      questions,
    };
  }
  // Банка нет в API-каталоге: с MIGRATE-15 W8 архивные банки тоже опубликованы
  // (`portal_mc_test:*`), так что сюда попадает только несуществующий id.
  // Статического файла-запасного пути больше нет (MIGRATE-15, финал).
  throw new Error(`Тест «${id}» не найден.`);
}

/** Архивные билетные банки (questions_by_subject), канонический slug предмета. */
export type PortalTicketItem = {
  id: string;
  text: string;
  answer?: string;
  type?: string;
  topic?: string;
  subject?: string;
  options?: string[];
  /** Есть ли эталон в банке. Приходит с сервера: у студента текст эталона
   *  скрыт до ответа, но факт его наличия нужен, чтобы не писать «без эталона». */
  has_answer?: boolean;
};
export type PortalTicketBank = { subject_slug: string; subject: string; count: number; items: PortalTicketItem[] };

export async function loadTicketBank(slug?: string | null): Promise<PortalTicketBank | null> {
  if (!slug) return null;
  try {
    return await getCollection<PortalTicketBank>(`ticket-bank:${slug}`);
  } catch {
    return null;
  }
}

/** Химия-шпаргалка (sdf): шпаргалка, тесты с пояснениями, билеты. */
export type PortalSdfQuestion = { id: string; text: string; options: string[]; correct: number; explanation: string };
export type PortalSdfTest = { id: string; title: string; questions: PortalSdfQuestion[] };
export type PortalSdfTicket = { id: string; title: string; items: { q: string; solution: string }[] };
export type PortalSdf = {
  subject: string;
  tests: PortalSdfTest[];
  tickets: PortalSdfTicket[];
  cheatHtml: string;
  stats: { tests: number; questions: number; tickets: number; cheatSections: number };
};
export function loadChemSdf() {
  return getCollection<PortalSdf>("portal:chem-sdf");
}

/** Архивные HTML-лекции course/. */
export type PortalLectureSet = {
  subject: string;
  group?: string;
  items: {
    id: string;
    title: string;
    html: string;
    /** Источник конспекта: какой учебник лёг в основу. */
    source?: string;
    /** Предупреждение о качестве (например, автоматическое распознавание PDF). */
    note?: string;
  }[];
};
export function loadLectureSet(
  setId: "bio" | "math" | "chem" | "chem-organic" | "phys" | "latin" | "english" | "history" | "hist",
) {
  return getCollection<PortalLectureSet>(`lecture-set:${setId}`);
}

/** Латинский язык: 100 рецептов (по Чернявскому). */
export type PortalLatinRecipe = { num: number; group: string; isNew: boolean; lines: string[] };
export type PortalLatinRecipes = { subject: string; groups: { id: string; label: string }[]; recipes: PortalLatinRecipe[] };
export function loadLatinRecipes() {
  return getCollection<PortalLatinRecipes>("portal:latin-recipes");
}
