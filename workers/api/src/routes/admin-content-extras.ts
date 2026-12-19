/**
 * MIGRATE-5: служебные манифесты админки — из БД, а не из статики.
 *
 * `public/content/em-captions.json` и `public/content/bonus-manifest.json` —
 * входные файлы двух админских экранов («Подписи электронограмм» и
 * «Бонус-набор»). Пока админка читала их как статику (`/content/*.json`),
 * правка манифеста требовала пересборки сайта, а сам файл был доступен кому
 * угодно по прямой ссылке.
 *
 * `tools/content/mirror_static_content.mjs` уже кладёт каждый JSON из
 * `public/content` в `site_content` под ключом `static_content:<путь без .json>`
 * (см. `writesSiteContent` в зеркале) — маршрут читает именно эту копию, чтобы
 * у манифеста был один источник, а не второй экземпляр в бандле.
 *
 *   GET /admin/content/em-captions     → static_content:em-captions
 *   GET /admin/content/bonus-manifest  → static_content:bonus-manifest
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

/** Слаг маршрута → ключ site_content + поле, без которого манифест бесполезен. */
type ManifestSpec = {
  slug: string;
  key: string;
  /** Массивы, которые обязаны быть в документе: иначе экран останется пустым. */
  arrays: string[];
};

const MANIFESTS: ManifestSpec[] = [
  // 28 docx из архива кафедры, сверенные с банком 1:1: files[] + matching[].
  { slug: "em-captions", key: "static_content:em-captions", arrays: ["files", "matching"] },
  // Бонус-набор: 12 препаратов и 42 файла в preparations[].
  { slug: "bonus-manifest", key: "static_content:bonus-manifest", arrays: ["preparations"] },
];

const MIRROR_HINT =
  "прогоните node tools/content/mirror_static_content.mjs --src=public/content";

function error(c: any, rid: string, status: number, code: string, message: string) {
  const { body, status: responseStatus } = fail(code, message, status, rid);
  return c.json(body, responseStatus as any);
}

/**
 * Строка `site_content` по ключу. Сначала пользовательский клиент (RLS): админ
 * читает свой контент своим токеном. Служебный ключ — только если RLS-чтение
 * отказало, как в `readAnnouncements` (routes/admin/shared.ts), чтобы выкатка
 * политики не могла оставить админку без манифеста.
 */
async function readRow(c: any, key: string) {
  const read = (db: any) => db.from("site_content").select("payload,updated_at").eq("key", key).maybeSingle();
  let result = await read(c.get("supabase"));
  if (result.error) {
    const service = createServiceClient(c.env);
    if (service) result = await read(service);
  }
  if (result.error) throw result.error;
  return result.data as { payload?: unknown; updated_at?: string } | null;
}

function handler(spec: ManifestSpec) {
  return async (c: any) => {
    const rid = requestId();
    if (!(await gate(c, STRICT_ADMINS))) return c.res;
    let row: { payload?: unknown; updated_at?: string } | null;
    try {
      row = await readRow(c, spec.key);
    } catch (cause) {
      console.error(`[admin:content:${spec.slug}]`, cause instanceof Error ? cause.message : String(cause));
      return error(c, rid, 503, "DB_UNAVAILABLE", "Манифест временно недоступен");
    }
    if (!row) {
      // Строки нет: зеркало не прогоняли или ключ переименовали. Отвечаем 404,
      // а не пустым 200 — иначе экран молча покажет «нет карточек».
      return error(
        c,
        rid,
        404,
        "NOT_FOUND",
        `Манифест ${spec.key} не найден в site_content: ${MIRROR_HINT}`,
      );
    }
    const payload = row.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return error(c, rid, 503, "CONTENT_INVALID", `Манифест ${spec.key} в site_content не является объектом`);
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
          updated_at: row.updated_at ?? null,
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
