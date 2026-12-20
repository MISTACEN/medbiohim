import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetKnowledgeCache, searchKnowledge } from "../index";
import { endpoints } from "@/lib/endpoints";

/**
 * Проверка на НАСТОЯЩЕМ индексе из `public/content/knowledge` (без сборки):
 * строки индекса отдаются моком транспорта `api()` чтением с диска, поэтому
 * тест ловит и «шард не подключён», и «вторая часть раздела потерялась», и
 * «портальные ответы не попали в индекс».
 *
 * MIGRATE-15 Wave 3: клиент ходит в API, а диск здесь играет роль
 * таблицы `knowledge_shards` (импортёр `import_knowledge_db.mjs` кладёт в БД
 * именно эти файлы манифеста и шардов).
 */
const ROOT = join(process.cwd(), "public/content/knowledge");

const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", () => ({ api: apiMock }));
vi.mock("@/lib/auth/session", () => ({ hasSessionMarker: () => true }));

/** `manifest.json` из манифеста; шард — по его `ref.file`. */
function readShard(file: string): unknown {
  const rel = file.replace(/^\/+/, "").replace(/^content\/knowledge\//, "");
  return JSON.parse(readFileSync(join(ROOT, rel), "utf8")) as unknown;
}

beforeEach(() => {
  resetKnowledgeCache();
  apiMock.mockReset();
  apiMock.mockImplementation(async (path: string) => {
    try {
      if (path === endpoints.content.knowledgeManifest()) {
        return {
          ok: true,
          data: JSON.parse(readFileSync(join(ROOT, "manifest.json"), "utf8")) as unknown,
          requestId: "test",
        };
      }
      const match = /^\/knowledge\/([^/]+)\/([^/]+)$/.exec(path);
      if (match) {
        const [, subject, section] = match;
        const manifest = JSON.parse(readFileSync(join(ROOT, "manifest.json"), "utf8")) as {
          subjects?: Record<string, { shards?: Array<{ id: string; file: string }> }>;
        };
        const ref = manifest.subjects?.[subject]?.shards?.find((item) => item.id === section);
        if (!ref) {
          return { ok: false, error: { code: "NOT_FOUND", message: "нет записи" }, requestId: "test" };
        }
        return { ok: true, data: readShard(ref.file), requestId: "test" };
      }
      return { ok: false, error: { code: "NOT_FOUND", message: "нет записи" }, requestId: "test" };
    } catch {
      return { ok: false, error: { code: "BAD_RESPONSE", message: "битый ответ" }, requestId: "test" };
    }
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("настоящий индекс", () => {
  it("находит вторую часть раздела ЦНС при поиске в разделе", async () => {
    const results = await searchKnowledge({ subject: "physiology", sectionId: "cns", query: "Ромберг проба устойчивость стояние", limit: 5 });
    expect(results.length).toBeGreaterThan(0);
    const fromSecondPart = results.some((r) => r.id.startsWith("coll:cns:"));
    expect(fromSecondPart).toBe(true);
  });

  it("видит вопросы с ответами из портала", async () => {
    const results = await searchKnowledge({ subject: "chemistry", query: "степени окисления фосфора", limit: 5 });
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((r) => r.source.kind.startsWith("portal"))).toBe(true);
    expect(results.some((r) => r.source.kind === "portal-question")).toBe(true);
  });
});
