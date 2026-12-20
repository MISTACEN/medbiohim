import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { UUID, getBlobBucket, readMaterial, resolveMaterialFileSource, usableExternalOriginalUrl, fetchBlobObject } from "./shared";

import type { MaterialsRouter } from "./types";
import { fetchWithTimeout } from "../../lib/fetch-with-timeout";

/**
 * Оригинал мог остаться в Supabase Storage (`materials.external_url`), а не в
 * Upstash Blob: тогда маршрут отдавал 503/404 при живом файле (P-54, P-113).
 * Проксируем только свой storage-хост — произвольные URL не трогаем).
 */
async function fetchExternalOriginal(rawUrl: unknown, env: any): Promise<Response | null> {
  const raw = usableExternalOriginalUrl(rawUrl, env);
  if (!raw) return null;
  try {
    const response = await fetchWithTimeout(raw, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
    });
    return response.ok && response.body ? response : null;
  } catch (error) {
    console.warn("[materials:file:external]", error instanceof Error ? error.message : String(error));
    return null;
  }
}

export function registerFileRoutes(materials: MaterialsRouter) {
materials.get("/:id/file-url", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const id = String(c.req.param("id") || "");
  if (!UUID.test(id)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный ID материала", 400, rid);
    return c.json(body, status as 400);
  }
  try {
    const { data, error } = await readMaterial(db, id);
    if (error) throw error;
    if (!data) {
      const { body, status } = fail("NOT_FOUND", "Опубликованный материал не найден", 404, rid);
      return c.json(body, status as 404);
    }
    const file = Array.isArray(data.files) ? data.files[0] : data.files;
    const subject = Array.isArray(data.subjects) ? data.subjects[0] : data.subjects;
    // Тот же резолвер, что и у /file: available=true только когда есть что
    // пробовать отдать (кандидаты Blob или пригодный external_url).
    const source = await resolveMaterialFileSource(db, c.env, data);
    return c.json(
      ok(
        {
          url: null,
          mode: "proxy",
          proxy_path: `/api/v1/materials/${id}/file`,
          object_key: source.candidates[0] || null,
          candidates_count: source.candidates.length,
          mime_type: file?.mime_type || source.mime || null,
          file_name: file?.original_name || source.metaTitle || data.title,
          subject_slug: subject?.slug || null,
          available: source.available,
          unavailable_reason: source.unavailableReason,
          unavailable_message: source.unavailableMessage,
          external_original: Boolean(source.externalUrl),
        },
        rid,
      ),
    );
  } catch (error) {
    console.error("[materials:file-url]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Файл недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

materials.get("/:id/file", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const id = String(c.req.param("id") || "");
  if (!UUID.test(id)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный ID материала", 400, rid);
    return c.json(body, status as 400);
  }
  try {
    const { data, error } = await readMaterial(db, id);
    if (error) throw error;
    if (!data) {
      const { body, status } = fail("NOT_FOUND", "Опубликованный материал не найден", 404, rid);
      return c.json(body, status as 404);
    }
    const source = await resolveMaterialFileSource(db, c.env, data);
    const { file, candidates, externalUrl } = source;
    if (!source.available) {
      const { body, status } = fail(
        "FILE_NOT_LINKED",
        source.unavailableMessage || "У материала не привязан файл и нет внешней ссылки",
        404,
        rid,
      );
      return c.json(body, status as 404);
    }
    const name = String(file?.original_name || source.metaTitle || data.title || "material")
      .replace(/[^\x20-\x7E]/g, "_")
      .replace(/["\\;]/g, "_");
    const publicBlobBase = (c.env.UPSTASH_BLOB_PUBLIC_BASE_URL || "https://b8a4f9f853fa.blob.upstash.io")
      .trim()
      .replace(/\/+$/, "");

    // Public Blob is the primary read path. The endpoint remains authenticated
    // and the material is checked in Supabase before any object bytes are proxied.
    // Encode each path segment separately so Cyrillic filenames stay valid.
    for (const candidate of candidates) {
      const publicUrl = `${publicBlobBase}/${candidate.split("/").map((part) => encodeURIComponent(part)).join("/")}`;
      try {
        const publicResponse = await fetchWithTimeout(publicUrl, {
          method: "GET",
          redirect: "follow",
          signal: AbortSignal.timeout(15_000),
        });
        if (publicResponse.ok && publicResponse.body) {
          const upstreamType = publicResponse.headers.get("content-type") || "";
          const declaredType = String(file?.mime_type || source.mime || "").trim();
          const contentType = !upstreamType || upstreamType === "application/octet-stream"
            ? declaredType || upstreamType || "application/octet-stream"
            : upstreamType;
          return new Response(publicResponse.body, {
            status: 200,
            headers: {
              "content-type": contentType,
              "content-disposition": `inline; filename="${name}"`,
              "cache-control": "private, max-age=300",
              "x-content-type-options": "nosniff",
              "x-request-id": rid,
              "x-mbh-blob-key": encodeURI(candidate),
              "x-mbh-file-resolver": "materials-public-v1",
            },
          });
        }
      } catch (publicError) {
        console.warn("[materials:file:public-blob]", {
          key: candidate,
          error: publicError instanceof Error ? publicError.message : String(publicError),
        });
      }
    }

    // Legacy private SDK fallback is optional; public object reads must work
    // even when the bucket token is absent or has expired.
    // Ошибка хранилища (например, истёкший токен) не должна валить весь
    // маршрут в 503 — ниже есть ещё один источник оригинала.
    let hit: Awaited<ReturnType<typeof fetchBlobObject>> = null;
    try {
      const bucket = getBlobBucket(c.env);
      hit = bucket ? await fetchBlobObject(bucket, candidates) : null;
    } catch (blobError) {
      console.warn("[materials:file:blob]", blobError instanceof Error ? blobError.message : String(blobError));
    }
    if (!hit) {
      const external = await fetchExternalOriginal(data.external_url, c.env);
      if (external) {
        return new Response(external.body, {
          status: 200,
          headers: {
            "content-type": file?.mime_type || source.mime || external.headers.get("content-type") || "application/octet-stream",
            "content-disposition": `inline; filename="${name}"`,
            "cache-control": "private, max-age=300",
            "x-content-type-options": "nosniff",
            "x-request-id": rid,
            "x-mbh-file-resolver": "materials-external-v1",
          },
        });
      }
      const { body, status } = fail(
        "FILE_NOT_FOUND",
        "Файл не найден ни в Upstash Blob, ни в исходном хранилище.",
        404,
        rid,
      );
      return c.json(body, status as 404);
    }
    return new Response(hit.object.body, {
      status: 200,
      headers: {
        "content-type": file?.mime_type || source.mime || hit.object.contentType || "application/octet-stream",
        "content-disposition": `inline; filename="${name}"`,
        "cache-control": "private, max-age=300",
        "x-request-id": rid,
        "x-mbh-blob-key": encodeURI(hit.key),
        "x-mbh-file-resolver": "materials-v2",
      },
    });
  } catch (error) {
    console.error("[materials:file]", error);
    const { body, status } = fail("FILE_UNAVAILABLE", "Не удалось загрузить файл материала", 503, rid);
    return c.json(body, status as 503);
  }
});
}
