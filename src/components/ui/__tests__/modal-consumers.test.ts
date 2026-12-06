import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * B-222: «один рефакторинг» модалок. Три окна (`HomeworkCard`,
 * `PrepChecklist`, `PrepPlan`) рисовали собственный `fixed inset-0` с
 * `role="dialog"` — без Tab-ловушки, возврата фокуса и блокировки прокрутки.
 * Тест держит их на общем `Modal`: своя разметка не должна вернуться.
 */
const CONSUMERS = [
  "src/components/homework/HomeworkCard.tsx",
  "src/components/study/PrepChecklist.tsx",
  "src/components/study/PrepPlan.tsx",
];

describe("модалки-потребители используют общий Modal", () => {
  for (const file of CONSUMERS) {
    it(`${path.basename(file)} не рисует свой dialog`, () => {
      const source = readFileSync(path.join(process.cwd(), file), "utf8");
      expect(source).toContain('from "@/components/ui/Modal"');
      expect(source).not.toContain('role="dialog"');
      expect(source).not.toContain('aria-modal="true"');
    });
  }
});
