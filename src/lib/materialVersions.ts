/**
 * Версии материалов библиотеки (стр. 90) и история изменений (стр. 91).
 *
 * Для вопросов банка версии уже есть (`src/shared/questions/question-versions.ts`,
 * журнал content_versions). Для материалов библиотеки версии считаются на
 * клиенте из списка снимков: у мастерской свои версии (workshop_item_versions),
 * у личных файлов правки локальны. Здесь — чистая функция без импортов:
 *  - нормализация сырого списка снимков в версии с номером и датой;
 *  - человекочитаемый diff «версия → версия» по одному и тому же набору полей.
 *
 * Правила:
 *  - снимок без даты — всё равно версия: нумерация не должна зависеть от того,
 *    что клиент не знает время правки;
 *  - одинаковые соседние снимки схлопываются: повторное «сохранил без правки»
 *    не создаёт фиктивную версию в истории;
 *  - diff показывает только изменившиеся поля, направление «было → стало».
 */

/** Поля материала, которые образуют версию. */
export const MATERIAL_VERSION_FIELDS = [
  "title",
  "summary",
  "kind",
  "tags",
  "subject",
  "topic",
  "notes",
  "files",
] as const;

export type MaterialVersionField = (typeof MATERIAL_VERSION_FIELDS)[number];

export type MaterialSnapshot = Partial<Record<MaterialVersionField, unknown>>;

/** Одна версия в списке истории. */
export type MaterialVersionEntry = {
  /** Номер по порядку: 1 — самая первая сохранившаяся правка. */
  versionNo: number;
  /** ISO-момент правки; null — время неизвестно. */
  savedAt: string | null;
  /** Причина правки, если автор её указал. */
  note: string | null;
  snapshot: MaterialSnapshot;
};

/** Одно изменённое поле: было (в версии) → стало (в следующем состоянии). */
export type MaterialDiffRow = {
  field: MaterialVersionField;
  label: string;
  before: string;
  after: string;
};

export const MATERIAL_FIELD_LABEL: Record<MaterialVersionField, string> = {
  title: "Название",
  summary: "Описание",
  kind: "Вид материала",
  tags: "Метки",
  subject: "Предмет",
  topic: "Тема",
  notes: "Заметки",
  files: "Файлы",
};

/** Длинный текст в diff не превращает строку истории в километр. */
export const MATERIAL_DIFF_TEXT_LIMIT = 300;

function has(source: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(source, key);
}

/** Канонический снимок: отсутствующие поля получают ровные значения, чтобы
 * «ключа нет» и null не выглядели как различие. */
export function snapshotMaterial(row: Record<string, unknown> | null | undefined): MaterialSnapshot {
  const source = (row || {}) as Record<string, unknown>;
  const out: MaterialSnapshot = {};
  for (const field of MATERIAL_VERSION_FIELDS) {
    const raw = has(source, field) ? source[field] : undefined;
    if (field === "tags" || field === "files") {
      out[field] = Array.isArray(raw) ? raw : [];
    } else {
      out[field] = raw === undefined ? null : raw;
    }
  }
  return out;
}

/** Стабильная сериализация значения — порядок ключей jsonb не гарантирован. */
export function stableMaterialValue(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (Array.isArray(value)) return "[" + value.map(stableMaterialValue).join(",") + "]";
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).sort().map((key) => JSON.stringify(key) + ":" + stableMaterialValue(record[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function shortText(value: string, limit = MATERIAL_DIFF_TEXT_LIMIT): string {
  return value.length > limit ? `${value.slice(0, limit)}…` : value;
}

function valueToText(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) {
    if (!value.length) return "—";
    return value
      .map((entry) => {
        if (entry && typeof entry === "object") {
          const record = entry as Record<string, unknown>;
          return String(record.name ?? record.label ?? record.title ?? JSON.stringify(record));
        }
        return String(entry);
      })
      .join(", ");
  }
  if (typeof value === "object") {
    const keys = Object.keys(value as Record<string, unknown>);
    return keys.length ? keys.join(", ") : "—";
  }
  return String(value);
}

/** Человекочитаемое значение поля материала — для diff и истории. */
export function materialFieldText(field: MaterialVersionField, value: unknown): string {
  return shortText(valueToText(value));
}

/** Что изменилось между двумя снимками: только отличающиеся поля. */
export function diffMaterialSnapshots(
  before: MaterialSnapshot | null | undefined,
  after: MaterialSnapshot | null | undefined,
): MaterialDiffRow[] {
  const left: MaterialSnapshot = before ?? {};
  const right: MaterialSnapshot = after ?? {};
  const rows: MaterialDiffRow[] = [];
  for (const field of MATERIAL_VERSION_FIELDS) {
    if (stableMaterialValue(left[field]) === stableMaterialValue(right[field])) continue;
    rows.push({
      field,
      label: MATERIAL_FIELD_LABEL[field],
      before: materialFieldText(field, left[field]),
      after: materialFieldText(field, right[field]),
    });
  }
  return rows;
}

/**
 * Сырой список снимков (как их вернул сервер или localStorage) → версии.
 *  - порядок входа = хронология; нумерация присваивается по порядку;
 *  - снимок, полностью совпадающий с предыдущим, схлопывается в предыдущий
 *    (если у нового нет своей причины правки — тогда он становится записью
 *    с той же датой, но отдельным note);
 *  - битые записи (не объекты) пропускаются.
 */
export function materialVersions(
  raws: readonly unknown[],
  current?: MaterialSnapshot | null,
): MaterialVersionEntry[] {
  const versions: MaterialVersionEntry[] = [];
  for (const raw of raws) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const record = raw as Record<string, unknown>;
    const snapshot = snapshotMaterial((record.snapshot && typeof record.snapshot === "object" ? record.snapshot : record) as Record<string, unknown>);
    const savedAtRaw = record.savedAt ?? record.created_at ?? record.createdAt ?? null;
    const savedAt = typeof savedAtRaw === "string" && savedAtRaw ? savedAtRaw : null;
    const noteRaw = record.note ?? record.change_note ?? null;
    const note = noteRaw ? String(noteRaw).slice(0, 300) : null;

    const previous = versions[versions.length - 1];
    if (previous && stableMaterialValue(previous.snapshot) === stableMaterialValue(snapshot)) {
      // Без правки: новая запись нужна, только если автор назвал причину.
      if (note && note !== previous.note) {
        versions.push({ versionNo: versions.length + 1, savedAt, note, snapshot });
      }
      continue;
    }
    versions.push({ versionNo: versions.length + 1, savedAt, note, snapshot });
  }

  // Текущее состояние ещё не сохранённое как версия — показываем как «сейчас»
  // вызывающему через diff, здесь его в список не добавляем.
  void current;
  return versions;
}

/**
 * Готовый список истории: к каждой версии — diff «эта версия → следующее
 * состояние» (для последней — текущий снимок, если он передан).
 */
export function materialHistory(
  raws: readonly unknown[],
  currentSnapshot?: MaterialSnapshot | null,
): Array<MaterialVersionEntry & { changes: MaterialDiffRow[] }> {
  const versions = materialVersions(raws);
  return versions.map((version, index) => {
    const nextState = index + 1 < versions.length ? versions[index + 1].snapshot : (currentSnapshot ?? null);
    return { ...version, changes: nextState ? diffMaterialSnapshots(version.snapshot, nextState) : [] };
  });
}
