/**
 * Состояние предмета (У-280 / У-281 / У-279) — вынесено из манифеста
 * (У-275), чтобы `manifest.ts` оставался в бюджете файла модуля.
 *
 * Чистые функции без БД и сети: снапшот секций одной карточки предмета и
 * правило «пустой раздел — не активная кнопка скачивания».
 */
import type { ManifestGroup } from "./manifest.ts";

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
