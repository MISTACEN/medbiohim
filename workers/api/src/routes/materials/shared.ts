import type { Env } from "../../env";
import { createServiceClient } from "../../lib/supabase";
import { BlobError, Bucket } from "@upstash/blob";

// Контракт списка материалов (превью и ссылка на оригинал) — в отдельном
// модуле без импортов, чтобы он был проверяем тестами.
export { attachSource, previewFromHtml, MATERIAL_PREVIEW_LIMIT } from "./attach";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function getBlobBucket(env: Env): Bucket | null {
  const token = env.UPSTASH_BLOB_TOKEN?.trim();
  return token ? new Bucket({ token, enableTelemetry: false, cache: "no-store" }) : null;
}

export function safeObjectKey(value: unknown): string {
  const key = String(value || "").trim().replace(/\\/g, "/");
  if (!key || key.length > 1024 || key.startsWith("/") || /[?#\u0000-\u001f]/.test(key)) return "";
  const parts = key.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return "";
  return key;
}

export function cleanLegacyPath(value: string): string {
  return String(value || "")
    .trim()
    .replace(/^\/+/, "")
    .replace(/^content\/histology\//, "")
    .replace(/^histology\//, "");
}

export function withHistologyPrefixes(relativeOrAbsolute: string): string[] {
  const keys: string[] = [];
  const add = (v: string) => {
    const k = safeObjectKey(v);
    if (k && !keys.includes(k)) keys.push(k);
  };
  const raw = String(relativeOrAbsolute || "").trim().replace(/^\/+/, "");
  if (!raw) return keys;
  add(raw);
  const stripped = cleanLegacyPath(raw);
  if (stripped) {
    add(stripped);
    add("histology/" + stripped);
    add("content/histology/" + stripped);
  }
  return keys;
}

/** Port of artifacts materialSourceCandidateKeys — zip schemes, photos, electronogram docx, textbooks. */
export function materialSourceCandidateKeys(sourcePath = "", fileObjectKey: string | null = null): string[] {
  const keys: string[] = [];
  const add = (v: string) => {
    for (const k of withHistologyPrefixes(v)) {
      if (!keys.includes(k)) keys.push(k);
    }
  };
  if (fileObjectKey) add(fileObjectKey);
  const path = String(sourcePath || "").trim().replace(/\\/g, "/");
  if (!path) return keys;
  const leaf = path.split("/").pop() || "";
  add(path);
  if (path.startsWith("photos/")) {
    add(path.slice("photos/".length));
    for (const folder of [
      "5_Фотографии препаратов/стом. гистология/",
      "5_Фотографии препаратов/цитология, эмбриология и общая гистология/",
      "5_Фотографии препаратов/частная гистология/",
    ]) {
      add(folder + leaf);
    }
  }
  if (path.startsWith("content/histology/") || path.startsWith("histology/")) {
    add(cleanLegacyPath(path));
  }
  if (path.startsWith("electronograms/docx/") || path.startsWith("1_Экзаменационные электронограммы_")) {
    add("electronograms/docx/" + leaf);
  }
  if (
    path &&
    !path.startsWith("source-materials/") &&
    !path.startsWith("electronograms/") &&
    !path.startsWith("em/") &&
    !path.startsWith("5_Фотографии препаратов/") &&
    !path.startsWith("photos/") &&
    !path.startsWith("histology/") &&
    !path.startsWith("content/histology/") &&
    !path.startsWith("1_Экзаменационные электронограммы_")
  ) {
    add("source-materials/" + path);
    add("histology/source-materials/" + path);
    add("content/histology/source-materials/" + path);
  }
  return keys;
}

export async function readMaterial(db: any, id: string) {
  return db
    .from("materials")
    .select(
      "id,subject_id,module_id,topic_id,type,title,file_id,external_url,content_html,order_index,is_published,created_at,updated_at,source_key,subjects(name,slug,course_number,semester,specialty_slug),files(id,original_name,mime_type,size_bytes,object_key,visibility,status,storage_provider,processing_status)",
    )
    .eq("id", id)
    .eq("is_published", true)
    .maybeSingle();
}

export async function resolveSourceMeta(db: any, env: Env, sourceKey: string | null | undefined) {
  const key = String(sourceKey || "").trim();
  if (!key) return { sourcePath: null as string | null, mime: null as string | null, title: null as string | null };

  // Идентификатор источника (`vuz:*`, `histology-library:*`) — не путь в Blob,
  // даже если оканчивается на .pdf/.docx: ищем его только в content_sources.
  const looksLikePath = !key.includes(":") && (key.includes("/") || /\.(docx?|pdf|pptx?|xlsx?|gif|png|jpe?g|zip)$/i.test(key));

  const loadById = async (client: any) => {
    if (looksLikePath) return null;
    const { data } = await client
      .from("content_sources")
      .select("id,title,source_path,mime_type,file_id")
      .eq("id", key)
      .maybeSingle();
    return data;
  };

  let data = await loadById(db);
  if (!data && !looksLikePath) {
    const service = createServiceClient(env);
    if (service) data = await loadById(service);
  }

  if (data?.source_path) {
    return {
      sourcePath: String(data.source_path),
      mime: data.mime_type ? String(data.mime_type) : null,
      title: data.title ? String(data.title) : null,
    };
  }
  if (looksLikePath) return { sourcePath: key, mime: null, title: null };
  // Неразрешённый не-путевой source_key — не путь в хранилище. Раньше он
  // возвращался как sourcePath, из-за чего file-url строил 6 несуществующих
  // кандидатов и отвечал `available: true`, а /file честно отдавал 404 (QA-01).
  return { sourcePath: null, mime: null, title: null };
}

/**
 * Внешний оригинал проксируем только с https и только с нашего storage-хоста
 * (Supabase Storage); произвольные URL не трогаем (P-54/P-113). file-url и
 * /file используют эту проверку, чтобы `available`/`external_original`
 * совпадали с тем, что маршрут выдачи реально готов открыть (QA-01).
 */
export function usableExternalOriginalUrl(rawUrl: unknown, env: any): string | null {
  const raw = String(rawUrl || "").trim();
  if (!/^https:\/\//i.test(raw)) return null;
  try {
    const parsed = new URL(raw);
    const origin = new URL(String(env?.SUPABASE_URL || "")).origin;
    return origin && parsed.origin === origin ? raw : null;
  } catch {
    return null;
  }
}

export type MaterialFileSource = {
  file: any;
  sourcePath: string | null;
  mime: string | null;
  metaTitle: string | null;
  candidates: string[];
  externalUrl: string | null;
  available: boolean;
  unavailableReason: "SOURCE_KEY_UNRESOLVED" | "FILE_NOT_LINKED" | null;
  unavailableMessage: string | null;
};

/**
 * Единый источник правды для `GET /:id/file-url` и `GET /:id/file` (QA-01):
 * какие ключи Blob имеет смысл пробовать, есть ли пригодный external_url и
 * можно ли вообще отдать файл. `vuz:*` без записи в content_sources не даёт
 * кандидатов, поэтому file-url отвечает `available: false` и называет причину,
 * а /file отдаёт тот же 404 с тем же кодом.
 */
export async function resolveMaterialFileSource(db: any, env: any, data: any): Promise<MaterialFileSource> {
  const file = Array.isArray(data?.files) ? data.files[0] : data?.files;
  const meta = await resolveSourceMeta(db, env, data?.source_key);
  const candidates = materialSourceCandidateKeys(meta.sourcePath || "", file?.object_key || null);
  const externalUrl = usableExternalOriginalUrl(data?.external_url, env);
  const available = candidates.length > 0 || Boolean(externalUrl);
  const hasUnresolvedSourceKey = Boolean(String(data?.source_key || "").trim()) && !meta.sourcePath;
  const hasRawExternalUrl = Boolean(String(data?.external_url || "").trim());
  const unavailableReason = available ? null : hasUnresolvedSourceKey ? "SOURCE_KEY_UNRESOLVED" : "FILE_NOT_LINKED";
  const unavailableMessage = available
    ? null
    : hasUnresolvedSourceKey
      ? "У материала нет доступного файла: источник не найден в базе, файл не привязан, внешней ссылки нет"
      : hasRawExternalUrl
        ? "Файл не привязан, а внешняя ссылка ведёт не на наш storage-хост"
        : "У материала не привязан файл и нет внешней ссылки";
  return {
    file,
    sourcePath: meta.sourcePath,
    mime: meta.mime,
    metaTitle: meta.title,
    candidates,
    externalUrl,
    available,
    unavailableReason,
    unavailableMessage,
  };
}

export async function fetchBlobObject(bucket: Bucket, candidates: string[]) {
  for (const candidate of candidates) {
    try {
      const object = await bucket.get(candidate);
      if (object) return { object, key: candidate };
    } catch (e) {
      if (BlobError.is(e) && ((e as { code?: string }).code === "not_found" || (e as { status?: number }).status === 404)) {
        continue;
      }
      throw e;
    }
  }
  return null;
}
