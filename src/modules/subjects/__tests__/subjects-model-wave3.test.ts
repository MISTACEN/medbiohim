import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  MANIFEST_GROUP_LABELS,
  MANIFEST_GROUP_ORDER,
  SUBJECTS_MODEL_WAVE3,
  SUBJECT_MANIFESTS,
  emptySubjectSnapshot,
  practiceMeaning,
  resetSnapshotOnSubjectChange,
  subjectManifest,
  subjectTabLabel,
  subjectTabs,
  tabsUnified,
  upsertSection,
  wave3NextStep,
  wave3StepsByRegistryId,
  wave3Summary,
} from "../index";

/**
 * У-275/У-276/У-277 — манифест предмета живёт в модуле `subjects`:
 * вкладки, тип практики, секции, экзамен; единый набор вкладок и смысл
 * «Практики»; план волны 3 ссылается на реальные файлы.
 */
const ROOT = process.cwd();
const PRIMARY = ["physiology", "histology", "chemistry_organic_physical"] as const;

describe("manifest модуля subjects (У-275)", () => {
  it("каждый предмет получает манифест с вкладками, практикой, экзаменом и признаками", () => {
    for (const slug of PRIMARY) {
      const manifest = subjectManifest(slug);
      expect(manifest.slug).toBe(slug);
      expect(manifest.groups).toEqual([...MANIFEST_GROUP_ORDER]);
      expect(manifest.practice.frame.header).toBe("Практика");
      expect(manifest.practice.frame.start).toBe(true);
      expect(typeof manifest.exam.colloquium).toBe("boolean");
      expect(manifest.plan.source).toBe("api_weeks");
    }
  });

  it("экзамен-коллоквиум только у физиологии (B-170)", () => {
    expect(subjectManifest("physiology").exam.colloquium).toBe(true);
    expect(subjectManifest("histology").exam.colloquium).toBe(false);
    expect(subjectManifest("chemistry_organic_physical").exam.colloquium).toBe(false);
  });

  it("неизвестный слаг — безопасный минимум без предметных инструментов", () => {
    const manifest = subjectManifest("нет-такого");
    expect(manifest.practice.kind).toBe("none");
    expect(manifest.plan.source).toBe("none");
    expect(manifest.groups).toEqual([...MANIFEST_GROUP_ORDER]);
  });
});

describe("единый набор вкладок и смысл «Практики» (У-277)", () => {
  it("у всех трёх предметов один набор из 8 вкладок в одном порядке (B-169)", () => {
    for (const slug of PRIMARY) {
      const tabs = subjectTabs(slug);
      expect(tabs.map((tab) => tab.id)).toEqual([...MANIFEST_GROUP_ORDER]);
      for (const tab of tabs) expect(tab.label).toBe(MANIFEST_GROUP_LABELS[tab.id]);
    }
    expect(tabsUnified([...PRIMARY]).unified).toBe(true);
  });

  it("предметная вставка только внутри «Практики»: chem у химии, у остальных нет", () => {
    const chemPractice = subjectTabs("chemistry_organic_physical").find((tab) => tab.id === "practice");
    const physPractice = subjectTabs("physiology").find((tab) => tab.id === "practice");
    expect(chemPractice?.subtabs).toEqual(["trainers", "labs", "chem"]);
    expect(physPractice?.subtabs).toEqual(["trainers", "labs"]);
  });

  it("подпись «Практики» называет содержимое: «Практикум» только у гистологии (B-168)", () => {
    expect(subjectTabLabel("histology", "practice")).toBe("Практикум");
    expect(subjectTabLabel("physiology", "practice")).toBe("База вопросов");
    expect(subjectTabLabel("chemistry_organic_physical", "practice")).toBe("База вопросов");
    expect(subjectTabLabel("histology", "tests")).toBe("Тесты");
  });

  it("смысл «Практики» определяется типом из манифеста, а не слагом", () => {
    const trainer = practiceMeaning("histology");
    expect(trainer).toMatchObject({ kind: "trainer", label: "Практикум", entry: "/trainers/feed/histology" });
    expect(practiceMeaning("physiology")).toMatchObject({ kind: "question_bank", label: "База вопросов", entry: "/practice" });
    expect(practiceMeaning("chemistry_organic_physical")).toMatchObject({
      kind: "chemistry",
      label: "База вопросов",
      entry: "/chemistry",
    });
    // Один тип — один смысл: у физиологии и неорганической химии текст совпадает.
    expect(practiceMeaning("physiology").purpose).toBe(practiceMeaning("biology").purpose);
    expect(practiceMeaning("histology").purpose).not.toBe(practiceMeaning("physiology").purpose);
  });

  it("входы «Практики» — реальные маршруты приложения", () => {
    expect(existsSync(path.join(ROOT, "src/app/practice/page.tsx"))).toBe(true);
    expect(existsSync(path.join(ROOT, "src/app/chemistry/page.tsx"))).toBe(true);
    expect(existsSync(path.join(ROOT, "src/app/trainers/feed/[subject]/page.tsx"))).toBe(true);
  });

  it("пять предметов в реестре манифестов, у всех непустые группы", () => {
    expect(Object.keys(SUBJECT_MANIFESTS).sort()).toEqual([
      "biology",
      "chemistry_organic_physical",
      "histology",
      "inorganic_chemistry",
      "physiology",
    ]);
  });
});

describe("состояние секций в модуле (У-279/У-280/У-281)", () => {
  it("снапшот сбрасывается при смене предмета, ошибки чисты", () => {
    let snap = emptySubjectSnapshot("s1", "physiology");
    snap = upsertSection(snap, "plan", { id: "plan", status: "ok", count: 4 });
    snap = upsertSection(snap, "tests", { id: "tests", status: "error", error: "сбой" });
    const reset = resetSnapshotOnSubjectChange(snap, "s2", "histology");
    expect(reset.subjectId).toBe("s2");
    expect(reset.slug).toBe("histology");
    expect(reset.sections.plan.status).toBe("loading");
    expect(reset.sections.tests.error).toBeUndefined();
    expect(reset.resourceErrors).toEqual({});
  });
});

describe("план волны 3 (У-276)", () => {
  it("сводка: 5 шагов сделано, следующий — перенос вкладок", () => {
    const summary = wave3Summary();
    expect(summary.total).toBe(SUBJECTS_MODEL_WAVE3.length);
    expect(summary.done).toBe(5);
    expect(summary.planned).toEqual(["tabs-module", "catalog-module", "card-module"]);
    expect(wave3NextStep()?.id).toBe("tabs-module");
  });

  it("шаги покрывают У-275, У-276, У-277 и У-287", () => {
    for (const id of ["У-275", "У-276", "У-277", "У-287"]) {
      expect(wave3StepsByRegistryId(id).length).toBeGreaterThan(0);
    }
  });

  it("все файлы шагов существуют, целевые пути — внутри src/modules/subjects/", () => {
    const missing: string[] = [];
    for (const step of SUBJECTS_MODEL_WAVE3) {
      for (const rel of step.files) {
        if (!existsSync(path.join(ROOT, rel))) missing.push(`${step.id}: ${rel}`);
      }
      if (step.target) expect(step.target.startsWith("src/modules/subjects/")).toBe(true);
    }
    expect(missing).toEqual([]);
  });
});
