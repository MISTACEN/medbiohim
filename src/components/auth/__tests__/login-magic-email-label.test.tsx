/**
 * B-198: у поля «email для ссылки» была только подсказка-плейсхолдер. Тест
 * держит настоящую подпись, связанную через htmlFor, и её уникальность.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LoginMethodsPanel } from "@/components/auth/LoginMethodsPanel";
import type { LoginFormView } from "@/components/auth/useLoginForm";

function form(overrides: Partial<LoginFormView> = {}): LoginFormView {
  return {
    method: "email",
    setMethodWithErrorReset: vi.fn(),
    email: "",
    setEmail: vi.fn(),
    password: "",
    setPassword: vi.fn(),
    magicEmail: "",
    setMagicEmail: vi.fn(),
    loading: false,
    magicLoading: false,
    recoverLoading: false,
    telegramLoading: false,
    telegramBot: { state: "idle" },
    error: null,
    info: null,
    onSubmit: vi.fn(),
    onMagic: vi.fn(),
    onRecover: vi.fn(),
    ...overrides,
  } as unknown as LoginFormView;
}

describe("вход по почте: подписи полей (B-198)", () => {
  it("email, пароль и email для ссылки находит getByLabelText", () => {
    render(<LoginMethodsPanel form={form()} />);

    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Пароль")).toBeInTheDocument();
    expect(screen.getByLabelText("Email для ссылки")).toBeInTheDocument();
    expect(screen.getByLabelText("Email для ссылки").tagName).toBe("INPUT");
  });

  it("подпись ссылочного email одна, без дублей", () => {
    render(<LoginMethodsPanel form={form()} />);
    expect(screen.getAllByLabelText("Email для ссылки")).toHaveLength(1);
  });
});
