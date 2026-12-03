/**
 * Привязка источника и превью к строкам материалов.
 *
 * Модуль намеренно без импортов: `attachSource` не ходит ни в Supabase
 * service-role, ни в Blob — ей передают уже готовый клиент и строки. Поэтому
 * контракт списка (`content_preview`, `download_url`) проверяется обычным
 * node --test без поднятия Worker'а.
 */

/** Лимит превью в списке: полный OCR-текст (до 82 534 символов) в списке не нужен. */
export const MATERIAL_PREVIEW_LIMIT = 240;

/** Превью распознанного текста: без разметки, по границе слова. */
export function previewFromHtml(html: unknown, limit = MATERIAL_PREVIEW_LIMIT): string | null {
  const text = String(html ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > limit * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * `options.list` — ответ для списка: у материала с файлом полный `content_html`
 * не отдаётся (только `content_preview`), иначе 500 карточек по 80 тысяч
 * символов ехали в браузер и оставались в DOM под `line-clamp` (B-208).
 */
export async function attachSource(db: any, rows: any[], options: { list?: boolean } = {}) {
  const keys = [...new Set(rows.map((row) => String(row.source_key || "")).filter(Boolean))];
  const sourcesById = new Map<string, any>();
  if (keys.length) {
    const { data, error } = await db
      .from("content_sources")
      .select("id,title,source_path,mime_type,original_format,source_archive,note,file_id")
      .in("id", keys);
    if (!error) for (const source of data || []) sourcesById.set(String(source.id), source);
  }
  return rows.map((row) => {
    const subject = Array.isArray(row.subjects) ? row.subjects[0] : row.subjects;
    const file = Array.isArray(row.files) ? row.files[0] : row.files;
    const source = sourcesById.get(String(row.source_key || ""));
    const fileId = String(file?.id || source?.file_id || row.file_id || "") || null;
    const fileName = String(file?.original_name || source?.title || "").trim() || null;
    // Оригинал отдаёт тот же авторизованный маршрут, что и читалка. Раньше
    // `download_url` был жёстко null, поэтому ссылки на .docx не было вовсе
    // (B-212), а внутренний путь приходилось печатать текстом (B-122).
    const downloadUrl = fileId || row.external_url ? `/api/v1/materials/${row.id}/file` : null;
    const preview = previewFromHtml(row.content_html);
    const item: any = {
      ...row,
      subjects: subject || null,
      files: file || null,
      content_preview: preview,
      source: source
        ? {
            id: source.id,
            title: source.title,
            name: fileName,
            file_name: fileName,
            source_path: source.source_path,
            mime_type: source.mime_type || file?.mime_type || null,
            size: file?.size_bytes ?? null,
            original_format: source.original_format,
            source_archive: source.source_archive,
            note: source.note,
            file_id: source.file_id || row.file_id || file?.id || null,
            download_url: downloadUrl,
          }
        : file || fileName
          ? {
              id: file?.id || fileId,
              title: fileName,
              name: fileName,
              file_name: fileName,
              source_path: file?.object_key || (source ? source.source_path : null),
              mime_type: file?.mime_type || source?.mime_type || null,
              size: file?.size_bytes ?? null,
              file_id: file?.id || fileId,
              download_url: downloadUrl,
            }
          : null,
    };
    // В списке у материала с файлом полный текст не нужен — его читает читалка.
    if (options.list && downloadUrl) item.content_html = null;
    return item;
  });
}

