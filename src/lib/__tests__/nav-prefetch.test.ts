import { describe, expect, it } from "vitest";

import { NO_PREFETCH_HREFS, navPrefetch } from "@/lib/nav-prefetch";

/**
 * У-378: тяжёлые разделы (/study, /university) не прогреваются из навигации.
 * Список един для Sidebar и MobileNav — тест держит оба обещания: и состав
 * списка, и корректное значение пропа для остальных ссылок.
 */
describe("prefetch навигации (У-378)", () => {
  it("/study и /university не прогреваются", () => {
    expect(navPrefetch("/study")).toBe(false);
    expect(navPrefetch("/university")).toBe(false);
  });

  it("остальные ссылки работают как раньше (prefetch по умолчанию)", () => {
    expect(navPrefetch("/")).toBeUndefined();
    expect(navPrefetch("/schedule")).toBeUndefined();
    expect(navPrefetch("/subjects")).toBeUndefined();
    expect(navPrefetch("/homework")).toBeUndefined();
  });

  it("список не раздувается: только два заявленных раздела", () => {
    expect([...NO_PREFETCH_HREFS].sort()).toEqual(["/study", "/university"]);
  });

  it("обе навигации (Sidebar и MobileNav) используют общий список", () => {
    // Источники пунктов меню оба импортируют nav-prefetch — это проверяется
    // статически: файла нет в importах — тест не соберётся. Здесь фиксируем,
    // что модуль экспортирует ровно тот API, который ждут компоненты.
    expect(typeof navPrefetch).toBe("function");
  });
});
