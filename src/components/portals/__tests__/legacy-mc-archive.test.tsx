import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import LegacyMCTests from "../LegacyMCTests";

/**
 * Архивные банки кафедры выведены из `mc-index`, но на них ссылается поиск знаний
 * (`?mc=chem-archive-l1`). До правки такая ссылка отвечала «тест не найден»:
 * банк есть, открыть нельзя.
 */
const indexEntries = [
  { id: "chem3-3-4-galogenproizvodnye-uglev", title: "Галогенпроизводные", subject: "Химия", subjectId: "chemistry", topic: "3.4", count: 10 },
];

const archiveBank = {
  id: "chem-archive-l1",
  title: "Архив заданий · Занятие 1",
  questions: [
    { id: "I-1", text: "Первый вопрос архива", kind: "choice", options: ["а", "б"], correct: 0 },
    { id: "I-2", text: "Второй вопрос архива", kind: "choice", options: ["а", "б"], correct: 1 },
  ],
};

vi.mock("@/lib/portalContent", () => ({
  loadMcIndex: async () => ({ tests: indexEntries }),
  loadMcTest: async (id: string) => {
    if (id === archiveBank.id) return archiveBank;
    if (id === indexEntries[0].id) return { ...archiveBank, questions: archiveBank.questions.slice(0, 1) };
    throw new Error("404");
  },
}));

describe("LegacyMCTests: прямые ссылки на архив", () => {
  it("открывает банк, которого нет в каталоге, и предупреждает, что это архив", async () => {
    render(<LegacyMCTests subjectIds={["chemistry"]} initialTestId="chem-archive-l1" />);
    await waitFor(() => expect(screen.getByText(/Первый вопрос архива/)).toBeTruthy());
    expect(screen.getByText(/Архив кафедры/)).toBeTruthy();
    expect(screen.queryByText(/не найден в каталоге/)).toBeNull();
  });

  it("по-прежнему открывает обычный банк из каталога", async () => {
    render(<LegacyMCTests subjectIds={["chemistry"]} initialTestId="chem3-3-4-galogenproizvodnye-uglev" />);
    await waitFor(() => expect(screen.getByText(/Первый вопрос архива/)).toBeTruthy());
    expect(screen.queryByText(/Архив кафедры/)).toBeNull();
  });
});
