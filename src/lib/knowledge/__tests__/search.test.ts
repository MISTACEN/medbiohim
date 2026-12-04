import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  loadManifest,
  loadSectionShards,
  loadShard,
  loadSubjectShards,
  resetKnowledgeCache,
  searchKnowledge,
  tokenize,
} from "../index";
import type { KnowledgeChunk, KnowledgeManifest } from "../types";
import { buildKnowledgeIndex, MANIFEST_ROUTE, routesOf, serveJson, shardRoute } from "./fixtures";

// Индекс собирается из настоящих лекций physiology: cardio-01, resp-01, digest-01.
const fixture = buildKnowledgeIndex();
const routes = routesOf(fixture);

let fetchMock: ReturnType<typeof vi.fn>;

function calledUrls(): string[] {
  return fetchMock.mock.calls.map((call) => String(call[0]));
}

function jsonWarnSpy(): ReturnType<typeof vi.spyOn> {
  return vi.spyOn(console, "warn").mockImplementation(() => undefined);
}

beforeEach(() => {
  resetKnowledgeCache();
  fetchMock = vi.fn();
  fetchMock.mockImplementation(serveJson(routes));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("searchKnowledge(): BM25 на реальном тексте лекций", () => {
  it("поднимает фрагмент про лестницу Боудича первым", async () => {
    const results = await searchKnowledge({
      subject: "physiology",
      query: "лестница Боудича хроноинотропия закон частоты раздражения",
    });

    expect(results.length).toBeGreaterThan(0);
    expect(results[0].text).toContain("Боудича");
    expect(results[0].source.file).toBe("lectures/physiology/cardio-01.md");
    expect(results[0]).toHaveProperty("score");
    expect(results[0].score).toBeGreaterThan(0);
  });

  it("находит фрагмент из другой лекции про эффект Бора", async () => {
    const results = await searchKnowledge({
      subject: "physiology",
      query: "эффект Бора сдвиг кривой диссоциации оксигемоглобина ацидоз дифосфоглицерат",
    });

    expect(results.length).toBeGreaterThan(0);
    expect(results[0].text).toContain("Бора");
    expect(results[0].source.file).toBe("lectures/physiology/resp-01.md");
  });

  it("ищет по всем шардам предмета, но не тянет чужие лекции", async () => {
    const results = await searchKnowledge({
      subject: "physiology",
      query: "мукоцилиарный транспорт альвеолярные макрофаги лизоцим",
      limit: 3,
    });

    expect(results[0].source.file).toBe("lectures/physiology/resp-01.md");
    expect(results.every((item) => item.source.file.endsWith("resp-01.md"))).toBe(true);
  });

  it("с открытым разделом ищет только в его шарде", async () => {
    const results = await searchKnowledge({
      subject: "physiology",
      sectionId: "cardio",
      query: "потенциал действия автоматии сердца",
      limit: 10,
    });

    expect(results.length).toBeGreaterThan(0);
    expect(results.every((item) => item.source.file.endsWith("cardio-01.md"))).toBe(true);
  });

  it("не отдаёт ничего на запрос без совпадений", async () => {
    const results = await searchKnowledge({
      subject: "physiology",
      query: "квантовая хромодинамика адронный коллайдер",
    });

    expect(results).toEqual([]);
  });

  it("отсекает хвост порогом 0.35 от лучшего score", async () => {
    const query = "потенциал действия автоматии сердца пейсмекера";
    const loose = await searchKnowledge({ subject: "physiology", query, minScoreRatio: 0, limit: 50 });
    const strict = await searchKnowledge({ subject: "physiology", query, limit: 50 });

    expect(loose.length).toBeGreaterThan(strict.length);
    expect(strict.length).toBeGreaterThan(0);
    const best = strict[0].score;
    for (const item of strict) expect(item.score).toBeGreaterThanOrEqual(best * 0.349);
    expect(strict.map((item) => item.id)).toEqual(
      loose.slice(0, strict.length).map((item) => item.id)
    );
  });

  it("уважает limit", async () => {
    const results = await searchKnowledge({
      subject: "physiology",
      query: "сердце кровь дыхание",
      minScoreRatio: 0,
      limit: 2,
    });

    expect(results.length).toBeLessThanOrEqual(2);
  });

  it("поддерживает позиционный вызов тьютора (query, options)", async () => {
    const results = await searchKnowledge("эффект Бора оксигемоглобин", {
      subject: "physiology",
      section: "resp",
      limit: 2,
    });

    expect(results[0].source.file).toBe("lectures/physiology/resp-01.md");
  });
});

describe("загрузка шардов и кэш", () => {
  it("повторный loadShard не перезапрашивает файл", async () => {
    const first = await loadShard("physiology", "cardio");
    const second = await loadShard("physiology", "cardio");

    expect(first).not.toBeNull();
    expect(second).toBe(first);
    const shardCalls = calledUrls().filter((url) => url === shardRoute("cardio"));
    expect(shardCalls).toHaveLength(1);
    // манифест тоже один раз
    expect(calledUrls().filter((url) => url === MANIFEST_ROUTE)).toHaveLength(1);
  });

  it("повторный поиск не ходит в сеть", async () => {
    const options = { subject: "physiology", query: "потенциал действия пейсмекера" } as const;

    await searchKnowledge(options);
    const afterFirst = calledUrls().length;
    await searchKnowledge(options);

    expect(calledUrls().length).toBe(afterFirst);
  });

  it("параллельные вызовы делят один запрос манифеста", async () => {
    await Promise.all([
      loadManifest(),
      loadManifest(),
      loadShard("physiology", "resp"),
      searchKnowledge({ subject: "physiology", query: "дыхание" }),
    ]);

    expect(calledUrls().filter((url) => url === MANIFEST_ROUTE)).toHaveLength(1);
    expect(calledUrls().filter((url) => url === shardRoute("resp"))).toHaveLength(1);
  });
});

describe("устойчивость к отсутствию и порче индекса", () => {
  it("нет манифеста — пустой результат без исключения и без warn", async () => {
    const warn = jsonWarnSpy();
    fetchMock.mockImplementation(serveJson({}));

    const results = await searchKnowledge({ subject: "physiology", query: "потенциал действия" });

    expect(results).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    expect(await loadManifest()).toBeNull();
  });

  it("битый JSON шарда — пусто и один warn на весь сеанс", async () => {
    const warn = jsonWarnSpy();
    fetchMock.mockImplementation(
      serveJson({ [MANIFEST_ROUTE]: fixture.manifest, [shardRoute("cardio")]: "{ это не json" })
    );

    const first = await searchKnowledge({
      subject: "physiology",
      sectionId: "cardio",
      query: "потенциал действия",
    });
    const second = await searchKnowledge({
      subject: "physiology",
      sectionId: "cardio",
      query: "сердечный цикл",
    });

    expect(first).toEqual([]);
    expect(second).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("битый манифест — пусто и один warn", async () => {
    const warn = jsonWarnSpy();
    fetchMock.mockImplementation(serveJson({ [MANIFEST_ROUTE]: "<html>404</html>" }));

    expect(await searchKnowledge({ subject: "physiology", query: "сердце" })).toEqual([]);
    expect(await searchKnowledge({ subject: "physiology", query: "кровь" })).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("манифест без нужного раздела — пусто, без warn", async () => {
    const warn = jsonWarnSpy();
    fetchMock.mockImplementation(serveJson({ [MANIFEST_ROUTE]: fixture.manifest }));

    expect(await loadShard("physiology", "no-such-section")).toBeNull();
    expect(await loadShard("histology", "cns")).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it("таймаут запроса возвращает null и не бросает", async () => {
    fetchMock.mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError"))
          );
        })
    );

    const startedAt = Date.now();
    const manifest = await loadManifest({ timeoutMs: 25 });

    expect(manifest).toBeNull();
    expect(Date.now() - startedAt).toBeLessThan(2_000);
  });

  it("передаёт в fetch AbortSignal с таймаутом", async () => {
    await loadManifest();

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.headers).toMatchObject({ Accept: "application/json" });
  });
});

describe("tokenize(): русская нормализация", () => {
  it("приводит ё к е и снимает частые окончания", () => {
    expect(tokenize("Лёгкие")).toEqual(tokenize("легких"));
    expect(tokenize("потенциалы действия")).toEqual(tokenize("потенциал действия"));
    expect(tokenize("сердцем")).toEqual(tokenize("сердца"));
  });

  it("выбрасывает предлоги и числа", () => {
    expect(tokenize("что такое 2,3-дифосфоглицерат в крови")).toEqual(
      expect.arrayContaining(["дифосфоглицерат"])
    );
    expect(tokenize("что такое")).toEqual([]);
  });
});

/**
 * Большой раздел нарезан на части (`cardio`, `cardio-2`). Делим настоящие
 * лекционные чанки пополам — так тест проверяет именно склейку частей,
 * а не выдуманный текст.
 */
const cardioChunks = fixture.shards.cardio.chunks;
const HALF = Math.ceil(cardioChunks.length / 2);
const cardioParts: { first: KnowledgeChunk[]; second: KnowledgeChunk[] } = {
  first: cardioChunks.slice(0, HALF),
  second: cardioChunks.slice(HALF),
};

function partedManifest(parts: { first: KnowledgeChunk[]; second: KnowledgeChunk[] }): KnowledgeManifest {
  return {
    version: 1,
    subjects: {
      physiology: {
        chunks: parts.first.length + parts.second.length,
        shards: [
          {
            id: "cardio",
            title: "Кровообращение",
            file: "physiology/cardio.json",
            chunks: parts.first.length,
          },
          {
            id: "cardio-2",
            title: "Кровообращение (часть 2)",
            file: "physiology/cardio-2.json",
            chunks: parts.second.length,
          },
        ],
      },
    },
  };
}

/** Вторая часть — объект, строка (битый JSON) или отсутствие маршрута. */
function partedRoutes(second: unknown = { chunks: cardioParts.second }) {
  return {
    [MANIFEST_ROUTE]: partedManifest(cardioParts),
    [shardRoute("cardio")]: { chunks: cardioParts.first },
    [shardRoute("cardio-2")]: second,
  };
}

/** Запрос из начала чанка: гарантированно попадает в нужный фрагмент. */
function queryFrom(chunk: KnowledgeChunk): string {
  return chunk.text.split(/\s+/).slice(0, 12).join(" ");
}

describe("раздел из нескольких шардов", () => {
  it("находит чанк из второй части при поиске в разделе", async () => {
    fetchMock.mockImplementation(serveJson(partedRoutes()));
    const target = cardioParts.second[0];

    const results = await searchKnowledge({
      subject: "physiology",
      sectionId: "cardio",
      query: queryFrom(target),
      minScoreRatio: 0,
      limit: 10,
    });

    expect(cardioParts.second.length).toBeGreaterThan(0);
    expect(results.map((item) => item.id)).toContain(target.id);
  });

  it("ищет по предмету, не теряя части", async () => {
    fetchMock.mockImplementation(serveJson(partedRoutes()));
    const target = cardioParts.second[0];

    const shards = await loadSubjectShards("physiology");
    expect(shards).toHaveLength(2);

    const results = await searchKnowledge({
      subject: "physiology",
      query: queryFrom(target),
      minScoreRatio: 0,
      limit: 10,
    });
    expect(results.map((item) => item.id)).toContain(target.id);
  });

  it("loadSectionShards склеивает все части и кэширует раздел целиком", async () => {
    fetchMock.mockImplementation(serveJson(partedRoutes()));

    const first = await loadSectionShards("physiology", "cardio");
    expect(first.map((shard) => shard.chunks.length)).toEqual([
      cardioParts.first.length,
      cardioParts.second.length,
    ]);

    // Со страницы части 2 — тот же кэш, без новых запросов.
    const viaPart = await loadSectionShards("physiology", "cardio-2");
    expect(viaPart).toBe(first);
    expect(calledUrls().filter((url) => url === shardRoute("cardio"))).toHaveLength(1);
    expect(calledUrls().filter((url) => url === shardRoute("cardio-2"))).toHaveLength(1);
    expect(calledUrls().filter((url) => url === MANIFEST_ROUTE)).toHaveLength(1);

    // `loadShard` остаётся однокардовым: только для совместимости.
    const single = await loadShard("physiology", "cardio");
    expect(single?.chunks.length).toBe(cardioParts.first.length);
  });

  it("параллельные вызовы делят запросы частей и манифеста", async () => {
    fetchMock.mockImplementation(serveJson(partedRoutes()));

    await Promise.all([
      loadSectionShards("physiology", "cardio"),
      loadSectionShards("physiology", "cardio-2"),
      searchKnowledge({ subject: "physiology", sectionId: "cardio", query: "потенциал действия" }),
    ]);

    expect(calledUrls().filter((url) => url === MANIFEST_ROUTE)).toHaveLength(1);
    expect(calledUrls().filter((url) => url === shardRoute("cardio"))).toHaveLength(1);
    expect(calledUrls().filter((url) => url === shardRoute("cardio-2"))).toHaveLength(1);
  });

  it("битая вторая часть — первая продолжает искать, без исключения", async () => {
    const warn = jsonWarnSpy();
    fetchMock.mockImplementation(serveJson(partedRoutes("{ это не json")));
    const target = cardioParts.first[0];

    const results = await searchKnowledge({
      subject: "physiology",
      sectionId: "cardio",
      query: queryFrom(target),
      minScoreRatio: 0,
      limit: 10,
    });

    expect(results.length).toBeGreaterThan(0);
    const firstIds = new Set(cardioParts.first.map((chunk) => chunk.id));
    expect(results.every((item) => firstIds.has(item.id))).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("второй части нет в манифесте — раздел из одной части работает", async () => {
    const manifest = partedManifest(cardioParts);
    manifest.subjects.physiology.shards = manifest.subjects.physiology.shards.slice(0, 1);
    fetchMock.mockImplementation(
      serveJson({ [MANIFEST_ROUTE]: manifest, [shardRoute("cardio")]: { chunks: cardioParts.first } })
    );
    const target = cardioParts.first[0];

    const results = await searchKnowledge({
      subject: "physiology",
      sectionId: "cardio",
      query: queryFrom(target),
      minScoreRatio: 0,
      limit: 10,
    });

    expect(results.map((item) => item.id)).toContain(target.id);
    expect(calledUrls().filter((url) => url === shardRoute("cardio-2"))).toHaveLength(0);
  });

  it("нет манифеста — поиск в разделе даёт пусто и не бросает", async () => {
    const warn = jsonWarnSpy();
    fetchMock.mockImplementation(serveJson({}));

    expect(
      await searchKnowledge({
        subject: "physiology",
        sectionId: "cardio",
        query: "потенциал действия",
      })
    ).toEqual([]);
    expect(await loadSectionShards("physiology", "cardio")).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("пустая вторая часть не ломает корпус и IDF", async () => {
    fetchMock.mockImplementation(serveJson(partedRoutes({ chunks: [] })));
    const target = cardioParts.first[0];

    const shards = await loadSectionShards("physiology", "cardio");
    expect(shards).toHaveLength(2);
    expect(shards[1].chunks).toEqual([]);

    const results = await searchKnowledge({
      subject: "physiology",
      sectionId: "cardio",
      query: queryFrom(target),
      minScoreRatio: 0,
      limit: 10,
    });

    expect(results.length).toBeGreaterThan(0);
    for (const item of results) {
      expect(Number.isFinite(item.score)).toBe(true);
      expect(item.score).toBeGreaterThan(0);
    }
  });
});
