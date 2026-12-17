import { describe, expect, it } from "vitest";

import {
  MANIFEST_GROUP_LABELS,
  MANIFEST_GROUP_ORDER,
  canonicalSlug,
  emptySubjectSnapshot,
  practiceMeaning,
  subjectManifest,
  subjectTabLabel,
  subjectTabs,
} from "@/lib/subjects-manifest";
import { NAV_LABELS, NAV_ORDER, practiceNavLabel, type GroupId } from "@/components/subjects/tabs-config";
import { subjectManifest as moduleManifest } from "@/modules/subjects";

/**
 * У-275/У-277 — контракт совместимого пути `@/lib/subjects-manifest` с модулем
 * `subjects` и с живым `tabs-config`: старые импорты дают тот же манифест, а
 * «Практика» называется одинаково в обоих местах (B-168).
 */
describe("subjects-model: ре-экспорт совпадает с модулем (У-275)", () => {
  it("старый путь отдаёт те же данные, что @/modules/subjects", () => {
    expect(subjectManifest("histology")).toEqual(moduleManifest("histology"));
    expect(subjectManifest("physiology")).toEqual(moduleManifest("physiology"));
    expect(canonicalSlug("chemistry_organic_physical")).toBe("organic_chemistry");
    expect(emptySubjectSnapshot("s", "biology").sections).toEqual({});
  });
});

describe("subjects-model: вкладки и «Практика» без расхождений (У-277)", () => {
  it("набор вкладок манифеста = NAV_ORDER живого tabs-config", () => {
    expect(subjectTabs("physiology").map((tab) => tab.id)).toEqual([...NAV_ORDER]);
    expect(subjectTabs("histology").map((tab) => tab.id)).toEqual([...NAV_ORDER]);
    expect(subjectTabs("chemistry_organic_physical").map((tab) => tab.id)).toEqual([...NAV_ORDER]);
    expect([...MANIFEST_GROUP_ORDER]).toEqual([...NAV_ORDER]);
  });

  it("подписи всех вкладок, кроме «Практики», совпадают с NAV_LABELS", () => {
    for (const id of MANIFEST_GROUP_ORDER) {
      if (id === "practice") continue;
      expect(subjectTabLabel("physiology", id)).toBe(NAV_LABELS[id as GroupId]);
      expect(MANIFEST_GROUP_LABELS[id]).toBe(NAV_LABELS[id as GroupId]);
    }
  });

  it("подпись «Практики» в манифесте = practiceNavLabel для каждого предмета (B-168)", () => {
    for (const slug of ["physiology", "histology", "chemistry_organic_physical"]) {
      expect(practiceMeaning(slug).label).toBe(practiceNavLabel(slug));
    }
    expect(practiceMeaning("histology").label).toBe("Практикум");
    expect(practiceMeaning("physiology").label).toBe("База вопросов");
  });
});
