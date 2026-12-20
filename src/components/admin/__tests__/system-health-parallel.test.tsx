import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SystemHealth } from "../SystemHealth";

/**
 * B-018: `/admin/system` стоил 7 890 мс, потому что шесть независимых проверок
 * шли строго друг за другом и складывали таймауты. Тест держит все запросы
 * незавершёнными: последовательная реализация успела бы начать только первый.
 */
describe("здоровье системы проверяет независимые узлы параллельно (B-018)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("все проверки стартуют до первого ответа", async () => {
    const started: string[] = [];
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      started.push(String(input));
      return gate.then(
        () =>
          new Response(JSON.stringify({ ok: true, data: { migrated: true, sections: [], total_guides: 1, total_cards: 2, items: [], total: 0, answered: 0 } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SystemHealth />);

    await waitFor(() => expect(started.length).toBe(6));
    // каждый узел запрошен ровно один раз
    expect(new Set(started).size).toBe(6);
    // MIGRATE-15: манифест — через API, статика /content/** не запрашивается.
    expect(started).toContain("/api/v1/admin/content/em-captions");
    expect(started.every((url) => url.startsWith("/api/v1/"))).toBe(true);

    release();
    await waitFor(() => expect(screen.getByText("Диагностикум подключён")).toBeInTheDocument());
    expect(screen.getAllByText("ок").length).toBeGreaterThan(0);
    expect(screen.getByText("Карточки препаратов")).toBeInTheDocument();
  });

  it("сетевой сбой одного узла не отменяет остальные проверки", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (String(input).includes("/api/v1/diagnosticum/sessions")) return Promise.reject(new TypeError("network down"));
      return Promise.resolve(
        new Response(JSON.stringify({ ok: true, data: {} }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SystemHealth />);

    await waitFor(() => expect(screen.getByText("История серий")).toBeInTheDocument());
    expect(screen.getByText("HTTP 0")).toBeInTheDocument();
    expect(screen.getByText("API отвечает")).toBeInTheDocument();
  });
});
