import { ok, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { requireContentOwnership } from "../../lib/content-access";
import { UUID, countRows, dbFor, gate, jsonBody, responseError, validText } from "./shared";
import type { ParityApp } from "./shared";

/**
 * Админские «Материалы» — это `public.materials`, а не `public.files` (P-109).
 *
 * Раньше вкладка читала активные строки `files` (в живой базе их ноль) и писала
 * «Материалов пока нет», хотя на сайте 87 опубликованных материалов. Загрузка
 * файла создавала только запись в `files`, поэтому материал не появлялся на
 * `/materials`. Теперь: список — из `materials` (и опубликованные, и черновики),
 * создание — материал из загруженного файла, `PATCH` — название и публикация,
 * `DELETE` — снятие с публикации (строка остаётся, её можно вернуть).
 */
const MATERIAL_FIELDS =
  "id,subject_id,module_id,topic_id,type,title,file_id,external_url,is_published,order_index,created_at,updated_at," +
  "subjects(name,slug),files(id,original_name,mime_type,size_bytes)";

/** Типы материалов, которые понимает публичная страница `/materials`. */
const MATERIAL_TYPES = new Set(["lecture", "pdf", "pptx", "docx", "lab", "table", "html", "video", "other"]);

export function registerMaterials(parity: ParityApp) {
  parity.get("/materials", requireAuth, async (c) => {
    const rid = requestId();
    if (!(await gate(c))) return c.res;
    try {
      const { data, error } = await dbFor(c)
        .from("materials")
        .select(MATERIAL_FIELDS)
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return c.json(ok({ items: data || [] }, rid));
    } catch {
      return responseError(c, rid, 503, "DB_UNAVAILABLE", "Не удалось загрузить материалы");
    }
  });

  // Материал из загруженного файла: черновик, публикуется отдельным действием.
  parity.post("/materials", requireAuth, async (c) => {
    const rid = requestId();
    if (!(await gate(c))) return c.res;
    const body = await jsonBody(c);
    if (!validText(body?.title, 200)) {
      return responseError(c, rid, 422, "VALIDATION_ERROR", "Укажите название материала");
    }
    const rawFileId = String(body?.file_id || "");
    if (rawFileId && !UUID.test(rawFileId)) {
      return responseError(c, rid, 422, "VALIDATION_ERROR", "Некорректный ID файла");
    }
    const rawSubjectId = String(body?.subject_id || "");
    if (rawSubjectId && !UUID.test(rawSubjectId)) {
      return responseError(c, rid, 422, "VALIDATION_ERROR", "Некорректный ID предмета");
    }
    const type = MATERIAL_TYPES.has(String(body?.type)) ? String(body.type) : "other";
    try {
      const { data, error } = await dbFor(c)
        .from("materials")
        .insert({
          title: String(body.title).trim(),
          type,
          file_id: rawFileId || null,
          subject_id: rawSubjectId || null,
          is_published: false,
        })
        .select("id")
        .single();
      if (error) throw error;
      return c.json(ok({ id: data?.id ?? null, created: true, is_published: false }, rid), 201);
    } catch {
      return responseError(c, rid, 503, "DB_UNAVAILABLE", "Не удалось создать материал");
    }
  });

  parity.patch("/materials/:id", requireAuth, async (c) => {
    const rid = requestId();
    if (!(await gate(c))) return c.res;
    const id = c.req.param("id") || "";
    if (!UUID.test(id)) return responseError(c, rid, 422, "VALIDATION_ERROR", "Некорректный ID материала");
    const body = await jsonBody(c);
    const patch: Record<string, unknown> = {};
    if (body?.title !== undefined) {
      if (!validText(body.title, 200)) {
        return responseError(c, rid, 422, "VALIDATION_ERROR", "Название должно быть непустым и короче 200 символов");
      }
      patch.title = String(body.title).trim();
    }
    if (typeof body?.is_published === "boolean") patch.is_published = body.is_published;
    if (body?.external_url !== undefined) {
      const url = String(body.external_url || "").trim();
      if (url && !/^https?:\/\//i.test(url)) {
        return responseError(c, rid, 422, "VALIDATION_ERROR", "Ссылка должна начинаться с http:// или https://");
      }
      patch.external_url = url || null;
    }
    if (!Object.keys(patch).length) {
      return responseError(c, rid, 422, "VALIDATION_ERROR", "Нечего сохранять");
    }
    try {
      const { data, error } = await dbFor(c)
        .from("materials")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("id,is_published,title")
        .maybeSingle();
      if (error) throw error;
      if (!data) return responseError(c, rid, 404, "NOT_FOUND", "Материал не найден");
      return c.json(ok({ id: data.id, title: data.title, is_published: data.is_published }, rid));
    } catch {
      return responseError(c, rid, 503, "DB_UNAVAILABLE", "Не удалось сохранить материал");
    }
  });

  // Снятие с публикации, а не удаление: материал и его файл остаются в базе.
  parity.delete("/materials/:id", requireAuth, async (c) => {
    const rid = requestId();
    if (!(await gate(c))) return c.res;
    const id = c.req.param("id") || "";
    if (!UUID.test(id)) return responseError(c, rid, 422, "VALIDATION_ERROR", "Некорректный ID материала");
    try {
      const { data, error } = await dbFor(c)
        .from("materials")
        .update({ is_published: false, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) return responseError(c, rid, 404, "NOT_FOUND", "Материал не найден");
      return c.json(ok({ unpublished: true, id }, rid));
    } catch {
      return responseError(c, rid, 503, "DB_UNAVAILABLE", "Не удалось снять материал с публикации");
    }
  });

  // Загруженный файл, который так и не стал материалом, удаляется мягко: binary
  // остаётся в хранилище до отдельной безопасной очистки.
  parity.delete("/materials/file/:id", requireAuth, async (c) => {
    const rid = requestId();
    if (!(await gate(c))) return c.res;
    const id = c.req.param("id") || "";
    if (!UUID.test(id)) return responseError(c, rid, 422, "VALIDATION_ERROR", "Некорректный ID файла");
    const db = dbFor(c);
    try {
      const { data: file, error: readError } = await db.from("files").select("id,status,uploaded_by").eq("id", id).maybeSingle();
      if (readError) throw readError;
      if (!file || file.status !== "active") return responseError(c, rid, 404, "NOT_FOUND", "Файл не найден");
      // Файл удаляет автор или менеджер контента: чужой материал недоступен.
      if (!await requireContentOwnership(c, (file as { uploaded_by?: unknown }).uploaded_by)) return c.res;
      const [materials, attachments, submissions, progress] = await Promise.all([
        countRows(db, "materials", "file_id", id),
        countRows(db, "homework_attachments", "file_id", id),
        countRows(db, "homework_submissions", "file_id", id),
        countRows(db, "homework_progress", "file_id", id),
      ]);
      if (materials + attachments + submissions + progress > 0) {
        return responseError(c, rid, 409, "FILE_IN_USE", "Файл используется в учебных материалах или ответах и не может быть удалён");
      }
      const { error } = await db.from("files").update({ status: "deleted" }).eq("id", id);
      if (error) throw error;
      return c.json(ok({ deleted: true, id, storage: "retained_for_safe_cleanup" }, rid));
    } catch {
      return responseError(c, rid, 503, "DB_UNAVAILABLE", "Не удалось удалить файл");
    }
  });
}
