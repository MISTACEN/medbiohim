import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { invalidateApiCache } from "@/lib/api/cache";
import { PacksPanel } from "../PacksPanel";

/**
 * OS-CAT-04: предмет пака карточек.
 *
 * Раньше предмет печатали руками как slug. Теперь это select каталога:
 * выбранный `subject_id` и его слаг уходят в POST /card-packs, а фильтр списка
 * запрашивает `?subject_id=`.
 */

const SUBJECT_ID = "33333333-3333-4333-8333-333333333333";
const SUBJECTS = [{ id: SUBJECT_ID, name: "Химия", slug: "chemistry", course_number: 1 }];

function envelope(data: unknown) {
  return new Response(JSON.stringify({ ok: true, data, requestId: "test" }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init));
  vi.stubGlobal("fetch", fn);
  return fn;
}

function handlerFor(url: string, init?: RequestInit) {
  const method = String(init?.method || "GET").toUpperCase();
  if (url.startsWith("/api/v1/subjects")) return envelope({ items: SUBJECTS });
  if (url.startsWith("/api/v1/card-packs") && method === "POST") return envelope({ pack: { id: "pack-1" }, card_count: 1 });
  if (url.startsWith("/api/v1/card-packs")) return envelope({ items: [] });
  return envelope({ items: [] });
}

async function pickSubject(testId: string) {
  const select = await screen.findByTestId(testId);
  await waitFor(() => expect(within(select).getByRole("option", { name: /Химия/ })).toBeInTheDocument());
  fireEvent.change(select, { target: { value: SUBJECT_ID } });
  return select;
}

beforeEach(() => {
  invalidateApiCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  invalidateApiCache();
});

describe("PacksPanel: предмет пака (OS-CAT-04)", () => {
  it("select предмета заменяет ручной slug, subject_id и слаг уходят в POST /card-packs", async () => {
    const fetchMock = stubFetch(handlerFor);

    render(<PacksPanel />);
    expect(await screen.findByText("Паков пока нет")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Новый пак/ }));
    await pickSubject("card-packs-subject");

    fireEvent.change(screen.getByPlaceholderText("Название пака"), { target: { value: "Энтальпия" } });
    fireEvent.change(screen.getByPlaceholderText("Вопрос / термин"), { target: { value: "Энтальпия" } });
    fireEvent.change(screen.getByPlaceholderText("Ответ / определение"), { target: { value: "Теплота при постоянном давлении" } });
    fireEvent.click(screen.getByRole("button", { name: /Сохранить пак/ }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input, init]) => String(input) === "/api/v1/card-packs" && String(init?.method) === "POST"),
      ).toBe(true);
    });

    const posted = fetchMock.mock.calls.find(
      ([input, init]) => String(input) === "/api/v1/card-packs" && String(init?.method) === "POST",
    );
    const body = JSON.parse(String(posted?.[1]?.body));
    expect(body.subject_id).toBe(SUBJECT_ID);
    expect(body.subject_slug).toBe("chemistry");
    expect(body.title).toBe("Энтальпия");
  });

  it("фильтр по предмету запрашивает /card-packs?subject_id=<id>", async () => {
    const fetchMock = stubFetch(handlerFor);

    render(<PacksPanel />);
    await pickSubject("card-packs-subject-filter");

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input]) => String(input) === `/api/v1/card-packs?subject_id=${SUBJECT_ID}`),
      ).toBe(true);
    });
  });
});
