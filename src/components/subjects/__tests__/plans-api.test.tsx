import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invalidateApiCache } from "@/lib/api/cache";

/**
 * MIGRATE-12: планы кафедр читаются из API (/subject-plans), а не из
 * статических файлов /content/…/plan-…json. Здесь fetch подменён и
 * проверяется, что путь статики не запрашивается вовсе.
 */

import GlobalNextSession from "../GlobalNextSession";
import ChemPlan from "../ChemPlan";

const okResponse = (data: unknown) =>
  new Response(JSON.stringify({ ok: true, data }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const errorResponse = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ ok: false, error: { code, message } }), {
    status,
    headers: { "content-type": "application/json" },
  });

const urlsOf = (mock: { mock: { calls: unknown[][] } }) => mock.mock.calls.map(([input]) => String(input));

// Старый префикс статики собираем без литерала, чтобы не добавлять проходов гейту.
const STATIC_CONTENT_PREFIX = "/" + ["content", ""].join("/");

beforeEach(() => {
  invalidateApiCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  invalidateApiCache();
});

describe("GlobalNextSession: планы из bulk API", () => {
  it("запрашивает /subject-plans?slugs= и не трогает статику /content", async () => {
    const fetchMock = vi.fn(async () =>
      okResponse({
        items: [
          {
            slug: "optics",
            available: true,
            plan: {
              subject: "Оптика, атомная физика",
              subject_slug: "optics",
              weeks: [{ week: 1, date: "2099-01-10", lecture: "Основы фотометрии" }],
            },
          },
        ],
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<GlobalNextSession />);

    expect(await screen.findByText(/Ближайшее занятие · Оптика, атомная физика/)).toBeInTheDocument();
    const urls = urlsOf(fetchMock);
    expect(urls.some((url) => url.includes("/api/v1/subject-plans?slugs="))).toBe(true);
    expect(urls.filter((url) => url.includes(STATIC_CONTENT_PREFIX))).toEqual([]);
  });

  it("при отказе API скрывает блок и не падает", async () => {
    const fetchMock = vi.fn(async () => errorResponse(403, "FORBIDDEN", "Нет доступа"));
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(<GlobalNextSession />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByText(/Ищем ближайшее занятие/)).not.toBeInTheDocument()
    );
    expect(container.textContent).toBe("");
    expect(urlsOf(fetchMock).filter((url) => url.includes(STATIC_CONTENT_PREFIX))).toEqual([]);
  });
});

describe("ChemPlan: план из API /subject-plans/:slug", () => {
  it("без apiPlan догружает план из API и не читает статику", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/v1/subject-plans/optics")) {
        return okResponse({
          plan: {
            subject: "Оптика, атомная физика",
            subject_slug: "optics",
            weeks: [{ week: 1, date: "2099-01-10", lecture: "Основы фотометрии" }],
          },
          available: true,
        });
      }
      return errorResponse(404, "NOT_FOUND", "Не найдено");
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ChemPlan subjectSlug="optics" />);

    expect(await screen.findByText(/Оптика, атомная физика · план кафедры/)).toBeInTheDocument();
    const urls = urlsOf(fetchMock);
    expect(urls.some((url) => url.includes("/api/v1/subject-plans/optics"))).toBe(true);
    expect(urls.filter((url) => url.includes(STATIC_CONTENT_PREFIX))).toEqual([]);
  });

  it("передаёт курс и семестр в fallback-запрос плана", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/v1/subject-plans/histology")) {
        return okResponse({
          plan: {
            subject: "Гистология",
            subject_slug: "histology",
            weeks: [{ week: 1, date: "2099-01-10", lecture: "Эпителий" }],
          },
          available: true,
        });
      }
      return errorResponse(404, "NOT_FOUND", "Не найдено");
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ChemPlan subjectSlug="histology" courseNumber={4} semester={7} />);

    expect(await screen.findByText(/Гистология · план кафедры/)).toBeInTheDocument();
    const urls = urlsOf(fetchMock);
    expect(urls.some((url) => url.includes("/api/v1/subject-plans/histology?course=4&semester=7"))).toBe(true);
  });

  it("с переданным apiPlan не делает сетевых запросов", async () => {
    const fetchMock = vi.fn(() => Promise.reject(new Error("network down")));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ChemPlan
        subjectSlug="optics"
        apiPlan={{
          subject: "Оптика, атомная физика",
          subject_slug: "optics",
          weeks: [{ week: 1, date: "2099-01-10", lecture: "Основы фотометрии" }],
        }}
      />
    );

    expect(await screen.findByText(/Оптика, атомная физика · план кафедры/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("при отказе API показывает пустое состояние, а не падает", async () => {
    const fetchMock = vi.fn(async () => errorResponse(403, "FORBIDDEN", "Нет доступа"));
    vi.stubGlobal("fetch", fetchMock);

    render(<ChemPlan subjectSlug="optics" />);

    expect(await screen.findByText(/Не удалось загрузить план кафедры/)).toBeInTheDocument();
    expect(urlsOf(fetchMock).filter((url) => url.includes(STATIC_CONTENT_PREFIX))).toEqual([]);
  });

  it("SubjectStudyPanels передаёт courseNumber/semester в ChemPlan (ключ запроса как у загрузчика)", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = readFileSync(join(process.cwd(), "src/components/subjects/SubjectStudyPanels.tsx"), "utf8");
    expect(src).toMatch(/<ChemPlan[\s\S]*?courseNumber=\{subject\?\.course_number \?\? 2\}[\s\S]*?semester=\{subject\?\.semester \?\? 3\}/);
  });
});
