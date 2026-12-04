import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetKnowledgeCache, searchKnowledge } from "../index";

/**
 * Проверка на НАСТОЯЩЕМ индексе из `public/content/knowledge` (без сборки):
 * fetch подменён чтением с диска, поэтому тест ловит и «шард не подключён»,
 * и «вторая часть раздела потерялась», и «портальные ответы не попали в индекс».
 */
const ROOT = join(process.cwd(), "public/content/knowledge");

beforeEach(() => {
  resetKnowledgeCache();
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    const rel = url.slice(url.indexOf("/content/knowledge") + "/content/knowledge".length);
    try {
      const body = readFileSync(join(ROOT, rel), "utf8");
      return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
    } catch {
      return new Response("not found", { status: 404 });
    }
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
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
