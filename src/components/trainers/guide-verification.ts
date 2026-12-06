/**
 * Ф3-07: источник и статус проверки методички.
 *
 * `preparation_guides.sources` заполнен, но панель его не показывала — студент
 * не видел, откуда взят текст и проверен ли он. Статус выводится из данных, а
 * не «по умолчанию верю»: «проверено» ставится только при явной отметке
 * (`verified: true` или `status: «проверено»`), иначе — «требует сверки».
 * Нет источников — так и написано: «источник не указан».
 *
 * Чистые функции: проверяются без React
 * (`__tests__/guide-verification.test.tsx`).
 */

export type GuideSourceLike = {
  type?: string;
  id?: string;
  manual?: string;
  title?: string;
  text?: string;
  note?: string;
  page?: number | string;
  url?: string;
  file_id?: string;
  verified?: boolean;
  status?: string;
};

export type GuideSourceLine = {
  /** Короткая подпись: «лекция · lec-hist-embryology» или «методичка с. 12». */
  label: string;
  /** Ссылка, если в источнике есть адрес. */
  href?: string;
};

/** Явная отметка «сверено»: слово в `status` или флаг `verified`. */
const VERIFIED_WORDS = new Set(["проверено", "проверен", "сверено", "verified", "ok"]);

function textOf(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function typeLabel(type: string): string {
  const map: Record<string, string> = {
    lecture: "лекция",
    note: "заметка",
    manual: "методичка",
    textbook: "учебник",
    atlas: "атлас",
    file: "файл",
    page: "страница",
  };
  return map[type.toLowerCase()] || type;
}

/**
 * Строки блока «Источник». Понимает и сид (`type/id/note`), и тип клиента
 * (`manual/page/file_id`), и простую строку — данные в БД уже разные.
 */
export function guideSourceLines(sources: unknown): GuideSourceLine[] {
  if (!Array.isArray(sources)) return [];
  const lines: GuideSourceLine[] = [];
  for (const raw of sources) {
    if (typeof raw === "string") {
      const value = textOf(raw);
      if (value) lines.push({ label: value });
      continue;
    }
    if (!raw || typeof raw !== "object") continue;
    const source = raw as GuideSourceLike;
    const parts: string[] = [];
    const type = textOf(source.type);
    if (type) parts.push(typeLabel(type));
    const manual = textOf(source.manual) || textOf(source.title);
    // Поле `manual` — уже методичка, даже если тип не указан.
    if (!type && manual) parts.push("методичка");
    if (manual) parts.push(manual);
    const id = textOf(source.id) || textOf(source.file_id);
    if (id && id !== manual) parts.push(id);
    const note = textOf(source.note) || textOf(source.text);
    if (note) parts.push(note);
    const page = textOf(source.page);
    if (page) parts.push(`с. ${page}`);
    if (!parts.length) continue;
    const href = /^https?:\/\//i.test(textOf(source.url)) ? textOf(source.url) : undefined;
    lines.push({ label: parts.join(" · "), href });
  }
  return lines;
}

export type GuideVerificationState = "verified" | "needs_review" | "no_source";

export type GuideVerification = {
  state: GuideVerificationState;
  /** Подпись плашки. */
  label: string;
  /** Одна строка пояснения — почему такой статус. */
  hint: string;
};

/** Статус проверки: «проверено» — только по явной отметке в данных. */
export function guideVerification(guide: {
  sources?: unknown;
  plan_status?: string | null;
}): GuideVerification {
  const lines = guideSourceLines(guide.sources);
  const status = textOf(guide.plan_status).toLowerCase();
  const marked = Array.isArray(guide.sources)
    ? guide.sources.some(
        (raw) =>
          raw && typeof raw === "object" && (raw as GuideSourceLike).verified === true,
      ) ||
      guide.sources.some(
        (raw) =>
          raw &&
          typeof raw === "object" &&
          VERIFIED_WORDS.has(textOf((raw as GuideSourceLike).status).toLowerCase()),
      )
    : false;
  const verified = marked || VERIFIED_WORDS.has(status);

  if (!lines.length) {
    return {
      state: "no_source",
      label: "источник не указан",
      hint: "У методички нет записи об источнике: сверять не с чем, эталоном она не считается.",
    };
  }
  if (verified) {
    return {
      state: "verified",
      label: "проверено",
      hint: "Источник указан и помечен как сверенный с методичкой кафедры.",
    };
  }
  return {
    state: "needs_review",
    label: "требует сверки",
    hint: "Источник указан, но отметки о сверке нет — текст не считается эталоном.",
  };
}
