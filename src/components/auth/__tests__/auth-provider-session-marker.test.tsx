import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const session = vi.hoisted(() => ({
  hasSessionMarker: vi.fn(),
  markSessionAlive: vi.fn(),
  clearLegacyTokenStorage: vi.fn(),
  clearTokens: vi.fn(),
  logoutSession: vi.fn(),
  hasToken: vi.fn(() => false),
  setTokens: vi.fn(),
  SESSION_EXPIRED_EVENT: "mbh:session-expired",
}));
const api = vi.hoisted(() => ({
  me: vi.fn(),
  refreshSession: vi.fn(),
  telegramWebAppLogin: vi.fn(),
}));
const router = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api", () => api);
vi.mock("@/lib/telegram-webapp", () => ({ getTelegramInitData: () => null }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/subjects/physiology",
  useRouter: () => router,
}));
vi.mock("next/link", () => ({
  default: ({ children, ...props }: { children: ReactNode; [key: string]: any }) => <a {...props}>{children}</a>,
}));

import { AuthProvider, useAuth } from "@/components/auth/AuthProvider";

function Probe() {
  const auth = useAuth();
  return (
    <output data-testid="auth-state">
      {auth.loading ? "loading" : "ready"}:{auth.sessionMarker ? "marked" : "unmarked"}
    </output>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  session.hasSessionMarker.mockReturnValue(true);
  api.me.mockResolvedValue({
    ok: true,
    requestId: "test",
    data: { user: { id: "u1", email: "u@example.test" }, roles: [], groups: [] },
  });
});

describe("AuthProvider session marker", () => {
  it("снимает блокировку данных до /auth/me при наличии маркера", async () => {
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    expect(screen.getByTestId("auth-state")).toHaveTextContent("ready:marked");
    expect(api.me).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId("auth-state")).toHaveTextContent("ready:marked"));
  });

  it("гость без маркера сохраняет loading до завершения bootstrap", async () => {
    session.hasSessionMarker.mockReturnValue(false);

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    expect(screen.getByTestId("auth-state")).toHaveTextContent("loading:unmarked");
    await waitFor(() => expect(screen.getByTestId("auth-state")).toHaveTextContent("ready:marked"));
  });
});
