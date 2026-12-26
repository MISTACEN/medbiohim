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
    for (const slug of ["organic_chemistry", "physics", "математический_анализ", "history"]) {
      expect(LEGACY_PORTALS[slug]?.tabLabel, slug).toBe("Портал");
    }
  });

  /** SUBJ-NORMALIZE этап 2 (26.12): math архивирован, его коллекции у мат. анализа. */
  it("этап 2: вкладка переехала на математический_анализ, у механики и оптики свой портал", () => {
    expect(LEGACY_PORTALS.math).toBeUndefined();
    expect(LEGACY_PORTALS["математический_анализ"]).toMatchObject({ tabLabel: "Портал", lectures: "math" });
    expect(LEGACY_PORTALS.mechanics_electricity?.tabLabel).toBe("Портал");
    expect(LEGACY_PORTALS.optics?.tabLabel).toBe("Портал");
  });
});
