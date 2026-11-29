import { rateLimit } from "./redis";

/**
 * Ограничения на пользовательские загрузки (P-117).
 *
 * До этого `/files/upload` и `/storage/upload` проверяли только размер и тип
 * одного файла: авторизованный пользователь мог бесконечно создавать объекты
 * в storage. Скачивание при этом уже было ограничено (300/сутки).
 */
export const UPLOADS_PER_HOUR = 30;
export const MAX_ACTIVE_FILES = 200;
export const MAX_TOTAL_BYTES = 500 * 1024 * 1024;

export type UploadDenial = { code: string; message: string; status: 429 | 413 };

/**
 * `null` — загрузку можно продолжать. `denial` — готовый ответ клиенту.
 * Ошибку чтения квоты пробрасываем: маршрут отдаст 503, а не позволит обойти
 * лимит молча.
 */
export async function checkUploadAllowance(
  env: any,
  db: any,
  userId: string,
  inboundBytes: number,
): Promise<UploadDenial | null> {
  const limit = await rateLimit(env, `upload:${userId}`, UPLOADS_PER_HOUR, 3600);
  if (!limit.allowed) {
    return {
      code: "RATE_LIMITED",
      message: `Не больше ${UPLOADS_PER_HOUR} загрузок в час. Попробуйте позже.`,
      status: 429,
    };
  }
  const { data, error, count } = await db
    .from("files")
    .select("size_bytes", { count: "exact" })
    .eq("uploaded_by", userId)
    .eq("status", "active")
    .limit(MAX_ACTIVE_FILES);
  if (error) throw error;
  const activeFiles = count ?? (data || []).length;
  if (activeFiles >= MAX_ACTIVE_FILES) {
    return {
      code: "QUOTA_FILES",
      message: `Лимит личных файлов: ${MAX_ACTIVE_FILES}. Удалите ненужные в «Моих файлах».`,
      status: 429,
    };
  }
  const totalBytes = (data || []).reduce(
    (sum: number, row: { size_bytes?: number | string | null }) => sum + Number(row.size_bytes || 0),
    0,
  );
  if (totalBytes + Number(inboundBytes || 0) > MAX_TOTAL_BYTES) {
    return {
      code: "QUOTA_BYTES",
      message: "Закончилось место в личном хранилище (500 МБ). Удалите ненужные файлы.",
      status: 413,
    };
  }
  return null;
}
