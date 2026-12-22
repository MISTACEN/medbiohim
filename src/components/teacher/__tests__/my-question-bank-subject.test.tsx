import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { invalidateApiCache } from "@/lib/api/cache";
import { MyQuestionBank } from "../MyQuestionBank";

/**
 * OS-CAT-04: предмет у вопроса личного банка.
 *
 * Проверяем то, что видит пользователь и сервер: select предмета в форме,
 * `subject_id` в теле POST /my-questions, `?subject_id=` в списке и подсказку,
 * когда каталог предметов пуст.
 */

const SUBJECT_ID = "11111111-1111-4111-8111-111111111111";
const SUBJECTS = [{ id: SUBJECT_ID, name: "Гистология", slug: "histology", course_number: 2 }];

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

function catalogHandler(subjects: typeof SUBJECTS = SUBJECTS) {
  return (url: string, init?: RequestInit) => {
    const method = String(init?.method || "GET").toUpperCase();
    if (url.startsWith("/api/v1/subjects")) return envelope({ items: subjects });
    if (url.startsWith("/api/v1/my-questions") && method === "POST") return envelope({ question: { id: "uq-1" } });
    if (url.startsWith("/api/v1/my-questions")) return envelope({ items: [] });
    return envelope({ items: [] });
  };
}

async function pickSubject(testId: string) {
  const select = await screen.findByTestId(testId);
  await waitFor(() => expect(within(select).getByRole("option", { name: /Гистология/ })).toBeInTheDocument());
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

describe("MyQuestionBank: предмет вопроса (OS-CAT-04)", () => {
  it("select предмета есть в форме, выбранный subject_id и слаг уходят в POST /my-questions", async () => {
    const fetchMock = stubFetch(catalogHandler());

    render(<MyQuestionBank />);
    expect(await screen.findByText("Личный банк вопросов")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Новый вопрос/ }));
    await pickSubject("my-question-bank-subject");

    fireEvent.change(screen.getByPlaceholderText(/Текст вопроса/), { target: { value: "Строение нефрона?" } });
    fireEvent.change(screen.getByPlaceholderText("Вариант A"), { target: { value: "Проксимальный каналец" } });
    fireEvent.change(screen.getByPlaceholderText("Вариант B"), { target: { value: "Петля Генле" } });
    fireEvent.click(screen.getAllByTitle("Правильный вариант")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Сохранить вопрос" }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input, init]) => String(input) === "/api/v1/my-questions" && String(init?.method) === "POST"),
      ).toBe(true);
    });

    const posted = fetchMock.mock.calls.find(
      ([input, init]) => String(input) === "/api/v1/my-questions" && String(init?.method) === "POST",
    );
    const body = JSON.parse(String(posted?.[1]?.body));
    expect(body.subject_id).toBe(SUBJECT_ID);
    expect(body.subject_slug).toBe("histology");
  });

  it("фильтр по предмету запрашивает /my-questions?subject_id=<id>", async () => {
    const fetchMock = stubFetch(catalogHandler());

    render(<MyQuestionBank />);
    await pickSubject("my-question-bank-subject-filter");

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input]) => String(input) === `/api/v1/my-questions?subject_id=${SUBJECT_ID}`),
      ).toBe(true);
    });
  });

  it("пустой каталог предметов — под select видна подсказка", async () => {
    stubFetch(catalogHandler([]));

    render(<MyQuestionBank />);

    expect(await screen.findByTestId("my-question-bank-subject-filter-empty")).toHaveTextContent(
      "Предметы не загрузились или каталог пуст — предмет можно не указывать.",
    );
  });
});
