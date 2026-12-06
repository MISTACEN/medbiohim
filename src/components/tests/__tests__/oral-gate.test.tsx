import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Ф1-19: у анонима `/tests/preparation/[id]/oral` крутился вечный спиннер —
 * эффект выходил по `if (!user) return` до `setLoading(false)`. Теперь гость
 * видит приглашение войти, а «Готовим вопросы…» не появляется вовсе.
 */

let auth: { user: { id: string; groupId?: string } | null; loading: boolean } = { user: null, loading: false };

vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/components/tests/OralExamTrainer", () => ({ OralExamTrainer: () => null }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "t1" }),
  useSearchParams: () => new URLSearchParams(),
}));

const api = { startPreparation: vi.fn(), getPreparation: vi.fn() };
vi.mock("@/lib/api", () => ({
  startPreparation: (...a: unknown[]) => api.startPreparation(...a),
  getPreparation: (...a: unknown[]) => api.getPreparation(...a),
}));

import OralExamPage from "@/app/tests/preparation/[id]/oral/page";

beforeEach(() => {
  vi.clearAllMocks();
  auth = { user: null, loading: false };
});

describe("/tests/preparation/[id]/oral: гейт для анонима", () => {
  it("гость видит «Войти», а не спиннер и не запрос сессии", async () => {
    render(<OralExamPage />);

    expect(await screen.findByRole("link", { name: "Войти" })).toBeTruthy();
    expect(screen.queryByText(/Готовим вопросы/)).toBeNull();
    expect(api.startPreparation).not.toHaveBeenCalled();
  });
});
