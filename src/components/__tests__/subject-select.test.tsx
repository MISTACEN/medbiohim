import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { invalidateApiCache } from "@/lib/api/cache";
import { SubjectSelect } from "../SubjectSelect";

/**
 * OS-CAT-04: общий select предмета (SubjectSelect) — один компонент на все
 * формы своих материалов. Проверяем то, на что опираются вызывающие:
 * загрузку каталога, отдачу id + предмета с слагом, «скрытый» предмет
 * сохранённого материала и подсказку при пустом каталоге.
 */

const SUBJECT_ID = "44444444-4444-4444-8444-444444444444";
const HIDDEN_ID = "55555555-5555-4555-8555-555555555555";
const SUBJECTS = [{ id: SUBJECT_ID, name: "Физиология", slug: "physiology", course_number: 2 }];

function envelope(data: unknown) {
  return new Response(JSON.stringify({ ok: true, data, requestId: "test" }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(items: typeof SUBJECTS) {
  const fn = vi.fn(async () => envelope({ items }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

beforeEach(() => {
  invalidateApiCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  invalidateApiCache();
});

describe("SubjectSelect (OS-CAT-04)", () => {
  it("показывает предметы каталога и отдаёт id вместе со слагом", async () => {
    stubFetch(SUBJECTS);
    const onChange = vi.fn();

    render(<SubjectSelect value="" onChange={onChange} testId="pick-subject" />);
    const select = screen.getByTestId("pick-subject");

    await waitFor(() => expect(within(select).getByRole("option", { name: /Физиология/ })).toBeInTheDocument());
    expect(within(select).getByRole("option", { name: "— без предмета —" })).toBeInTheDocument();

    fireEvent.change(select, { target: { value: SUBJECT_ID } });
    expect(onChange).toHaveBeenCalledWith(SUBJECT_ID, {
      id: SUBJECT_ID,
      name: "Физиология",
      slug: "physiology",
      course_number: 2,
    });
  });

  it("предмет сохранённого материала, скрытый из каталога, не превращается в «без предмета»", async () => {
    stubFetch(SUBJECTS);

    render(<SubjectSelect value={HIDDEN_ID} onChange={() => {}} testId="pick-hidden" />);
    const select = screen.getByTestId("pick-hidden");

    await waitFor(() => expect(within(select).getByRole("option", { name: /Физиология/ })).toBeInTheDocument());
    expect(within(select).getByRole("option", { name: "Предмет скрыт из каталога" })).toHaveValue(HIDDEN_ID);
    expect(select).toHaveValue(HIDDEN_ID);
  });

  it("пустой каталог — подсказка, выбор «без предмета» остаётся рабочим", async () => {
    stubFetch([]);
    const onChange = vi.fn();

    render(<SubjectSelect value="" onChange={onChange} testId="pick-empty" />);

    expect(await screen.findByTestId("pick-empty-empty")).toHaveTextContent("Предметы не загрузились или каталог пуст");
    const select = screen.getByTestId("pick-empty");
    expect(within(select).getAllByRole("option")).toHaveLength(1);
    expect(select).toHaveValue("");

    fireEvent.change(select, { target: { value: "" } });
    expect(onChange).toHaveBeenCalledWith("", null);
  });
});
