import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const presenceHeartbeat = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/api", () => ({
  hasToken: () => true,
  presenceHeartbeat,
}));
vi.mock("@/components/layout/Sidebar", () => ({ Sidebar: () => null }));
vi.mock("@/components/layout/TopBar", () => ({ TopBar: () => null }));
vi.mock("@/components/layout/Breadcrumbs", () => ({ Breadcrumbs: () => null }));
vi.mock("@/components/layout/MobileNav", () => ({ MobileNav: () => null }));
vi.mock("@/components/ui/GlobalLoadingBar", () => ({ GlobalLoadingBar: () => null }));
vi.mock("@/components/layout/FallbackBanner", () => ({ FallbackBanner: () => null }));

import { AppShell } from "@/components/layout/AppShell";

const originalVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  presenceHeartbeat.mockClear();
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});

afterEach(() => {
  vi.useRealTimers();
  if (originalVisibilityState) Object.defineProperty(document, "visibilityState", originalVisibilityState);
  else Reflect.deleteProperty(document, "visibilityState");
});

describe("AppShell presence heartbeat", () => {
  it("suspends its interval while hidden and resumes immediately when visible", async () => {
    const { unmount } = render(<AppShell><div>content</div></AppShell>);
    await act(async () => {});
    expect(presenceHeartbeat).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);

    setVisibility("hidden");
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => { vi.advanceTimersByTime(120_000); });
    expect(presenceHeartbeat).toHaveBeenCalledTimes(1);

    setVisibility("visible");
    await act(async () => {});
    expect(presenceHeartbeat).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => { vi.advanceTimersByTime(60_000); });
    expect(presenceHeartbeat).toHaveBeenCalledTimes(3);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
