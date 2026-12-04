import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { CHECKS, DOES_NOT, SEES, VOICE } from "../content";

/**
 * Страница про ИИ обещает студенту конкретные лимиты. Тест сверяет их с
 * кодом квот: если лимит поменяют, страница не должна врать.
 */
describe("ai-guide: содержание страницы", () => {
  it("три блока непустые и говорят про материалы сайта", () => {
    for (const list of [SEES, DOES_NOT, VOICE]) {
      expect(list.length).toBeGreaterThanOrEqual(3);
      for (const item of list) expect(item.text.trim().length).toBeGreaterThan(25);
    }
    const text = SEES.map((s) => s.text).join(" ").toLowerCase();
    expect(text).toContain("материал");
  });

  it("квоты на странице совпадают с кодом", () => {
    const source = readFileSync(
      join(process.cwd(), "workers/api/src/lib/ai-usage.ts"),
      "utf8",
    );
    expect(source).toMatch(/voice_turn:\s*200/);
    expect(source).toMatch(/oral_exam:\s*40/);
    const page = JSON.stringify(VOICE);
    expect(page).toContain("200");
    expect(page).toContain("40");
  });

  it("не обещает оценку и не раскрывает внутренности", () => {
    const text = JSON.stringify([SEES, DOES_NOT, VOICE, CHECKS]).toLowerCase();
    expect(text).toContain("не ставит оценки");
    expect(text).not.toMatch(/api[_-]?key|token|supabase\.co|workers\.dev/);
  });
});
