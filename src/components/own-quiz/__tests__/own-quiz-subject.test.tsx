import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { invalidateApiCache } from "@/lib/api/cache";
import OwnQuizPage from "@/app/own-quiz/page";

/**
 * OS-CAT-04: предмет у «Теста по своему конспекту».
 *
 * Select предмета есть в форме, выбранный `subject_id` уходит в POST /own-quiz,
 * а фильтр «Мои тесты» запрашивает `?subject_id=`.
 */

const SUBJECT_ID = "22222222-2222-4222-8222-222222222222";
const SUBJECTS = [{ id: SUBJECT_ID, name: "Биохимия", slug: "biochemistry", course_number: 2 }];
const NOTES = "Митохондрия — органелла, вырабатывающая АТФ. ".repeat(12);

const CREATED_QUIZ = {
  id: "oq-1",
  title: "Тест",
  questions: [{ text: "Что вырабатывает митохондрия?", options: [{ label: "АТФ", correct: true }, { label: "ДНК", correct: false }], explanation: "" }],
  created_at: "2026-12-22T00:00:00.000Z",
};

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
  if (url.startsWith("/api/v1/own-quiz") && method === "POST") return envelope({ quiz: CREATED_QUIZ });
  if (url.startsWith("/api/v1/own-quiz")) {
    return envelope({ items: [{ id: "oq-0", title: "Старый тест", count: 3, created_at: "2026-12-20T00:00:00.000Z" }] });
  }
  return envelope({ items: [] });
}

async function pickSubject(testId: string) {
  const select = await screen.findByTestId(testId);
  await waitFor(() => expect(within(select).getByRole("option", { name: /Биохимия/ })).toBeInTheDocument());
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

describe("own-quiz: предмет своего теста (OS-CAT-04)", () => {
  it("выбранный subject_id уходит в тело POST /own-quiz", async () => {
    const fetchMock = stubFetch(handlerFor);

    render(<OwnQuizPage />);
    expect(await screen.findByRole("heading", { name: "Тест по своему конспекту" })).toBeInTheDocument();

    await pickSubject("own-quiz-subject");
    fireEvent.change(screen.getByPlaceholderText(/Вставьте конспект/), { target: { value: NOTES } });

    const submit = screen.getByTestId("own-quiz-generate");
    await waitFor(() => expect(submit).not.toBeDisabled());
    fireEvent.click(submit);

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input, init]) => String(input) === "/api/v1/own-quiz" && String(init?.method) === "POST"),
      ).toBe(true);
    });

    const posted = fetchMock.mock.calls.find(
      ([input, init]) => String(input) === "/api/v1/own-quiz" && String(init?.method) === "POST",
    );
    const body = JSON.parse(String(posted?.[1]?.body));
    expect(body.subject_id).toBe(SUBJECT_ID);
    expect(body.text).toBe(NOTES);
    expect(body.kind).toBe("closed");
  });

  it("фильтр «Мои тесты» запрашивает /own-quiz?subject_id=<id>", async () => {
    const fetchMock = stubFetch(handlerFor);

    render(<OwnQuizPage />);
    expect(await screen.findByText("Старый тест")).toBeInTheDocument();

    await pickSubject("own-quiz-subject-filter");

    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([input]) => String(input) === `/api/v1/own-quiz?subject_id=${SUBJECT_ID}`)).toBe(true);
    });
  });
});
