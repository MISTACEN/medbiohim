import { describe, expect, it } from "vitest";

import { isDataSaver } from "../connection";

/**
 * Экономия трафика — общий предикат клиента и воркера. Ошибка в нём тихая:
 * либо лишние мегабайты на 2G, либо пропавшее фоновое обновление картинок на 4G.
 */
describe("экономия трафика (Save-Data / 2G-3G)", () => {
  it("явная настройка Save-Data побеждает даже быстрый канал", () => {
    expect(isDataSaver({ saveData: true, effectiveType: "4g" })).toBe(true);
  });

  it("2G/3G и медленнее считаются экономией", () => {
    for (const effectiveType of ["slow-2g", "2g", "3g"]) {
      expect(isDataSaver({ effectiveType })).toBe(true);
    }
  });

  it("4G и отсутствие Network Information API — обычный режим", () => {
    expect(isDataSaver({ effectiveType: "4g" })).toBe(false);
    expect(isDataSaver({})).toBe(false);
    expect(isDataSaver(undefined)).toBe(false);
    expect(isDataSaver(null)).toBe(false);
  });
});
