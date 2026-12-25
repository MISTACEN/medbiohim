import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { PlatformStateWidget, RecentWidget } from "../HomeLauncherWidgets";
import type { HomeDashboardState } from "../useHomeDashboard";

const misc = vi.hoisted(() => ({ getRecentActivity: vi.fn() }));
vi.mock("@/lib/api/misc", () => ({
  getRecentActivity: (...args: unknown[]) => misc.getRecentActivity(...args),
}));

const sync = vi.hoisted(() => ({
  value: { state: "synced", pending: 0, online: true } as {
    state: "synced" | "waiting_network";
    pending: number;
    online: boolean;
  },
}));
vi.mock("@/lib/offline/use-sync-status", () => ({
  useSyncStatus: () => sync.value,
}));

beforeEach(() => {
  vi.clearAllMocks();
  sync.value = { state: "synced", pending: 0, online: true };
});

describe("OS-HOME-LAUNCHER widgets", () => {
  it("RecentWidget shows the latest events from /activity", async () => {
    misc.getRecentActivity.mockResolvedValue({
      ok: true,
      data: {
        items: [
          {
            id: "e1",
            kind: "test_finished",
            subject_slug: "chemistry",
            ref_id: null,
            payload: { percent: 80 },
            created_at: new Date().toISOString(),
          },
        ],
        count: 1,
      },
    });
    render(<RecentWidget />);
    await waitFor(() => expect(screen.getByText("Тест завершён")).toBeTruthy());
    expect(screen.getByText("80%")).toBeTruthy();
    expect(misc.getRecentActivity).toHaveBeenCalledWith(5);
  });

  it("RecentWidget stays honest when the feed is unavailable", async () => {
    misc.getRecentActivity.mockResolvedValue({
      ok: false,
      error: { code: "ACTIVITY_NOT_MIGRATED", message: "нет ленты" },
    });
    render(<RecentWidget />);
    await waitFor(() =>
      expect(screen.getByText(/Лента появится после применения миграции activity_events/)).toBeTruthy(),
    );
  });

  it("PlatformStateWidget shows full data, sync state and transport", () => {
    const page = {
      data: { degraded: false, announcements: [], homeworks: [], schedule: [], tests: [] },
      apiTransport: { source: "cloudflare", fallback: false },
      homeSync: { state: "saved" },
    } as unknown as HomeDashboardState;
    render(<PlatformStateWidget page={page} />);
    expect(screen.getByText("Состояние платформы")).toBeTruthy();
    expect(screen.getByText("полные")).toBeTruthy();
    expect(screen.getByText("Синхронизировано")).toBeTruthy();
    expect(screen.getByText("cloudflare · основной")).toBeTruthy();
  });

  it("PlatformStateWidget lists degraded sources and pending sync", () => {
    sync.value = { state: "waiting_network", pending: 2, online: false };
    const page = {
      data: {
        degraded: true,
        degraded_sources: ["schedule", "tests"],
        announcements: [],
        homeworks: [],
        schedule: [],
        tests: [],
      },
      apiTransport: { source: "proxy", fallback: true },
      homeSync: { state: "saved" },
    } as unknown as HomeDashboardState;
    render(<PlatformStateWidget page={page} />);
    expect(screen.getByText("частично недоступны")).toBeTruthy();
    expect(screen.getByText("Недоступно: schedule, tests")).toBeTruthy();
    expect(screen.getByText(/Ждёт подключения к сети · не отправлено: 2/)).toBeTruthy();
    expect(screen.getByText("proxy · резервный")).toBeTruthy();
  });
});
