import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

import { loadSectionShards, resetKnowledgeCache, searchKnowledge } from "../index";
import type { KnowledgeManifest, KnowledgeShard } from "../types";
import { endpoints } from "@/lib/endpoints";

/**
 * Реестр разделов коллоквиума называет раздел `krov`, а индекс — `krov-endokrin`.
 * Пока алиаса не было, тьютор с открытым разделом крови получал пустую выдачу:
 * точного имени `krov` в манифесте нет. Тест держит оба случая — «продолжение
 * имени» находится, а чужой раздел (`cns-motor`) не подмешивается.
 *
 * MIGRATE-15 Wave 3: индекс приходит из API, поэтому мокается транспорт
 * `api()`, а не глобальный fetch.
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

const MANIFEST_PATH = endpoints.content.knowledgeManifest();
const shards: Record<string, unknown> = {
  [MANIFEST_PATH]: manifest,
  [endpoints.content.knowledgeShard("physiology", "krov-endokrin")]: {
    chunks: [chunk("k1", "Гемоглобин переносит кислород, эритроциты крови", "krov-endokrin")],
  },
  [endpoints.content.knowledgeShard("physiology", "cns-motor")]: {
    chunks: [chunk("c1", "Мотонейрон управляет мышечным волокном", "cns-motor")],
  },
};

const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", () => ({ api: apiMock }));
vi.mock("@/lib/auth/session", () => ({ hasSessionMarker: () => true }));

beforeEach(() => {
  resetKnowledgeCache();
  apiMock.mockReset();
  apiMock.mockImplementation(async (path: string) => {
    const body = shards[path];
    if (body === undefined) {
      return { ok: false, error: { code: "NOT_FOUND", message: "нет записи" }, requestId: "test" };
    }
    return { ok: true, data: body, requestId: "test" };
  });
});

afterEach(() => {
  vi.restoreAllMocks();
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
