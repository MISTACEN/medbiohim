import { afterEach, describe, expect, it, vi } from "vitest";

import { ContentLoadError, contentLoadMessage, fetchContentJson } from "@/lib/content-json";

/**
 * B-138: сообщение об ошибке контентного JSON было техническим
 * («Не удалось загрузить материал (404)») и в узком блоке обрезалось до
 * «(4…». Текст должен объяснять причину по-русски и подсказывать действие,
 * а код ответа остаётся в поле ошибки для лога.
 */
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("B-138: текст ошибки материала", () => {
  it("не содержит технического кода и подсказывает действие", () => {
    for (const status of [401, 403, 404, 500]) {
      const text = contentLoadMessage(status);
      expect(text).not.toMatch(/\(\d{3}\)/);
      expect(text).toMatch(/[А-Яа-яЁё]/);
    }
    expect(contentLoadMessage(404)).toMatch(/Обновите страницу/);
  });

  it("fetchContentJson отдаёт ContentLoadError со статусом для лога", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404 }) as unknown as Response));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(fetchContentJson("/api/v1/content-collections/demo")).rejects.toMatchObject({
      name: "ContentLoadError",
      status: 404,
      message: contentLoadMessage(404),
    });
    expect(log).toHaveBeenCalledWith("[content-json]", "/api/v1/content-collections/demo", 404);

    const error = await fetchContentJson("/api/v1/content-collections/x.json").catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ContentLoadError);
    expect(String((error as Error).message)).not.toContain("(404)");
  });
});
