import { describe, expect, it } from "vitest";

import { LEGACY_PORTALS } from "@/lib/portalContent";

/**
 * B-147: вкладка предмета с архивными конспектами не должна называться
 * «Тренажёры» — тренажёры живут в «Практике», а `?tab=portal#portal` показывает
 * лекции и архив. Проверяем подписи всех конфигов, где есть `lectures`.
 */
describe("подписи вкладки легаси-портала", () => {
  it("вкладка с архивными конспектами не называется «Тренажёры»", () => {
    for (const [slug, config] of Object.entries(LEGACY_PORTALS)) {
      if (!config.lectures) continue;
      expect(config.tabLabel, slug).not.toBe("Тренажёры");
    }
  });

  it("у предметов с архивом конспектов вкладка подписана «Портал»", () => {
    for (const slug of ["organic_chemistry", "physics", "math", "history"]) {
      expect(LEGACY_PORTALS[slug]?.tabLabel, slug).toBe("Портал");
    }
  });
});
