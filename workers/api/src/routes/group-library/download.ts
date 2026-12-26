/**
 * Библиотека группы: выдача файла (GET /:id/download) по can_view + download_policy.
 * Вынесено из `routes/group-library.ts` (REFACTOR-LOC-1), поведение не менялось.
 */
import { BlobError } from "@upstash/blob";
import { requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { createServiceClient } from "../../lib/supabase";
import { getStorageBackendForProvider } from "../../lib/b2";
import { fetchWithTimeout } from "../../lib/fetch-with-timeout";
import { canDownloadMaterial, canViewMaterial } from "../../lib/group-library-rules";
import { UUID, fetchBlobObject, getBlobBucket, safeObjectKey } from "../materials/shared";
import { failJson, loadViewer, mapMaterial, readMaterialRow } from "./shared";
import type { GroupLibraryRouter } from "./types";

export function registerDownloadRoutes(groupLibrary: GroupLibraryRouter) {
  /** GET /:id/download — выдача файла по can_view + download_policy. */
  groupLibrary.get("/:id/download", requireAuth, async (c) => {
    const rid = requestId();
    const db: any = c.get("supabase");
    const user = c.get("user");
    const id = String(c.req.param("id") || "");
    if (!UUID.test(id)) return failJson(c, "VALIDATION_ERROR", "Некорректный ID материала", 422, rid);
    try {
      const viewer = await loadViewer(db, user.id);
      const row = await readMaterialRow(db, id);
      if (!row) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      const material = mapMaterial(row);
      if (!canViewMaterial(viewer, material)) {
        return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      }
      if (!canDownloadMaterial(viewer, material)) {
        return failJson(c, "DOWNLOAD_FORBIDDEN", "Скачивание доступно только управляющим материала", 403, rid);
      }
      if (!material.fileId) {
        return failJson(c, "FILE_NOT_LINKED", "У материала нет прикреплённого файла", 404, rid);
      }
      const fileReader = createServiceClient(c.env) || db;
      const { data: file, error: fileError } = await fileReader
        .from("files")
        .select("id,original_name,mime_type,size_bytes,object_key,status,storage_provider")
        .eq("id", material.fileId)
        .maybeSingle();
      if (fileError) throw fileError;
      if (!file || (file.status && file.status !== "active")) {
        return failJson(c, "FILE_NOT_LINKED", "Файл материала не найден", 404, rid);
      }
      const objectKey = safeObjectKey(file.object_key);
      if (!objectKey) return failJson(c, "FILE_NOT_LINKED", "У файла материала нет пути в хранилище", 404, rid);

      const name = String(file.original_name || material.title || "material")
        .replace(/[^\x20-\x7E]/g, "_")
        .replace(/["\\;]/g, "_");
      const headers = (resolver: string, contentType: string, extra: Record<string, string> = {}) => ({
        "content-type": contentType,
        "content-disposition": `inline; filename="${name}"`,
        "cache-control": "private, max-age=300",
        "x-content-type-options": "nosniff",
        "x-request-id": rid,
        "x-mbh-file-resolver": resolver,
        ...extra,
      });
      const declaredType = String(file.mime_type || "application/octet-stream");
      const publicBlobBase = (c.env.UPSTASH_BLOB_PUBLIC_BASE_URL || "https://b8a4f9f853fa.blob.upstash.io")
        .trim()
        .replace(/\/+$/, "");
      const publicUrl = `${publicBlobBase}/${objectKey.split("/").map((part) => encodeURIComponent(part)).join("/")}`;
      try {
        const publicResponse = await fetchWithTimeout(publicUrl, {
          method: "GET",
          redirect: "follow",
          signal: AbortSignal.timeout(15_000),
        });
        if (publicResponse.ok && publicResponse.body) {
          const upstreamType = publicResponse.headers.get("content-type") || "";
          const contentType =
            !upstreamType || upstreamType === "application/octet-stream" ? declaredType : upstreamType;
          return new Response(publicResponse.body, {
            status: 200,
            headers: headers("group-library-public-v1", contentType, { "x-mbh-blob-key": encodeURI(objectKey) }),
          });
        }
      } catch (publicError) {
        console.warn("[group-library:download:public]", publicError instanceof Error ? publicError.message : String(publicError));
      }

      // Приватный SDK (Upstash) — как в materials/02-file.ts.
      try {
        const bucket = getBlobBucket(c.env);
        const hit = bucket ? await fetchBlobObject(bucket, [objectKey]) : null;
        if (hit) {
          return new Response(hit.object.body as any, {
            status: 200,
            headers: headers("group-library-v1", declaredType || hit.object.contentType || "application/octet-stream", {
              "x-mbh-blob-key": encodeURI(hit.key),
            }),
          });
        }
      } catch (blobError) {
        console.warn("[group-library:download:blob]", blobError instanceof Error ? blobError.message : String(blobError));
      }

      // Бэкенд загрузок /files/upload (B2/Upstash) — подписанная ссылка на чтение.
      try {
        const backend = getStorageBackendForProvider(c.env, file.storage_provider);
        if (backend) {
          const signed = await backend.signedReadUrl(objectKey);
          const signedResponse = await fetchWithTimeout(signed.url, {
            method: "GET",
            redirect: "follow",
            signal: AbortSignal.timeout(15_000),
          });
          if (signedResponse.ok && signedResponse.body) {
            return new Response(signedResponse.body, {
              status: 200,
              headers: headers(`group-library-${backend.provider}-v1`, declaredType),
            });
          }
        }
      } catch (backendError) {
        console.warn("[group-library:download:backend]", backendError instanceof Error ? backendError.message : String(backendError));
      }

      return failJson(c, "FILE_NOT_FOUND", "Файл не найден в хранилище.", 404, rid);
    } catch (error) {
      if (BlobError.is(error) && (error as { code?: string }).code === "not_found") {
        return failJson(c, "FILE_NOT_FOUND", "Файл не найден в хранилище.", 404, rid);
      }
      console.error("[group-library:download]", error);
      return failJson(c, "FILE_UNAVAILABLE", "Не удалось загрузить файл материала", 503, rid);
    }
  });
}
