import { describe, expect, it } from "vitest";

import {
  DRAFT_HOTSPOT_LIMIT,
  addDraftHotspot,
  pointFromClick,
  prepareHotspotsForSave,
  removeDraftHotspot,
  toDraftHotspots,
  updateDraftHotspot,
} from "@/lib/admin/hotspot-draft";

/** П. 29: форма указателей дополнительного снимка — чистые правила до отправки на сервер. */
describe("pointFromClick", () => {
  const rect = { left: 10, top: 20, width: 200, height: 100 };

  it("переводит пиксели клика в доли снимка", () => {
    expect(pointFromClick(60, 45, rect)).toEqual({ x: 0.25, y: 0.25 });
  });

  it("клик за пределами снимка зажимается в 0–1", () => {
    expect(pointFromClick(-100, 999, rect)).toEqual({ x: 0, y: 1 });
  });

  it("пустой прямоугольник и нечисловой клик — null", () => {
    expect(pointFromClick(10, 10, { left: 0, top: 0, width: 0, height: 100 })).toBeNull();
    expect(pointFromClick(Number.NaN, 10, rect)).toBeNull();
  });
});

describe("addDraftHotspot / updateDraftHotspot / removeDraftHotspot", () => {
  it("новый указатель добавляется с пустыми подписью и структурой", () => {
    const next = addDraftHotspot([], { x: 0.2, y: 0.4 });
    expect(next).toEqual([{ x: 0.2, y: 0.4, label: "", structure: "" }]);
  });

  it("сверх лимита список не растёт", () => {
    const full = Array.from({ length: DRAFT_HOTSPOT_LIMIT }, () => ({ x: 0.5, y: 0.5, label: "a", structure: "" }));
    expect(addDraftHotspot(full, { x: 0.1, y: 0.1 })).toHaveLength(DRAFT_HOTSPOT_LIMIT);
  });

  it("правится только выбранный указатель, длина обрезается", () => {
    const list = [
      { x: 0.2, y: 0.3, label: "Ядро", structure: "" },
      { x: 0.6, y: 0.7, label: "Цитоплазма", structure: "cytoplasm" },
    ];
    const next = updateDraftHotspot(list, 1, { label: "а".repeat(200) });
    expect(next[0]).toEqual(list[0]);
    expect(next[1].label).toHaveLength(120);
    expect(next[1].structure).toBe("cytoplasm");
    expect(list[1].label).toBe("Цитоплазма");
  });

  it("удаление убирает указатель по позиции", () => {
    const list = [
      { x: 0.2, y: 0.3, label: "Ядро", structure: "" },
      { x: 0.6, y: 0.7, label: "Цитоплазма", structure: "" },
    ];
    expect(removeDraftHotspot(list, 0)).toEqual([{ x: 0.6, y: 0.7, label: "Цитоплазма", structure: "" }]);
  });
});

describe("prepareHotspotsForSave", () => {
  it("чистит пробелы и пустую структуру", () => {
    const result = prepareHotspotsForSave([{ x: 0.5, y: 0.5, label: "  Ядро  ", structure: "  nucleus " }]);
    expect(result).toEqual({ hotspots: [{ x: 0.5, y: 0.5, label: "Ядро", structure: "nucleus" }] });
  });

  it("пустая подпись — ошибка до отправки (сервер молча выбросил бы указатель)", () => {
    const result = prepareHotspotsForSave([
      { x: 0.5, y: 0.5, label: "Ядро", structure: "" },
      { x: 0.6, y: 0.6, label: "   ", structure: "" },
    ]);
    expect(result).toEqual({ error: "У указателя 2 пустая подпись — заполните или удалите его" });
  });

  it("пустой список сохраняется как пустой массив", () => {
    expect(prepareHotspotsForSave([])).toEqual({ hotspots: [] });
  });
});

describe("toDraftHotspots", () => {
  it("читает строки сервера и отбрасывает мусор", () => {
    const list = toDraftHotspots([
      { x: 0.25, y: "0.5", label: "Ядро", structure: "nucleus" },
      { x: "abc", y: 0.1, label: "Мимо" },
      null,
    ]);
    expect(list).toEqual([{ x: 0.25, y: 0.5, label: "Ядро", structure: "nucleus" }]);
  });

  it("не массив — пусто", () => {
    expect(toDraftHotspots(null)).toEqual([]);
    expect(toDraftHotspots({ hotspots: [] })).toEqual([]);
  });
});
