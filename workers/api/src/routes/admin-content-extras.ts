/**
 * MIGRATE-6b: служебные манифесты админки — из `content_collections`
 * (`manifest:*`), а не из `site_content` (`static_content:*`).
 *
 * `public/content/em-captions.json` и `public/content/bonus-manifest.json` —
 * входные файлы двух админских экранов («Подписи электронограмм» и
 * «Бонус-набор»). MIGRATE-5 читал их копию из `site_content` по ключам
 * `static_content:*`, куда их клало зеркало `tools/content/mirror_static_content.mjs`.
 * С MIGRATE-6 (вариант B′) зеркало `static_content:*` больше не пишет, а
 * `tools/content/import_collections.mjs` кладёт оба манифеста обычными наборами:
 *
 *   content_collections.key  = `manifest:em-captions` / `manifest:bonus-manifest`
 *   content_collections.kind = 'manifest', is_published = true
 *   content_collection_items = ОДНА строка на манифест (order_index = 0,
 *     item_key = 'item-1'): `data` — весь JSON-объект манифеста целиком
 *     (`wholeDoc` в импортёре: files[]+matching[] / preparations[] не
 *     разбираются на элементы).
 *
 * Маршрут читает коллекцию `manifest:<slug>` и её единственный элемент:
 *
 *   GET /admin/content/em-captions     → content_collections manifest:em-captions
 *   GET /admin/content/bonus-manifest  → content_collections manifest:bonus-manifest
 *
 * `data.key` в ответе — теперь ключ коллекции `manifest:<slug>` (раньше был
 * `static_content:<slug>`); `data.slug`, `data.updated_at` (updated_at
 * коллекции) и `data.payload` — как раньше.
 *
 * Оба маршрута — строгий админ (STRICT_ADMINS, как `/admin/flags`): в
 * манифестах лежат черновые подписи и пути архива кафедры, студенту и
 * преподавателю они не нужны.
 *
 * Тест: `node --test test/admin-content-extras.test.js`.
 */
import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { STRICT_ADMINS, gate } from "./admin/shared";

const extras = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/** Слаг маршрута → ключ коллекции content_collections + поле, без которого манифест бесполезен. */
type ManifestSpec = {
  slug: string;
  key: string;
  /** Массивы, которые обязаны быть в документе: иначе экран останется пустым. */
  arrays: string[];
};

const MANIFESTS: ManifestSpec[] = [
  // 28 docx из архива кафедры, сверенные с банком 1:1: files[] + matching[].
  { slug: "em-captions", key: "manifest:em-captions", arrays: ["files", "matching"] },
  // Бонус-набор: 12 препаратов и 42 файла в preparations[].
  { slug: "bonus-manifest", key: "manifest:bonus-manifest", arrays: ["preparations"] },
];

const IMPORT_HINT = "прогоните node tools/content/import_collections.mjs --apply";

function error(c: any, rid: string, status: number, code: string, message: string) {
  const { body, status: responseStatus } = fail(code, message, status, rid);
  return c.json(body, responseStatus as any);
}

/** Коллекция `manifest:*` и её единственный элемент-документ. */
type ManifestRecord = {
  collection: { key?: string; updated_at?: string | null };
  item: { data?: unknown; updated_at?: string | null } | null;
};

/**
 * Чтение ключа `manifest:*`: строка `content_collections` (is_published=true,
 * чтобы служебный клиент видел ровно то же, что RLS-политика отдаёт
 * пользователю) + её элемент из `content_collection_items` (один документ,
 * первый по order_index).
 */
async function readCollection(db: any, key: string): Promise<{ record: ManifestRecord | null; error: any }> {
  const collectionResult = await db
    .from("content_collections")
    .select("key,updated_at")
    .eq("key", key)
    .eq("is_published", true)
    .maybeSingle();
  if (collectionResult.error) return { record: null, error: collectionResult.error };
  const collection = collectionResult.data;
  if (!collection) return { record: null, error: null };

  const itemResult = await db
    .from("content_collection_items")
    .select("data,updated_at")
    .eq("collection_key", key)
    .order("order_index", { ascending: true })
    .order("item_key", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (itemResult.error) return { record: null, error: itemResult.error };
  return { record: { collection, item: itemResult.data ?? null }, error: null };
}

/**
 * Манифест по ключу коллекции. Сначала пользовательский клиент (RLS): админ
 * читает свой контент своим токеном. Служебный ключ — только если RLS-чтение
 * отказало, как в `readAnnouncements` (routes/admin/shared.ts), чтобы выкатка
 * политики не могла оставить админку без манифеста.
 */
async function readManifest(c: any, key: string) {
  let result = await readCollection(c.get("supabase"), key);
  if (result.error) {
    const service = createServiceClient(c.env);
    if (service) result = await readCollection(service, key);
  }
  if (result.error) throw result.error;
  return result.record;
}

function handler(spec: ManifestSpec) {
  return async (c: any) => {
    const rid = requestId();
    if (!(await gate(c, STRICT_ADMINS))) return c.res;
    let record: ManifestRecord | null;
    try {
      record = await readManifest(c, spec.key);
    } catch (cause) {
      const detail =
        cause instanceof Error
          ? cause.message
          : cause && typeof cause === "object" && "message" in cause
            ? String((cause as { message?: unknown }).message)
            : String(cause);
      console.error(`[admin:content:${spec.slug}]`, detail);
      return error(c, rid, 503, "DB_UNAVAILABLE", "Манифест временно недоступен");
    }
    if (!record) {
      // Коллекции нет: импортёр не прогоняли или ключ переименовали. Отвечаем
      // 404, а не пустым 200 — иначе экран молча покажет «нет карточек».
      return error(
        c,
        rid,
        404,
        "NOT_FOUND",
        `Манифест ${spec.key} не найден в content_collections: ${IMPORT_HINT}`,
      );
    }
    if (!record.item) {
      // Коллекция есть, а элемента-документа нет — битый набор, а не пустой экран.
      return error(
        c,
        rid,
        503,
        "CONTENT_INVALID",
        `У коллекции ${spec.key} нет элемента в content_collection_items: ${IMPORT_HINT}`,
      );
    }
    const payload = record.item.data;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return error(c, rid, 503, "CONTENT_INVALID", `Манифест ${spec.key} в content_collections не является объектом`);
    }
    const document = payload as Record<string, unknown>;
    const missing = spec.arrays.filter((field) => !Array.isArray(document[field]));
    if (missing.length) {
      return error(
        c,
        rid,
        503,
        "CONTENT_INVALID",
        `В манифесте ${spec.key} нет массивов: ${missing.join(", ")}`,
      );
    }
    return c.json(
      ok(
        {
          slug: spec.slug,
          key: spec.key,
          updated_at: record.collection.updated_at ?? record.item.updated_at ?? null,
          payload: document,
        },
        rid,
      ),
    );
  };
}

for (const spec of MANIFESTS) {
  extras.get(`/content/${spec.slug}`, requireAuth, handler(spec));
}

export default extras;
