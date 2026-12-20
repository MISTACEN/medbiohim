/**
 * QA-01: контракт /materials/:id/file-url ↔ /materials/:id/file.
 *
 * Живой прод: file-url отвечал 200 `available: true`, `candidates_count: 6`,
 * а /file — 404 FILE_NOT_FOUND. Причина: `resolveSourceMeta` возвращал
 * неразрешённый `vuz:*`-source_key как путь в Blob, и `available` считался по
 * числу синтетических кандидатов. Теперь оба маршрута берут решение из одного
 * резолвера `resolveMaterialFileSource`: available=true только если есть
 * реальный источник (file_id/object_key, найденный content_sources.source_path
 * или пригодный external_url), иначе — available:false + причина и 404.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" };
const MATERIAL_ID = "112cd8b2-a9ca-4885-a865-4632fc3cece3";
const SUPABASE_URL = "https://proj.supabase.co";

const SUPABASE_STUB = `
export async function verifyBearerUser(env, authorization) {
  if (!authorization || !authorization.startsWith("Bearer ")) return null;
  const accessToken = authorization.slice(7).trim();
  if (!accessToken) return null;
  return { user: globalThis.__MBH_MATERIALS_FILE__.user, accessToken };
}
export function createUserClient() {
  return globalThis.__MBH_MATERIALS_FILE__.db;
}
export function createServiceClient() {
  return null;
}
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/lib/supabase.ts")) {
      return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

function fakeDb({ material, source = null }) {
  const state = { user: USER, material, source };
  const table = (name) => {
    const query = {
      name,
      select() { return query; },
      eq() { return query; },
      in() { return Promise.resolve({ data: [], error: null }); },
      maybeSingle() {
        if (name === "materials") return Promise.resolve({ data: state.material, error: null });
        if (name === "content_sources") return Promise.resolve({ data: state.source, error: null });
        return Promise.resolve({ data: null, error: null });
      },
    };
    return query;
  };
  state.db = { from: table };
  return state;
}

async function composeApp(state) {
  globalThis.__MBH_MATERIALS_FILE__ = state;
  const { registerFileRoutes } = await import("../src/routes/materials/02-file.ts");
  const materials = new Hono();
  registerFileRoutes(materials);
  const app = new Hono();
  app.route("/api/v1/materials", materials);
  return app;
}

const ENV = { SUPABASE_URL };

const withFetch = async (handler, fn) => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = handler;
  try {
    return await fn();
  } finally {
    globalThis.fetch = realFetch;
  }
};

const request = (app, path) =>
  app.request(path, { headers: { Authorization: "Bearer fake-token" } }, ENV);

const baseMaterial = {
  id: MATERIAL_ID,
  title: "Лекция",
  type: "text",
  source_key: null,
  file_id: null,
  external_url: null,
  files: null,
  subjects: { name: "Гистология", slug: "histology" },
};

test("QA-01: vuz:* без content_sources и без файла → available:false, /file 404 FILE_NOT_LINKED", async () => {
  const state = fakeDb({
    material: { ...baseMaterial, source_key: "vuz:99_НЕРАЗОБРАННОЕ_формулы.txt" },
  });
  const app = await composeApp(state);

  const urlRes = await request(app, `/api/v1/materials/${MATERIAL_ID}/file-url`);
  assert.equal(urlRes.status, 200);
  const urlBody = await urlRes.json();
  assert.equal(urlBody.data.available, false, "неразрешённый source_key не признак файла");
  assert.equal(urlBody.data.candidates_count, 0, "vuz:* не порождает кандидатов Blob");
  assert.equal(urlBody.data.object_key, null);
  assert.equal(urlBody.data.unavailable_reason, "SOURCE_KEY_UNRESOLVED");
  assert.ok(urlBody.data.unavailable_message, "причина должна быть понятной");

  const fileRes = await request(app, `/api/v1/materials/${MATERIAL_ID}/file`);
  assert.equal(fileRes.status, 404);
  const fileBody = await fileRes.json();
  assert.equal(fileBody.error.code, "FILE_NOT_LINKED");
});

test("QA-01: нет ни file_id, ни source_key, ни external_url → available:false и 404", async () => {
  const app = await composeApp(fakeDb({ material: { ...baseMaterial } }));

  const urlRes = await request(app, `/api/v1/materials/${MATERIAL_ID}/file-url`);
  assert.equal(urlRes.status, 200);
  const urlBody = await urlRes.json();
  assert.equal(urlBody.data.available, false);
  assert.equal(urlBody.data.candidates_count, 0);
  assert.equal(urlBody.data.unavailable_reason, "FILE_NOT_LINKED");

  const fileRes = await request(app, `/api/v1/materials/${MATERIAL_ID}/file`);
  assert.equal(fileRes.status, 404);
  assert.equal((await fileRes.json()).error.code, "FILE_NOT_LINKED");
});

test("QA-01: file_id с object_key + объект в Blob → available:true, /file отдаёт 200", async () => {
  const app = await composeApp(
    fakeDb({
      material: {
        ...baseMaterial,
        file_id: "file-1",
        files: {
          id: "file-1",
          original_name: "05_Эпителии.docx",
          mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          object_key: "10_Методички/05_Эпителии.docx",
        },
      },
    }),
  );

  const urlRes = await request(app, `/api/v1/materials/${MATERIAL_ID}/file-url`);
  const urlBody = await urlRes.json();
  assert.equal(urlBody.data.available, true);
  assert.ok(urlBody.data.candidates_count > 0);
  assert.equal(urlBody.data.object_key, "10_Методички/05_Эпителии.docx");
  assert.equal(urlBody.data.unavailable_reason, null);

  const served = await withFetch(
    async (input) =>
      String(input).startsWith("https://b8a4f9f853fa.blob.upstash.io/")
        ? new Response("DOCX-BYTES", { status: 200, headers: { "content-type": "application/octet-stream" } })
        : new Response("not found", { status: 404 }),
    async () => {
      const res = await request(app, `/api/v1/materials/${MATERIAL_ID}/file`);
      return { status: res.status, text: await res.text(), key: res.headers.get("x-mbh-blob-key"), type: res.headers.get("content-type") };
    },
  );
  assert.equal(served.status, 200);
  assert.equal(served.text, "DOCX-BYTES");
  assert.equal(served.key && decodeURIComponent(served.key), "10_Методички/05_Эпителии.docx");
  assert.equal(served.type, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
});

test("QA-01: только external_url нашего storage → available:true и /file 200 (без кандидатов Blob)", async () => {
  const external = `${SUPABASE_URL}/storage/v1/object/public/materials/atlas.pdf`;
  const app = await composeApp(
    fakeDb({
      material: { ...baseMaterial, source_key: "vuz:atlas", external_url: external },
    }),
  );

  const urlRes = await request(app, `/api/v1/materials/${MATERIAL_ID}/file-url`);
  const urlBody = await urlRes.json();
  assert.equal(urlBody.data.available, true);
  assert.equal(urlBody.data.external_original, true);
  assert.equal(urlBody.data.candidates_count, 0);

  const served = await withFetch(
    async (input) =>
      String(input) === external
        ? new Response("PDF-BYTES", { status: 200, headers: { "content-type": "application/pdf" } })
        : new Response("not found", { status: 404 }),
    async () => {
      const res = await request(app, `/api/v1/materials/${MATERIAL_ID}/file`);
      return { status: res.status, text: await res.text(), resolver: res.headers.get("x-mbh-file-resolver") };
    },
  );
  assert.equal(served.status, 200);
  assert.equal(served.text, "PDF-BYTES");
  assert.equal(served.resolver, "materials-external-v1");
});

test("QA-01: external_url с чужого origin не считается доступным", async () => {
  const app = await composeApp(
    fakeDb({
      material: { ...baseMaterial, external_url: "https://evil.example.com/file.pdf" },
    }),
  );

  const urlRes = await request(app, `/api/v1/materials/${MATERIAL_ID}/file-url`);
  const urlBody = await urlRes.json();
  assert.equal(urlBody.data.available, false);
  assert.equal(urlBody.data.external_original, false);

  const fileRes = await request(app, `/api/v1/materials/${MATERIAL_ID}/file`);
  assert.equal(fileRes.status, 404);
  assert.equal((await fileRes.json()).error.code, "FILE_NOT_LINKED");
});

test("QA-01: source_key разрешается через content_sources.source_path → доступные кандидаты", async () => {
  const app = await composeApp(
    fakeDb({
      material: { ...baseMaterial, source_key: "vuz:book" },
      source: { id: "vuz:book", title: "Атлас", source_path: "content/histology/atlas.pdf", mime_type: "application/pdf", file_id: null },
    }),
  );

  const urlRes = await request(app, `/api/v1/materials/${MATERIAL_ID}/file-url`);
  const urlBody = await urlRes.json();
  assert.equal(urlBody.data.available, true);
  assert.ok(urlBody.data.candidates_count > 0);
  assert.ok(urlBody.data.object_key.includes("atlas.pdf"));
});
