import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

import { loadSectionShards, resetKnowledgeCache, searchKnowledge } from "../index";
import type { KnowledgeManifest, KnowledgeShard } from "../types";

/**
 * Реестр разделов коллоквиума называет раздел `krov`, а индекс — `krov-endokrin`.
 * Пока алиаса не было, тьютор с открытым разделом крови получал пустую выдачу:
 * точного имени `krov` в манифесте нет. Тест держит оба случая — «продолжение
 * имени» находится, а чужой раздел (`cns-motor`) не подмешивается.
 */
const manifest: KnowledgeManifest = {
  version: 1,
  subjects: {
    physiology: {
      chunks: 2,
      shards: [
        { id: "krov-endokrin", title: "Кровь", file: "physiology/krov-endokrin.json", chunks: 1 },
        { id: "cns-motor", title: "ЦНС моторика", file: "physiology/cns-motor.json", chunks: 1 },
      ],
    },
  },
};

function chunk(id: string, text: string, section: string): KnowledgeShard["chunks"][number] {
  return {
    id,
    subject: "physiology",
    section,
    source: { kind: "lecture", title: `Лекция ${section}`, file: `lectures/physiology/${section}.md`, url: "/lectures/x" },
    text,
  };
}

const shards: Record<string, KnowledgeShard> = {
  "/content/knowledge/manifest.json": { chunks: [] } as never,
  "/content/knowledge/physiology/krov-endokrin.json": { chunks: [chunk("k1", "Гемоглобин переносит кислород, эритроциты крови", "krov-endokrin")] },
  "/content/knowledge/physiology/cns-motor.json": { chunks: [chunk("c1", "Мотонейрон управляет мышечным волокном", "cns-motor")] },
};

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  resetKnowledgeCache();
  fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input).replace(/^.*\/content\/knowledge/, "/content/knowledge");
    if (url.endsWith("/manifest.json")) {
      return new Response(JSON.stringify(manifest), { status: 200, headers: { "content-type": "application/json" } });
    }
    const body = shards[url];
    if (!body) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("раздел в реестре и в индексе называются по-разному", () => {
  it("krov находит шард krov-endokrin", async () => {
    const loaded = await loadSectionShards("physiology", "krov");
    expect(loaded).toHaveLength(1);
    expect(loaded[0].chunks[0].id).toBe("k1");
  });

  it("поиск с section=krov возвращает фрагмент крови", async () => {
    const results = await searchKnowledge({ subject: "physiology", sectionId: "krov", query: "гемоглобин эритроциты кислород" });
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].text).toContain("Гемоглобин");
  });

  it("похожий, но другой раздел не подмешивается", async () => {
    const loaded = await loadSectionShards("physiology", "cns");
    expect(loaded).toHaveLength(0);
  });
});
