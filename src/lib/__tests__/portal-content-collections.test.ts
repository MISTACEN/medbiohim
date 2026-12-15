import { afterEach, describe, expect, it, vi } from "vitest";
import { loadLectureSet, restoreCollectionPayload } from "@/lib/portalContent";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("portalContent: чтение коллекций из API", () => {
  it("собирает исходный набор из metadata.rest и элементов", () => {
    const restored = restoreCollectionPayload<{ subject: string; items: { id: string }[] }>({
      collection: { metadata: { rest: { subject: "Биология" }, source_keys: ["subject", "items"] } },
      items: [{ data: { id: "lec-1" } }, { data: { id: "lec-2" } }],
    });
    expect(restored).toEqual({ subject: "Биология", items: [{ id: "lec-1" }, { id: "lec-2" }] });
  });

  it("возвращает документ целиком, если он сохранён одним элементом", () => {
    const doc = { subject: "Химия", tests: [], tickets: [], cheatHtml: "<p>x</p>" };
    const restored = restoreCollectionPayload<typeof doc>({
      collection: { metadata: { rest: {}, source_keys: ["subject", "tests", "tickets", "cheatHtml"] } },
      items: [{ data: doc }],
    });
    expect(restored).toEqual(doc);
  });

  it("loadLectureSet берёт набор из API, если маршрут доступен", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (decodeURIComponent(String(url)).includes("/content-collections/lecture-set:bio")) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              collection: { metadata: { rest: { subject: "Биология" }, source_keys: ["subject", "items"] } },
              items: [{ data: { id: "x", title: "Лекция", html: "<h2>Заголовок</h2>" } }],
            },
          }),
          { status: 200 },
        );
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const set = await loadLectureSet("bio");
    expect(set.subject).toBe("Биология");
    expect(set.items[0]?.id).toBe("x");
    expect(decodeURIComponent(String(fetchMock.mock.calls[0]?.[0]))).toContain("/content-collections/lecture-set:bio");
  });
});
