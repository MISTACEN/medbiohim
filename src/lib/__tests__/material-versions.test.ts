import { describe, expect, it } from "vitest";
import {
  MATERIAL_DIFF_TEXT_LIMIT, MATERIAL_FIELD_LABEL, MATERIAL_VERSION_FIELDS,
  diffMaterialSnapshots, materialFieldText, materialHistory, materialVersions,
  snapshotMaterial, stableMaterialValue,
} from "../materialVersions";

/** стр. 90–91 — версии материалов и история изменений: снимки, нумерация, diff. */

describe("snapshotMaterial", () => {
  it("отсутствующие поля получают ровные значения — без ложных различий", () => {
    const snapshot = snapshotMaterial({ title: "Методичка" });
    expect(snapshot).toEqual({
      title: "Методичка", summary: null, kind: null, tags: [],
      subject: null, topic: null, notes: null, files: [],
    });
    expect(snapshotMaterial(null)).toEqual(snapshotMaterial({}));
  });
});

describe("stableMaterialValue", () => {
  it("порядок ключей объекта не влияет на сравнение", () => {
    expect(stableMaterialValue({ a: 1, b: 2 })).toBe(stableMaterialValue({ b: 2, a: 1 }));
    expect(stableMaterialValue([1, 2])).not.toBe(stableMaterialValue([2, 1]));
    expect(stableMaterialValue(null)).toBe("null");
  });
});

describe("materialVersions", () => {
  const shot = (patch: Record<string, unknown>) => ({ savedAt: "2026-12-01T10:00:00.000Z", ...patch });

  it("нумерует версии по порядку входа", () => {
    const versions = materialVersions([
      shot({ snapshot: { title: "А" } }),
      shot({ snapshot: { title: "Б" } }),
    ]);
    expect(versions.map((v) => v.versionNo)).toEqual([1, 2]);
    expect(versions[0].savedAt).toBe("2026-12-01T10:00:00.000Z");
  });

  it("битые записи пропускаются, снимок можно положить и рядом с savedAt, и внутри", () => {
    const versions = materialVersions([
      null,
      "мусор",
      42,
      { snapshot: { title: "А" } },
      { title: "Б", savedAt: "2026-12-02T10:00:00.000Z" },
    ]);
    expect(versions).toHaveLength(2);
    expect(versions[0].snapshot.title).toBe("А");
    expect(versions[1].snapshot.title).toBe("Б");
    expect(versions[1].savedAt).toBe("2026-12-02T10:00:00.000Z");
  });

  it("одинаковые соседние снимки схлопываются", () => {
    const versions = materialVersions([
      shot({ snapshot: { title: "А" } }),
      shot({ snapshot: { title: "А" } }),
    ]);
    expect(versions).toHaveLength(1);
  });

  it("но если у повтора есть своя причина правки — запись остаётся", () => {
    const versions = materialVersions([
      shot({ snapshot: { title: "А" } }),
      shot({ snapshot: { title: "А" }, note: "опечатка исправлена позже" }),
    ]);
    expect(versions).toHaveLength(2);
    expect(versions[1].versionNo).toBe(2);
    expect(versions[1].note).toBe("опечатка исправлена позже");
  });

  it("причина правки обрезается до 300 символов, пустая — null", () => {
    const versions = materialVersions([
      shot({ snapshot: { title: "А" }, note: "" }),
      shot({ snapshot: { title: "Б" }, note: "х".repeat(400) }),
    ]);
    expect(versions[0].note).toBeNull();
    expect(versions[1].note).toHaveLength(300);
  });
});

describe("diffMaterialSnapshots", () => {
  it("показывает только изменившиеся поля, направление «было → стало»", () => {
    const rows = diffMaterialSnapshots(
      snapshotMaterial({ title: "Методичка", topic: "Кровь", tags: ["зачёт"] }),
      snapshotMaterial({ title: "Методичка (правка)", topic: "Кровь", tags: ["зачёт", "экзамен"] }),
    );
    expect(rows.map((r) => r.field)).toEqual(["title", "tags"]);
    expect(rows[0]).toMatchObject({ label: "Название", before: "Методичка", after: "Методичка (правка)" });
    expect(rows[1]).toMatchObject({ before: "зачёт", after: "зачёт, экзамен" });
  });

  it("пустые значения читаются как «—»", () => {
    const rows = diffMaterialSnapshots(
      snapshotMaterial({ summary: "Было описание" }),
      snapshotMaterial({}),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].after).toBe("—");
  });

  it("файлы сравниваются по именам, порядок ключей не мешает", () => {
    const rows = diffMaterialSnapshots(
      snapshotMaterial({ files: [{ name: "a.pdf" }, { name: "b.pdf" }] }),
      snapshotMaterial({ files: [{ name: "a.pdf" }] }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].field).toBe("files");
    expect(rows[0].after).toBe("a.pdf");
  });

  it("длинный текст обрезается до лимита с многоточием", () => {
    const long = "ж".repeat(MATERIAL_DIFF_TEXT_LIMIT + 50);
    const rows = diffMaterialSnapshots(snapshotMaterial({}), snapshotMaterial({ notes: long }));
    expect(rows[0].after).toHaveLength(MATERIAL_DIFF_TEXT_LIMIT + 1);
    expect(rows[0].after.endsWith("…")).toBe(true);
  });

  it("подписи полей — по-русски", () => {
    expect(MATERIAL_FIELD_LABEL.title).toBe("Название");
    expect(MATERIAL_FIELD_LABEL.files).toBe("Файлы");
    expect(MATERIAL_VERSION_FIELDS).toContain("notes");
  });
});

describe("materialHistory", () => {
  it("каждая версия получает diff к следующему состоянию, последняя — к текущему", () => {
    const history = materialHistory(
      [
        { savedAt: "2026-12-01T10:00:00.000Z", snapshot: { title: "А" } },
        { savedAt: "2026-12-02T10:00:00.000Z", snapshot: { title: "Б" } },
      ],
      snapshotMaterial({ title: "В" }),
    );
    expect(history).toHaveLength(2);
    expect(history[0].changes.map((r) => r.after)).toEqual(["Б"]);
    expect(history[1].changes.map((r) => r.after)).toEqual(["В"]);
  });

  it("без текущего снимка последняя версия остаётся без изменений", () => {
    const history = materialHistory([{ snapshot: { title: "А" } }]);
    expect(history[0].changes).toEqual([]);
  });
});

describe("materialFieldText", () => {
  it("готовит человекочитаемые значения", () => {
    expect(materialFieldText("title", "Конспект")).toBe("Конспект");
    expect(materialFieldText("summary", null)).toBe("—");
    expect(materialFieldText("tags", [])).toBe("—");
    expect(materialFieldText("tags", ["митоз", "мейоз"])).toBe("митоз, мейоз");
  });
});
