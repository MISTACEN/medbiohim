import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

/**
 * У-818: ссылка из разбора попытки включает «только мои ошибки» сразу.
 *
 * Проверяем не разметку, а поведение экрана запуска: `?only=wrong` в адресе
 * означает включённый повтор, и кнопка запуска не притворяется обычным стартом.
 */

const state = vi.hoisted(() => ({ search: "only=wrong" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.search),
}));

vi.mock("@/components/test-prep/InlineBank", () => ({ InlineBank: () => null }));

vi.mock("@/components/test-prep/useMistakeCount", () => ({
  useMistakeCount: () => 2,
}));

vi.mock("@/components/ui/LoadingBar", () => ({ LoadingBar: () => null }));

import { PreparationModePicker } from "@/components/test-prep/PreparationModePicker";

const startPreparation = vi.fn();

function page() {
  return {
    loading: false,
    error: "",
    meta: { title: "Полный тест", subject: "Физиология" },
    limit: 10,
    setLimit: vi.fn(),
    startExperience: startPreparation,
    id: "772b8d83-f48f-485d-b076-9f5efc96d214",
    returnHref: "/tests",
    user: { groupId: null },
    authLoading: false,
  } as never;
}

describe("У-818: повтор ошибок из разбора попытки", () => {
  it("с ?only=wrong повтор включён, кнопка ведёт на «Повторить ошибки»", () => {
    state.search = "only=wrong";
    render(<PreparationModePicker page={page()} />);

    const chip = screen.getByRole("button", { name: /Только мои ошибки \(2\)/ });
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /Повторить ошибки · 2/ })).toBeTruthy();
  });

  it("без параметра повтор выключен и запуск обычный", () => {
    state.search = "";
    render(<PreparationModePicker page={page()} />);

    const chip = screen.getByRole("button", { name: /Только мои ошибки \(2\)/ });
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: /Начать · 10/ })).toBeTruthy();
  });

  it("запуск передаёт only=wrong, когда повтор включён", () => {
    state.search = "only=wrong";
    startPreparation.mockClear();
    render(<PreparationModePicker page={page()} />);

    fireEvent.click(screen.getByRole("button", { name: /Повторить ошибки · 2/ }));
    expect(startPreparation).toHaveBeenCalledTimes(1);
    expect(startPreparation.mock.calls[0].at(-1)).toBe("wrong");
  });
});
