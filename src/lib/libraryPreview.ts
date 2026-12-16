/**
 * Предпросмотр документов и презентаций в библиотеке (стр. 88).
 *
 * Карточка файла в библиотеке раньше не говорила, что внутри: откроешь —
 * увидишь. Здесь чистая функция решает по расширению/MIME/размеру, как файл
 * покажется в списке: встроенный просмотр, «нужна конвертация», только
 * скачивание или «слишком большой для встроенного просмотра». Сам рендер
 * остаётся у File Engine (`src/shared/file-engine`) — здесь только решение
 * и подпись карточки, без новой библиотеки просмотра.
 *
 * Модуль без импортов: тот же ответ принимает и компонент-заглушка, и тест.
 */

/** Что карточка предлагает сделать с файлом. */
export type PreviewKind =
  /** Встроенный просмотр (PDF, DOCX, PPTX, XLSX, изображения, текст…). */
  | "inline"
  /** Старый формат: нужен сервер, внутри сайта откроется только как fallback. */
  | "conversion"
  /** Формат не из allowlist — внутри сайта не открываем, только скачивание. */
  | "download_only";

/** Одна строка решения для карточки файла. */
export type PreviewDecision = {
  kind: PreviewKind;
  /** Короткая подпись под файлом: по-человечески, без «MIME application/…». */
  label: string;
  /** true — предпросмотр заблокирован размером, а не форматом. */
  tooLarge: boolean;
};

/** Форматы, которые библиотека умеет показывать сама (allowlist File Engine). */
const INLINE_EXTENSIONS = new Set([
  "pdf", "docx", "pptx", "xlsx", "csv", "tsv", "txt", "log", "md", "markdown",
  "png", "jpg", "jpeg", "gif", "webp", "bmp", "svg",
]);
/** Старые Office-форматы: содержимое посмотреть нельзя, оригинал — можно. */
const CONVERSION_EXTENSIONS = new Set(["doc", "xls", "ppt"]);

const MIME_LABELS: Record<string, string> = {
  "application/pdf": "PDF-документ",
  "application/msword": "Документ Word (старый формат)",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Документ Word",
  "application/vnd.ms-powerpoint": "Презентация PowerPoint (старый формат)",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "Презентация PowerPoint",
  "application/vnd.ms-excel": "Таблица Excel (старый формат)",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Таблица Excel",
};

export function extensionOfName(name: string | null | undefined): string {
  const base = String(name ?? "").trim().split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "";
  return base.slice(dot + 1).toLowerCase();
}

/** Пределы встроенного просмотра — те же числа, что у File Engine (limits.ts). */
export const PREVIEW_INLINE_MAX_BYTES = 80 * 1024 * 1024;
export const PREVIEW_OFFICE_MAX_BYTES = 40 * 1024 * 1024;

/** Подпись формата: по расширению, иначе по MIME, иначе «Файл». */
export function previewFormatLabel(name: string | null | undefined, mime?: string | null): string {
  const ext = extensionOfName(name);
  if (ext) {
    const byExt: Record<string, string> = {
      pdf: "PDF-документ", docx: "Документ Word", doc: "Документ Word (старый формат)",
      pptx: "Презентация PowerPoint", ppt: "Презентация PowerPoint (старый формат)",
      xlsx: "Таблица Excel", xls: "Таблица Excel (старый формат)",
      csv: "Таблица CSV", tsv: "Таблица TSV",
      txt: "Текст", log: "Текст", md: "Markdown", markdown: "Markdown",
      png: "Изображение PNG", jpg: "Изображение JPEG", jpeg: "Изображение JPEG",
      gif: "Изображение GIF", webp: "Изображение WebP", bmp: "Изображение BMP",
      svg: "Изображение SVG", zip: "Архив ZIP", rar: "Архив RAR",
    };
    if (byExt[ext]) return byExt[ext];
  }
  const normalized = String(mime ?? "").split(";")[0].trim().toLowerCase();
  return MIME_LABELS[normalized] ?? "Файл";
}

function familyIsOffice(ext: string, mime: string | null | undefined): boolean {
  if (["doc", "docx", "ppt", "pptx", "xls", "xlsx"].includes(ext)) return true;
  const normalized = String(mime ?? "").split(";")[0].trim().toLowerCase();
  return /^(application\/(msword|vnd\.(ms-|openxmlformats-officedocument\.)))/.test(normalized);
}

/**
 * Решение предпросмотра для карточки. Размер неизвестен (null) — предохранитель
 * размера не применяется, решает только формат.
 */
export function previewDecision(
  name: string | null | undefined,
  mime?: string | null,
  size?: number | null,
): PreviewDecision {
  const ext = extensionOfName(name);
  const normalizedMime = String(mime ?? "").split(";")[0].trim().toLowerCase();

  // MIME может противоречить расширению; расширение для библиотечных файлов
  // надёжнее (файлы из хранилища приходят с честными именами), но при явном
  // запретном MIME (html/exe) предпросмотр не показываем вовсе.
  const dangerousMime = /^(text\/html|application\/x-msdownload|application\/x-executable)/.test(normalizedMime);

  const limit = familyIsOffice(ext, mime) ? PREVIEW_OFFICE_MAX_BYTES : PREVIEW_INLINE_MAX_BYTES;
  const numericSize = Number(size);
  const tooLarge = Number.isFinite(numericSize) && numericSize > 0 && numericSize > limit;

  if (dangerousMime) {
    return { kind: "download_only", label: "Этот тип файла внутри сайта не открывается — доступно скачивание", tooLarge: false };
  }
  if (tooLarge) {
    const mb = Math.round(limit / (1024 * 1024));
    return { kind: "download_only", label: `Больше ${mb} МБ — внутри сайта не откроется, доступно скачивание`, tooLarge: true };
  }
  if (INLINE_EXTENSIONS.has(ext)) {
    return { kind: "inline", label: `${previewFormatLabel(name, mime)} · откроется здесь`, tooLarge: false };
  }
  if (CONVERSION_EXTENSIONS.has(ext)) {
    return { kind: "conversion", label: `${previewFormatLabel(name, mime)} · внутри сайта откроется после конвертации`, tooLarge: false };
  }
  if (normalizedMime && MIME_LABELS[normalizedMime]) {
    return { kind: "conversion", label: `${MIME_LABELS[normalizedMime]} · внутри сайта откроется после конвертации`, tooLarge: false };
  }
  return { kind: "download_only", label: "Формат не распознан — доступно скачивание оригинала", tooLarge: false };
}
