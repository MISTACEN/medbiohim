/**
 * Единая модель предмета (манифест) — У-275 / У-282 / У-283, поддержание
 * У-270 / У-273 / У-274 / У-280 / У-281 / У-284.
 *
 * Чистые данные + типы, без БД и без сети: из одного манифеста собирается
 * вкладки, смысл «Практики», секции и экзамен — вместо ручной сборки по slug
 * в useSubjectPage (У-282 «вместо сборки по slug»). Резолв предмета (выбор
 * строки `subjects` по `is_active` и числу модулей) — только чтение, без
 * изменения БД (У-270).
 *
 * НЕ вторая правда: вкладки генерируются из этого манифеста, а тест
 * «manifest ↔ panels» (src/components/subjects/__tests__/manifest-tabs.test.tsx)
 * сверяет их с живым tabs-config, поэтому расхождение невозможно (У-287).
 */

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

// ── Резолв предмета (У-270): выбор строки по is_active и числу модулей ────────

/** Строка предмета из `public.subjects`; читается, но не изменяется (У-270). */
export interface SubjectRow {
  id?: string;
  slug: string;
  name?: string;
  /** Активна ли запись; дубли одного слага различаются по is_active. */
  is_active: boolean;
  /** Число модулей/разделов — вторичный критерий при нескольких активных. */
  module_count: number;
}

/**
 * Развести три строки слага `chemistry_organic_physical` (У-270): дубли одного
 * слага не создают второй движок, но резолв должен выбрать ПРАВИЛЬную строку,
 * а не первую из трёх. Ключение — канонический слаг (см. canonicalSlug).
 */
export function canonicalSlug(slug: string): string {
  const s = String(slug || "").trim().toLowerCase();
  if (s === "chemistry_organic_physical") return "organic_chemistry";
  if (s === "histology_cytology") return "histology";
  return s;
}

/**
 * Активная строка предмета из дублей одного слага (У-270, только чтение).
 *
 * Порядок приоритета:
 *  1. `is_active === true` (неактивные строки отбрасываются);
 *  2. больше модулей — строка с богаче наполнением;
 *  3. иначе — первая (стабильно).
 *
 * Не меняет БД и не переименовывает строки: выбирает из уже существующих дублей.
 */
export function resolveActiveSubjectRow(rows: readonly SubjectRow[]): SubjectRow | null {
  if (!rows.length) return null;
  const active = rows.filter((row) => row.is_active !== false);
  const pool = active.length ? active : rows;
  return [...pool].sort((a, b) => b.module_count - a.module_count)[0] ?? null;
}

/**
 * Разведение дублей: сгруппировать строки по каноническому слагу и для каждой
 * группы вернуть только активную (resolveActiveSubjectRow). Так три строки
 * `chemistry_organic_physical` становятся одним предметом с одной строкой.
 */
export function splitSubjectRowsByCanonical(rows: readonly SubjectRow[]): SubjectRow[] {
  const byCanonical = new Map<string, SubjectRow[]>();
  for (const row of rows) {
    const key = canonicalSlug(row.slug);
    const list = byCanonical.get(key);
    if (list) list.push(row);
    else byCanonical.set(key, [row]);
  }
  const resolved: SubjectRow[] = [];
  for (const group of byCanonical.values()) {
    const picked = resolveActiveSubjectRow(group);
    if (picked) resolved.push(picked);
  }
  return resolved;
}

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

// ── Состояние предмета (У-280 / У-281) ────────────────────────────────────────

/** Статус секции: одна из четырёх вместо двух волн загрузки (У-280). */
export type SectionStatus = "ok" | "loading" | "error" | "empty";

/** Одна независимая секция снапшота (У-280). */
export interface SectionState {
  id: ManifestGroup | string;
  status: SectionStatus;
  error?: string;
  count?: number;
}

/**
 * ResourceErrors — часть снапшота, а не отдельный словарь (У-281). Ключ —
 * секция/ресурс, значение — человекочитаемое сообщение.
 */
export type ResourceErrors = Record<string, string>;

/** Единый снапшот предмета: независимые секции + resourceErrors (У-280/У-281). */
export interface SubjectSnapshot {
  subjectId: string;
  slug: string;
  sections: Record<string, SectionState>;
  resourceErrors: ResourceErrors;
}

/** Начальный (пустой) снапшот при смене subjectId (У-281: сброс состояния). */
export function emptySubjectSnapshot(subjectId: string, slug: string): SubjectSnapshot {
  return {
    subjectId,
    slug,
    sections: {},
    resourceErrors: {},
  };
}

/**
 * Сброс состояния при смене subjectId (У-281): новый снапшот с теми же
 * секциями «loading», но чистыми ошибками — старый предмет не «протекать» в
 * новый.
 */
export function resetSnapshotOnSubjectChange(
  current: SubjectSnapshot,
  nextSubjectId: string,
  nextSlug: string,
): SubjectSnapshot {
  return {
    subjectId: nextSubjectId,
    slug: nextSlug,
    sections: Object.fromEntries(
      Object.values(current.sections).map((section) => [
        section.id,
        { ...section, status: "loading", error: undefined, count: undefined },
      ]),
    ),
    resourceErrors: {},
  };
}

/** Ставить секции в снапшот (ок/ошибка/пусто) — часть снапшота (У-281). */
export function upsertSection(
  snapshot: SubjectSnapshot,
  id: string,
  next: SectionState,
): SubjectSnapshot {
  return { ...snapshot, sections: { ...snapshot.sections, [id]: next } };
}

// ── Пустой раздел и кнопка скачивания (У-279) ─────────────────────────────────

/**
 * Пустой раздел (0 записей) не показывать активной кнопкой (У-279): кнопка
 * скачивания скрыта или объясняет причину. Возвращает true, только если есть
 * что показывать.
 */
export function sectionHasContent(section: SectionState): boolean {
  return section.status === "ok" && (section.count ?? 0) > 0;
}

/**
 * Кнопка скачивания доступна только при наличии контента (У-279): иначе она
 * либо скрыта, либо объясняет причину.
 */
export function downloadButtonVisible(section: SectionState): boolean {
  return sectionHasContent(section);
}
