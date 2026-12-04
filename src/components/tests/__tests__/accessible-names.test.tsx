import { render, screen, waitFor } from "@testing-library/react";
// @ts-expect-error — у пакета нет "types" в exports, но типы лежат рядом (dist/index.d.ts).
import { computeAccessibleName } from "dom-accessibility-api";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B-042: на экране тестов у каждой ссылки и кнопки есть доступное имя, а
 * декоративные иконки скрыты от скринридера. Выборка держит три набора:
 * строку банка, «продолжить попытку» и назначения преподавателя, плюс блок
 * полных банков — там ссылок с иконками больше всего.
 */

const api = vi.hoisted(() => ({
  hasToken: vi.fn(() => true),
  listMyAttempts: vi.fn(),
  listAssignedTests: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  hasToken: api.hasToken,
}));

vi.mock("@/lib/api/tests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/tests")>()),
  listMyAttempts: api.listMyAttempts,
  listAssignedTests: api.listAssignedTests,
}));

import { AssignedTests } from "@/components/tests/AssignedTests";
import { BankRow } from "@/components/tests/hub/BankRow";
import { ContinueCard } from "@/components/tests/hub/ContinueCard";
import type { TestItem } from "@/components/tests/tests-hub-model";
import { TestsHubFullBanks } from "@/components/tests/TestsHubFullBanks";

function testItem(overrides: Partial<TestItem> = {}): TestItem {
  return {
    id: "bank-1",
    title: "Биохимия: обмен веществ",
    subjectId: "biochem",
    subjectName: "Биохимия",
    subjectSlug: "biochemistry",
    moduleId: "m1",
    moduleTitle: "Модуль 1",
    topicId: "t1",
    topicTitle: "Обмен веществ",
    moduleKey: "m1",
    topicKey: "t1",
    moduleRank: 1,
    isFallbackModule: false,
    questionCount: 40,
    source: "",
    orderIndex: 1,
    timeLimitSec: null,
    maxAttempts: null,
    duplicateOf: null,
    ...overrides,
  };
}

/** У каждой ссылки/кнопки непустое имя, у каждой иконки внутри — aria-hidden. */
function expectNamedControls(container: HTMLElement) {
  const controls = Array.from(
    container.querySelectorAll<HTMLElement>('a[href], button, [role="button"], [role="tab"]'),
  );
  expect(controls.length).toBeGreaterThan(0);

  const unnamed = controls
    .filter((control) => !computeAccessibleName(control).trim())
    .map((control) => control.outerHTML.slice(0, 160));
  expect(unnamed).toEqual([]);

  const exposedIcons = controls.flatMap((control) =>
    Array.from(control.querySelectorAll("svg")).filter(
      (icon) => icon.getAttribute("aria-hidden") !== "true",
    ),
  );
  expect(exposedIcons).toHaveLength(0);
}

beforeEach(() => {
  api.hasToken.mockReturnValue(true);
  api.listMyAttempts.mockReset().mockResolvedValue({
    ok: true,
    data: {
      items: [
        {
          id: "attempt-1",
          test_id: "bank-1",
          status: "in_progress",
          test_title: "Биохимия: обмен веществ",
          percent: 25,
          started_at: "2026-12-01T09:00:00Z",
        },
      ],
    },
  });
  api.listAssignedTests.mockReset().mockResolvedValue({
    ok: true,
    data: {
      items: [
        {
          id: "assigned-1",
          test_id: "bank-1",
          group_id: null,
          title: "Биохимия: обмен веществ",
          due_at: null,
          time_limit_sec: null,
          max_attempts: 3,
          question_count: 40,
          instructions: null,
          teacher_name: "Кафедра",
          created_at: "2026-11-30T09:00:00Z",
        },
      ],
    },
  });
});

describe("B-042: доступные имена на экране тестов", () => {
  it("в блоке полных банков у ссылок есть имена, а иконки скрыты", () => {
    const { container } = render(
      <TestsHubFullBanks
        fullTests={[testItem()]}
        fullMega={testItem({ id: "mega", title: "Все тесты физиологии · мега-микс", questionCount: 120 })}
        fullManuals={[
          testItem({ id: "manual-1", title: "Полный тест · Раздел 1. Кровь", source: "phys_full:blood" }),
          testItem({ id: "manual-2", title: "Полный тест · Раздел 2. Эпителии", source: "phys_full:epithelium" }),
        ]}
        manualSections={{}}
        subTests={new Map()}
        tests={[testItem()]}
        showFullBanks
        setShowFullBanks={() => {}}
      />,
    );

    expectNamedControls(container);
    expect(screen.getAllByRole("link", { name: /Открыть/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /Вопросы/ }).length).toBeGreaterThan(0);
  });

  it("строка банка, продолжение и назначения называют все действия", async () => {
    const bank = render(<BankRow test={testItem()} />);
    expectNamedControls(bank.container);

    const { container } = render(
      <>
        <ContinueCard />
        <AssignedTests />
      </>,
    );

    await waitFor(() => {
      expect(screen.getAllByRole("link", { name: /Продолжить/ }).length).toBeGreaterThan(0);
    });
    await waitFor(() => {
      expect(screen.getByText("Назначено преподавателем")).toBeInTheDocument();
    });
    expectNamedControls(container);
  });
});
