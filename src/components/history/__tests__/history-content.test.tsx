import { describe, expect, it } from "vitest";

import { NOTES, TIMELINE } from "../content";

/**
 * Хронология обязана идти вперёд по времени и не выдумывать дат «примерно».
 */
describe("history: содержание страницы", () => {
  it("даты идут по возрастанию и все в 2026 году", () => {
    const months: Record<string, number> = { "Осень": 9, "Ноябрь": 11 };
    const key = (d: string) => {
      const m = d.match(/^(\d+)\s+([а-я]+)/i);
      if (!m) return months[d.split(" ")[0]] ?? 0;
      const day = Number(m[1]);
      const month = m[2].toLowerCase().startsWith("нояб") ? 11 : 12;
      return month * 100 + day;
    };
    const keys = TIMELINE.map((t) => key(t.date));
    expect(keys.every((k) => k > 0)).toBe(true);
    for (let i = 1; i < keys.length; i += 1) expect(keys[i]).toBeGreaterThanOrEqual(keys[i - 1]);
    for (const item of TIMELINE) expect(item.date).toContain("2026");
  });

  it("у каждого пункта есть заголовок и объяснение", () => {
    expect(TIMELINE.length).toBeGreaterThanOrEqual(5);
    for (const item of TIMELINE) {
      expect(item.title.length).toBeGreaterThan(5);
      expect(item.text.length).toBeGreaterThan(40);
    }
  });

  it("архив не обещает удаления истории и не ссылается внутрь репозитория", () => {
    expect(NOTES.join(" ").toLowerCase()).toContain("архив");
    expect(JSON.stringify([TIMELINE, NOTES])).not.toMatch(/docs\/|src\/|supabase\.co|workers\.dev/i);
  });
});
