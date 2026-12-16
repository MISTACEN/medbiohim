/**
 * У-273 — единый словарь вкладок и одна модель разделов у трёх предметов
 * (физиология, гистология, органическая химия).
 *
 * Словарь и порядок уже объявлены в `subjects-manifest.ts` (MANIFEST_GROUP_ORDER /
 * MANIFEST_GROUP_SUBTABS / MANIFEST_GROUP_LABELS) и в живом
 * `src/components/subjects/tabs-config.ts` (NAV_ORDER / NAV_LABELS); их согласие
 * держит `manifest-tabs.test.tsx`. Этот модуль — тонкий слой «модель разделов
 * предмета»: из манифеста собирает список разделов вкладок для карточки, чтобы
 * экран не собирал его по slug вручную.
 *
 * Ничего не переопределяет: единственный источник — манифест. Если предмет
 * выключает раздел (нет данных) — это делает манифест; порядок один для всех.
 */
import {
  MANIFEST_GROUP_LABELS,
  MANIFEST_GROUP_ORDER,
  MANIFEST_GROUP_SUBTABS,
  subjectManifest,
  type ManifestGroup,
} from "./subjects-manifest";

/** Три предмета, которые приводятся к одной модели разделов. */
export const PRIMARY_SUBJECT_SLUGS = [
  "physiology",
  "histology",
  "chemistry_organic_physical",
] as const;

/** Одна строка единого словаря вкладок: id раздела верхнего уровня и подпись. */
export interface SubjectTabDictionaryEntry {
  id: ManifestGroup;
  label: string;
  subtabs: readonly string[];
}

/** Единый словарь вкладок: один порядок и один набор подразделов у всех. */
export const SUBJECT_TAB_DICTIONARY: readonly SubjectTabDictionaryEntry[] = MANIFEST_GROUP_ORDER.map(
  (id) => ({
    id,
    label: MANIFEST_GROUP_LABELS[id],
    subtabs: [...MANIFEST_GROUP_SUBTABS[id]],
  }),
);

/**
 * Один раздел карточки предмета в единой модели.
 * `subtabs` — подразделы группы: постоянные из словаря + предметные
 * (у химии в «Практике» это `chem`).
 */
export interface SubjectSection {
  id: ManifestGroup;
  label: string;
  subtabs: string[];
}

/**
 * Разделы предмета в едином порядке. Неизвестный слаг получает безопасный
 * минимум из восьми разделов (как `subjectManifest`).
 */
export function subjectSections(slug: string | null | undefined): SubjectSection[] {
  const manifest = subjectManifest(slug);
  const groups = manifest.groups.length ? manifest.groups : [...MANIFEST_GROUP_ORDER];
  return groups.map((group) => {
    const subtabs = [...MANIFEST_GROUP_SUBTABS[group]];
    if (group === "practice") {
      for (const extra of manifest.extraPracticeSubtabs) {
        if (!subtabs.includes(extra)) subtabs.push(extra);
      }
    }
    return { id: group, label: MANIFEST_GROUP_LABELS[group], subtabs };
  });
}

/** Разделы предмета в виде строки «id:label» — для сверки моделей. */
export function sectionSignature(sections: readonly SubjectSection[]): string {
  return sections.map((section) => `${section.id}:${section.label}`).join("|");
}

/**
 * Одна ли модель разделов у перечисленных предметов: порядок и подписи
 * совпадают у всех (подразделы могут отличаться только предметными вставками,
 * поэтому в подпись не входят).
 */
export function sectionsUnified(
  slugs: readonly string[] = PRIMARY_SUBJECT_SLUGS,
): { unified: boolean; signatures: Record<string, string> } {
  const signatures: Record<string, string> = {};
  for (const slug of slugs) signatures[slug] = sectionSignature(subjectSections(slug));
  const values = Object.values(signatures);
  return { unified: values.length > 0 && values.every((value) => value === values[0]), signatures };
}
