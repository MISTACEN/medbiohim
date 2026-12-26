import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * MIGRATE-15, Wave 2 + W8: каталог legacy MC и все банки (включая архивные
 * `chem-archive-*` / `orgchem-chem-kinetics`, опубликованные в W8) приходят из
 * API (`public.tests`, `source_key=portal_mc_test:*`); статический
 * `mc-index.json` и файлы `mc-<id>.json` в рантайме больше не читаются.
 * Архивные банки в ленте каталога не показываются (решение bd16c89d), но
 * открываются по прямой ссылке (`?mc=chem-archive-l1`) через API.
 */
const CATALOG = {
  ok: true,
  data: {
    items: [
      { id: "api-history", title: "История", source_key: "portal_mc_test:history-hist-intro", subject_slug: "history", subject_name: "История", questions_count: 7, order_index: 2 },
      { id: "api-phys", title: "Механика", source_key: "portal_mc_test:physics-phys-mech", subject_slug: "mechanics_electricity", subject_name: "Механика, электричество", questions_count: 10, order_index: 1 },
      { id: "api-chem", title: "Химия", source_key: "portal_mc_test:chem-archive-l1", subject_slug: "chemistry_organic_physical", subject_name: "Химия", questions_count: 3, order_index: 3 },
      { id: "other", title: "Не портал", source_key: "phys_full:blood", subject_slug: "physiology", subject_name: "Физиология", questions_count: 5, order_index: 0 },
    ],
  },
};

const DETAIL = {
  ok: true,
  data: {
    test: { title: "Механика (из API)", subject_name: "Механика, электричество", course_number: 1, semester: 2 },
    questions: [
      { id: "q1", text: "Первый вопрос", type: "mcq", options: [{ key: "a", label: "Альфа" }, { key: "b", label: "Бета" }], answer_indexes: [1], answer: "Бета", explanation: "Разбор" },
      { id: "q2", text: "Второй вопрос", type: "open", options: [], is_closed: false, answer: "42" },
    ],
  },
};

const ARCHIVE_DETAIL = {
  ok: true,
  data: {
    test: { title: "Архив заданий · Занятие 1", subject_name: "Химия" },
    questions: [
      { id: "I-1", text: "Архивный вопрос", type: "mcq", options: [{ key: "a", label: "а" }, { key: "b", label: "б" }], answer_indexes: [0], answer: "а" },
    ],
  },
};

let urls: string[] = [];

function stubFetch(handler: (url: string) => Response | null) {
  const mock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    urls.push(url);
    const response = handler(url);
    if (response) return response;
    return new Response("not found", { status: 404 });
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });

async function loadPortalContent() {
  vi.resetModules();
  return import("@/lib/portalContent");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  urls = [];
});

describe("portalContent: legacy MC из API (MIGRATE-15, Wave 2)", () => {
  it("loadMcIndex собирает каталог из /tests (portal_mc_test:*) и не читает mc-index.json", async () => {
    stubFetch((url) => (url.includes("/tests?") ? json(CATALOG) : null));
    const { loadMcIndex } = await loadPortalContent();

    const index = await loadMcIndex();

    // chem-archive-l1 есть в API-каталоге (опубликован в W8), но лента его не показывает (bd16c89d)
    expect(index.tests.map((t) => t.id)).toEqual(["physics-phys-mech", "history-hist-intro"]);
    expect(urls.some((u) => u.includes("/api/v1/tests?limit=500"))).toBe(true);
    expect(urls.some((u) => u.includes("/content/"))).toBe(false);
  });

  it("loadMcIndex не подменяет отказ API статическим файлом", async () => {
    stubFetch(() => null);
    const { loadMcIndex } = await loadPortalContent();

    await expect(loadMcIndex()).rejects.toThrow(/Каталог тестов недоступен/);
    expect(urls.some((u) => u.includes("/content/portals/mc-index.json"))).toBe(false);
  });

  it("loadMcTest берёт основной банк из API и не читает статику", async () => {
    stubFetch((url) => {
      if (url.includes("/tests/")) return json(DETAIL);
      if (url.includes("/tests?")) return json(CATALOG);
      return null;
    });
    const { loadMcTest } = await loadPortalContent();

    const bank = await loadMcTest("physics-phys-mech");

    expect(bank.title).toBe("Механика (из API)");
    expect(bank.subject).toBe("Механика, электричество");
    expect(bank.questions).toEqual([
      { id: "q1", text: "Первый вопрос", options: ["Альфа", "Бета"], kind: "choice", correct: 1, answer: "Бета", note: "Разбор", image: undefined },
      { id: "q2", text: "Второй вопрос", options: [], kind: "text", answer: "42", acceptedAnswers: ["42"], note: undefined, image: undefined },
    ]);
    expect(urls.some((u) => u.includes("/api/v1/tests/api-phys?view=bank&mode=solution"))).toBe(true);
    expect(urls.some((u) => u.includes("/content/"))).toBe(false);
  });

  it("loadMcTest не откатывается на файл, если API не отдал вопросы основного банка", async () => {
    stubFetch((url) => (url.includes("/tests?") ? json(CATALOG) : null));
    const { loadMcTest } = await loadPortalContent();

    await expect(loadMcTest("physics-phys-mech")).rejects.toThrow(/недоступен/);
    expect(urls.some((u) => u.includes("/content/portals/mc-physics-phys-mech.json"))).toBe(false);
  });

  it("loadMcTest открывает архивный банк через API (опубликован, W8) и не читает статику", async () => {
    stubFetch((url) => {
      if (url.includes("/tests/api-chem")) return json(ARCHIVE_DETAIL);
      if (url.includes("/tests?")) return json(CATALOG);
      return null;
    });
    const { loadMcTest, loadMcIndex } = await loadPortalContent();

    const index = await loadMcIndex();
    expect(index.tests.map((t) => t.id)).not.toContain("chem-archive-l1");

    const bank = await loadMcTest("chem-archive-l1");
    expect(bank.title).toBe("Архив заданий · Занятие 1");
    expect(bank.questions[0]).toMatchObject({ id: "I-1", text: "Архивный вопрос", options: ["а", "б"], correct: 0 });
    expect(urls.some((u) => u.includes("/api/v1/tests/api-chem?view=bank&mode=solution"))).toBe(true);
    expect(urls.some((u) => u.includes("/content/"))).toBe(false);
  });

  it("loadMcTest: неизвестный id отклоняется, статический файл не запрашивается", async () => {
    stubFetch((url) => (url.includes("/tests?") ? json(CATALOG) : null));
    const { loadMcTest } = await loadPortalContent();

    await expect(loadMcTest("no-such-bank")).rejects.toThrow(/не найден/);
    expect(urls.some((u) => u.includes("/content/"))).toBe(false);
  });
});
