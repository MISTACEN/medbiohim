import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiResourceStats, invalidateApiResource, useApiResource } from "@/hooks/useApiResource";

beforeEach(() => {
  invalidateApiResource();
});

describe("useApiResource: слой данных (У-391)", () => {
  it("два хука с одним ключом дают один сетевой запрос", async () => {
    let release: (value: string) => void = () => {};
    const fetcher = vi.fn(() => new Promise<string>((resolve) => { release = resolve; }));

    const first = renderHook(() => useApiResource<string>({ key: "shared", fetcher }));
    const second = renderHook(() => useApiResource<string>({ key: "shared", fetcher }));

    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));

    await act(async () => { release("payload"); });

    await waitFor(() => expect(first.result.current.data).toBe("payload"));
    expect(second.result.current.data).toBe("payload");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("enabled: false не грузит и не показывает скелетон", async () => {
    const fetcher = vi.fn(async () => "payload");
    const { result } = renderHook(() => useApiResource<string>({ key: "off", fetcher, enabled: false }));

    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBeNull();
  });

  it("свежий кэш отдаётся без повторного запроса", async () => {
    const fetcher = vi.fn(async () => "cached");
    const first = renderHook(() => useApiResource<string>({ key: "ttl", fetcher, staleTime: 60_000 }));
    await waitFor(() => expect(first.result.current.data).toBe("cached"));
    first.unmount();

    const second = renderHook(() => useApiResource<string>({ key: "ttl", fetcher, staleTime: 60_000 }));
    await waitFor(() => expect(second.result.current.data).toBe("cached"));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(second.result.current.loading).toBe(false);
  });

  it("invalidate по префиксу перезапрашивает ресурс", async () => {
    const fetcher = vi.fn(async () => "v1");
    const { result } = renderHook(() => useApiResource<string>({ key: "subjects:list", fetcher }));
    await waitFor(() => expect(result.current.data).toBe("v1"));

    fetcher.mockResolvedValue("v2");
    act(() => invalidateApiResource("subjects:"));

    await waitFor(() => expect(result.current.data).toBe("v2"));
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(apiResourceStats().some((row) => row.key === "subjects:list")).toBe(true);
  });
});
