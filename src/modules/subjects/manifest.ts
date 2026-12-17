/**
 * Манифест предмета (У-275 / У-277; поддержание У-273 / У-274 / У-282 / У-283).
 *
 * Чистые данные + типы, без БД и без сети: из одного манифеста собираются
 * вкладки, смысл «Практики», секции и экзамен. Модуль `subjects` — публичная
 * поверхность `@/modules/subjects`; старый путь `@/lib/subjects-manifest`
 * остался совместимым ре-экспортом.
 *
 * НЕ вторая правда: вкладки генерируются из этого манифеста, а тест
 * «manifest ↔ panels» (src/components/subjects/__tests__/manifest-tabs.test.tsx)
 * сверяет их с живым tabs-config, поэтому расхождение невозможно (У-287).
 */
import { canonicalSlug } from "./resolve.ts";

// ── Единый словарь вкладок (У-273) ──────────────────────────────────────────
//
// Один порядок и один набор разделов у всех трёх предметов. Конкретный предмет
// может лишь ВЫКЛЮЧИТЬ раздел (нет данных) — но не переставить. Это то же, что
// уже зафиксировано в tabs-config (NAV_ORDER / navIdsFor, B-169); тест
// manifest ↔ panels держит их в согласии.

/** Восемь верхних разделов страницы предмета — один порядок для всех. */
export const MANIFEST_GROUP_ORDER = [
  "plan",
  "lessons",
  "tests",
  "materials",
  "practice",
  "portal",
  "attestations",
  "progress",
] as const;
export type ManifestGroup = (typeof MANIFEST_GROUP_ORDER)[number];

/** Подразделы группы: один набор и один порядок у всех предметов. */
export const MANIFEST_GROUP_SUBTABS: Record<ManifestGroup, string[]> = {
  plan: ["plan"],
  lessons: ["lessons"],
  tests: ["tests", "practice"],
  materials: ["lectures", "materials"],
  practice: ["trainers", "labs"],
  portal: ["portal"],
  attestations: ["attestations"],
  progress: ["progress"],
};

/** Подпись группы. «Практика» называет своё содержимое (B-168). */
export const MANIFEST_GROUP_LABELS: Record<ManifestGroup, string> = {
  plan: "План",
  lessons: "Занятия",
  tests: "Тесты",
  materials: "Материалы",
  practice: "Практика",
  portal: "Платформы",
  attestations: "Аттестации",
  progress: "Прогресс",
};

// ── Манифест предмета (У-275 / У-282 / У-283) ───────────────────────────────

/**
 * Тип «Практики». «Практика» — один экран (У-274): общая рамка (заголовок,
 * режимы, фильтры, старт) одинакова, наполнение приходит данными по `kind`.
 * Точный набор режимов/фильтров по предмету — решение владельца (У-274/У-277),
 * поэтому в манифесте зафиксирован только общий каркас и `kind`, а не выдуманные
 * списки.
 */
export type PracticeKind = "trainer" | "question_bank" | "chemistry" | "none";

/** Общая рамка «Практики»: одинакова у всех, наполнение — по `kind`. */
export interface PracticeFrame {
  /** Заголовок экрана — общий (название группы «Практика»). */
  header: string;
  /** Переключатели режимов внутри экрана (общие, наполнение по данным). */
  modes: string[];
  /** Фильтры (общие, наполнение по данным). */
  filters: string[];
  /** Кнопка старта — общий каркас, не зависит от `kind`. */
  start: boolean;
}

/** Признаки предмета, вынесенные в манифест (У-283: { lessons, colloquium }). */
export interface SubjectFeatures {
  /** Ведутся ли практические занятия (только у физиологии — см. navEnabled). */
  lessons: boolean;
  /** Есть ли у предмета данные коллоквиума (только у физиологии). */
  colloquium: boolean;
}

/** Источник учебного плана предмета (У-282: `plan.source`). */
export type PlanSource = "api_weeks" | "static" | "none";

/** Экзамен / коллоквиум (У-275: `exam.colloquium`). */
export interface SubjectExam {
  colloquium: boolean;
}

/** Один предмет целиком: вкладки, тип практики, секции, экзамен, признаки. */
export interface SubjectManifest {
  slug: string;
  name: string;
  /** Канонический слаг после разведения дублей (У-270). */
  canonicalSlug: string;
  /** Какие из восьми групп есть у предмета (обычно все — B-169). */
  groups: ManifestGroup[];
  practice: {
    kind: PracticeKind;
    /** Подпись группы «Практика» (B-168): «Практикум»/«База вопросов». */
    label: string;
    frame: PracticeFrame;
  };
  exam: SubjectExam;
  plan: { source: PlanSource };
  features: SubjectFeatures;
  /** Подразделы, специфичные для предмета внутри группы «Практика». */
  extraPracticeSubtabs: string[];
}

/** Общая рамка «Практики»: одна для всех, наполнение приходит данными. */
const COMMON_PRACTICE_FRAME: PracticeFrame = {
  header: "Практика",
  modes: [],
  filters: [],
  start: true,
};

function practiceLabel(kind: PracticeKind): string {
  // B-168: «Практика» — одно название для двух продуктов. У гистологии это
  // тренажёр по препаратам (Практикум), у остальных — база вопросов.
  return kind === "trainer" ? "Практикум" : "База вопросов";
}

// ── Манифесты реальных дисциплин ──────────────────────────────────────────────
//
// Состав взят из живой базы `public.subjects` и из живого tabs-config, чтобы
// манифест не стал второй правдой. Три «главных» предмета (физ. / гист. /
// орг.-физ. химия) — те, что собираются по-разному и должны стать одинаковыми.

export const SUBJECT_MANIFESTS: Record<string, SubjectManifest> = {
  physiology: {
    slug: "physiology",
    name: "Физиология",
    canonicalSlug: "physiology",
    groups: [...MANIFEST_GROUP_ORDER],
    practice: { kind: "question_bank", label: practiceLabel("question_bank"), frame: COMMON_PRACTICE_FRAME },
    exam: { colloquium: true },
    plan: { source: "api_weeks" },
    features: { lessons: true, colloquium: true },
    extraPracticeSubtabs: [],
  },
  histology: {
    slug: "histology",
    name: "Гистология, цитология",
    canonicalSlug: "histology",
    groups: [...MANIFEST_GROUP_ORDER],
    practice: { kind: "trainer", label: practiceLabel("trainer"), frame: COMMON_PRACTICE_FRAME },
    exam: { colloquium: false },
    plan: { source: "api_weeks" },
    features: { lessons: false, colloquium: false },
    extraPracticeSubtabs: [],
  },
  chemistry_organic_physical: {
    slug: "chemistry_organic_physical",
    name: "Органическая и физическая химия",
    canonicalSlug: "organic_chemistry",
    groups: [...MANIFEST_GROUP_ORDER],
    practice: { kind: "chemistry", label: practiceLabel("question_bank"), frame: COMMON_PRACTICE_FRAME },
    exam: { colloquium: false },
    plan: { source: "api_weeks" },
    features: { lessons: false, colloquium: false },
    // Химия — один вход на все её разделы (ядро, элементы, реакции, растворы,
    // лаборатория, растворимость) — это отдельная вкладка «Химия» внутри группы.
    extraPracticeSubtabs: ["chem"],
  },
  inorganic_chemistry: {
    slug: "inorganic_chemistry",
    name: "Неорганическая химия",
    canonicalSlug: "inorganic_chemistry",
    groups: [...MANIFEST_GROUP_ORDER],
    practice: { kind: "question_bank", label: practiceLabel("question_bank"), frame: COMMON_PRACTICE_FRAME },
    exam: { colloquium: false },
    plan: { source: "api_weeks" },
    features: { lessons: false, colloquium: false },
    extraPracticeSubtabs: [],
  },
  biology: {
    slug: "biology",
    name: "Биология",
    canonicalSlug: "biology",
    groups: [...MANIFEST_GROUP_ORDER],
    practice: { kind: "question_bank", label: practiceLabel("question_bank"), frame: COMMON_PRACTICE_FRAME },
    exam: { colloquium: false },
    plan: { source: "api_weeks" },
    features: { lessons: false, colloquium: false },
    extraPracticeSubtabs: [],
  },
};

// ── Манифест: доступ по слагу ────────────────────────────────────────────────

/** Манифест по слагу (каноническому или исходному); неизвестный — безопасный. */
export function subjectManifest(slug: string | null | undefined): SubjectManifest {
  const raw = String(slug ?? "").trim().toLowerCase();
  const key = canonicalSlug(raw);
  // Прямой по сырому слагу → по каноническому → по алиасу (обе стороны:
  // chemistry_organic_physical ↔ organic_chemistry).
  let found = SUBJECT_MANIFESTS[raw] ?? SUBJECT_MANIFESTS[key];
  if (!found) {
    for (const manifest of Object.values(SUBJECT_MANIFESTS)) {
      if (
        manifest.slug === raw ||
        manifest.canonicalSlug === key ||
        manifest.canonicalSlug === raw ||
        manifest.slug === key
      ) {
        found = manifest;
        break;
      }
    }
  }
  if (found) return found;
  // Безопасный минимум: общие вкладки, без предметных инструментов.
  return {
    slug: raw || "unknown",
    name: raw || "Предмет",
    canonicalSlug: key,
    groups: [...MANIFEST_GROUP_ORDER],
    practice: { kind: "none", label: "Практика", frame: COMMON_PRACTICE_FRAME },
    exam: { colloquium: false },
    plan: { source: "none" },
    features: { lessons: false, colloquium: false },
    extraPracticeSubtabs: [],
  };
}

// ── COLLOQUIUM_SUBJECTS как генерируемый индекс (У-284) ───────────────────────

/**
 * Предметы с коллоквиумом — индекс, сгенерированный из манифестов (У-284),
 * а не отдельный ручной список. В панелях предмета не должно быть `slug ===`.
 */
export function colloquiumSubjectsFromManifest(): string[] {
  return Object.values(SUBJECT_MANIFESTS)
    .filter((manifest) => manifest.features.colloquium || manifest.exam.colloquium)
    .map((manifest) => manifest.canonicalSlug)
    .sort();
}

/** Есть ли у предмета коллоквиум — по манифесту (У-284). */
export function subjectHasColloquium(slug: string | null | undefined): boolean {
  return subjectManifest(slug).features.colloquium;
}

// ── У-277: единый набор вкладок и смысл «Практики» ───────────────────────────

/** Одна вкладка (раздел верхнего уровня) в едином наборе. */
export interface SubjectTab {
  id: ManifestGroup;
  label: string;
  subtabs: string[];
}

/**
 * Единый набор вкладок предмета: один порядок и один состав у всех трёх
 * предметов (B-169). Предметная вставка может добавить подраздел внутри
 * «Практики» (у химии — `chem`), но не меняет набор верхних вкладок.
 */
export function subjectTabs(slug: string | null | undefined): SubjectTab[] {
  const manifest = subjectManifest(slug);
  const groups = manifest.groups.length ? manifest.groups : [...MANIFEST_GROUP_ORDER];
  return groups.map((id) => {
    const subtabs = [...MANIFEST_GROUP_SUBTABS[id]];
    if (id === "practice") {
      for (const extra of manifest.extraPracticeSubtabs) {
        if (!subtabs.includes(extra)) subtabs.push(extra);
      }
    }
    return { id, label: MANIFEST_GROUP_LABELS[id], subtabs };
  });
}

/** Подпись вкладки: «Практика» называет своё содержимое (B-168), остальные — словарь. */
export function subjectTabLabel(slug: string | null | undefined, id: ManifestGroup): string {
  return id === "practice" ? subjectManifest(slug).practice.label : MANIFEST_GROUP_LABELS[id];
}

/** Смысл «Практики» (У-277): что это за экран и куда ведёт вход. */
export interface PracticeMeaning {
  kind: PracticeKind;
  /** Подпись вкладки: «Практикум» или «База вопросов» (B-168). */
  label: string;
  /** Одно предложение смысла — общее для всех предметов с этим `kind`. */
  purpose: string;
  /** Вход в единый экран «Практика» (реальный маршрут приложения). */
  entry: string;
}

const PRACTICE_PURPOSE: Record<PracticeKind, string> = {
  trainer: "Тренажёр по препаратам: микропрепараты, атлас и разбор ошибок в одном экране.",
  question_bank: "База вопросов с эталонами ответов по темам предмета.",
  chemistry: "Химия одним входом: структуры, реакции, растворы, лаборатория, практика и элементы.",
  none: "Практика по этому предмету пока не подключена.",
};

/** Смысл «Практики» по типу из манифеста: один `kind` — один смысл у всех. */
export function practiceMeaning(slug: string | null | undefined): PracticeMeaning {
  const manifest = subjectManifest(slug);
  const kind = manifest.practice.kind;
  const entry =
    kind === "trainer"
      ? `/trainers/feed/${manifest.slug}`
      : kind === "question_bank"
        ? "/practice"
        : kind === "chemistry"
          ? "/chemistry"
          : "";
  return { kind, label: manifest.practice.label, purpose: PRACTICE_PURPOSE[kind], entry };
}

/** Один ли набор вкладок у перечисленных предметов (порядок id). */
export function tabsUnified(
  slugs: readonly string[],
): { unified: boolean; signatures: Record<string, string> } {
  const signatures: Record<string, string> = {};
  for (const slug of slugs) signatures[slug] = subjectTabs(slug).map((tab) => tab.id).join(",");
  const values = Object.values(signatures);
  return { unified: values.length > 0 && values.every((value) => value === values[0]), signatures };
}
