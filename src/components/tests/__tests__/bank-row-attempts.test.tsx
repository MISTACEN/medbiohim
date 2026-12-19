import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

/**
 * У-116: в строке банка лимит попыток печатался захардкоженным «до N попыток»,
 * поэтому при лимите 1 студент видел «до 1 попыток». Теперь склонение берётся
 * из общего `pluralRu`, а после «до» — родительный падеж («до 1 попытки»).
 */

import { BankRow } from "@/components/tests/hub/BankRow";
import type { TestItem } from "@/components/tests/tests-hub-model";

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

describe("BankRow: лимит попыток (У-116)", () => {
  it("1 попытка — «до 1 попытки», не «до 1 попыток»", () => {
    render(<BankRow test={testItem({ maxAttempts: 1 })} />);
    expect(screen.getByText(/до 1\s+попытки/)).toBeTruthy();
    expect(screen.queryByText(/1 попыток/)).toBeNull();
  });

  it("3 и 5 попыток — родительный падеж множественного числа", () => {
    const { unmount } = render(<BankRow test={testItem({ maxAttempts: 3 })} />);
    expect(screen.getByText(/до 3\s+попыток/)).toBeTruthy();
    unmount();
    render(<BankRow test={testItem({ maxAttempts: 5 })} />);
    expect(screen.getByText(/до 5\s+попыток/)).toBeTruthy();
  });

  it("21 попытка — снова единственное число родительного падежа", () => {
    render(<BankRow test={testItem({ maxAttempts: 21 })} />);
    expect(screen.getByText(/до 21\s+попытки/)).toBeTruthy();
  });

  it("без лимита бейдж не показывается", () => {
    render(<BankRow test={testItem({ maxAttempts: null })} />);
    expect(screen.queryByText(/попыт/)).toBeNull();
  });
});
