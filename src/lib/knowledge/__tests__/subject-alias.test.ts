import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

import {
  canonicalKnowledgeSubject,
  loadSubjectShards,
  resetKnowledgeCache,
  searchKnowledge,
} from "../index";
import type { KnowledgeManifest, KnowledgeShard } from "../types";
import { endpoints } from "@/lib/endpoints";

/**
 * В реестре предметов slug кириллический (`математический_анализ`), а индекс
 * знаний хранит предмет под латинским ключом (`matematicheskiy_analiz`).
 * Пока алиаса не было, manifest lookup давал промах и worker отвечал 422 —
 * у мат.анализа не было материалов. Тест держит алиас на клиенте и то, что
 * латинские ключи и неизвестные slug-и не затронуты.
 */
const MATH_KEY = "matematicheskiy_analiz";
const MATH_SLUG = "математический_анализ";

const manifest: KnowledgeManifest = {
  version: 1,
  subjects: {
    [MATH_KEY]: {
      chunks: 2,
      shards: [
        { id: "portal", title: "Портал", file: `${MATH_KEY}/portal.json`, chunks: 1 },
        { id: "midterm", title: "Коллоквиум", file: `${MATH_KEY}/midterm.json`, chunks: 1 },
      ],
    },
    physiology: {
      chunks: 1,
      shards: [{ id: "cns", title: "ЦНС", file: "physiology/cns.json", chunks: 1 }],
    },
  },
};

function chunk(id: string, subject: string, section: string, text: string): KnowledgeShard["chunks"][number] {
  return {
    id,
    subject,
    section,
    source: { kind: "lecture", title: `Лекция ${section}`, file: `lectures/${subject}/${section}.md`, url: "/lectures/x" },
    text,
  };
}

const MANIFEST_PATH = endpoints.content.knowledgeManifest();
const shards: Record<string, unknown> = {
  [MANIFEST_PATH]: manifest,
  [endpoints.content.knowledgeShard(MATH_KEY, "portal")]: {
    chunks: [chunk("m1", MATH_KEY, "portal", "Предел функции и непрерывность отображения")],
  },
  [endpoints.content.knowledgeShard(MATH_KEY, "midterm")]: {
    chunks: [chunk("m2", MATH_KEY, "midterm", "Производная сложной функции, предел и определённый интеграл")],
  },
  [endpoints.content.knowledgeShard("physiology", "cns")]: {
    chunks: [chunk("c1", "physiology", "cns", "Мотонейрон управляет мышечным волокном и сокращением")],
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

describe("канонический ключ предмета знаний", () => {
  it("canonicalKnowledgeSubject: trim, алиас, иначе как есть", () => {
    expect(canonicalKnowledgeSubject(MATH_SLUG)).toBe(MATH_KEY);
    expect(canonicalKnowledgeSubject(` ${MATH_SLUG} `)).toBe(MATH_KEY);
    expect(canonicalKnowledgeSubject(MATH_KEY)).toBe(MATH_KEY);
    expect(canonicalKnowledgeSubject("physiology")).toBe("physiology");
    expect(canonicalKnowledgeSubject("неизвестный_предмет")).toBe("неизвестный_предмет");
  });

  it("loadSubjectShards по кириллическому slug ходит в matematicheskiy_analiz", async () => {
    const loaded = await loadSubjectShards(MATH_SLUG);
    expect(loaded).toHaveLength(2);
    expect(loaded.map((shard) => shard.chunks[0].id).sort()).toEqual(["m1", "m2"]);

    const paths = apiMock.mock.calls.map(([path]) => String(path));
    expect(paths).toContain(endpoints.content.knowledgeShard(MATH_KEY, "portal"));
    expect(paths).toContain(endpoints.content.knowledgeShard(MATH_KEY, "midterm"));
    expect(paths.every((path) => !path.includes(encodeURIComponent(MATH_SLUG)) && !path.includes(MATH_SLUG))).toBe(true);
  });

  it("searchKnowledge по кириллическому slug находит шарды мат.анализа", async () => {
    const results = await searchKnowledge({ subject: MATH_SLUG, query: "предел функции производная" });
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((item) => item.text.includes("Предел функции"))).toBe(true);
  });

  it("латинский ключ предмета не затронут", async () => {
    const results = await searchKnowledge({ subject: MATH_KEY, query: "производная сложной функции" });
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].text).toContain("Производная");

    resetKnowledgeCache();
    apiMock.mockClear();
    const physiology = await searchKnowledge({ subject: "physiology", query: "мотонейрон волокно" });
    expect(physiology.length).toBeGreaterThan(0);
    const paths = apiMock.mock.calls.map(([path]) => String(path));
    expect(paths).toContain(endpoints.content.knowledgeShard("physiology", "cns"));
  });

  it("неизвестный кириллический slug остаётся без материалов", async () => {
    apiMock.mockClear();
    const results = await searchKnowledge({ subject: "неизвестный_предмет", query: "предел функции производная" });
    expect(results).toEqual([]);
    const paths = apiMock.mock.calls.map(([path]) => String(path));
    expect(paths.filter((path) => path !== MANIFEST_PATH)).toEqual([]);
  });
});
