import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Экран звонка ужимается только на НИЗКИХ экранах. `landscape:` у Tailwind —
 * это `orientation: landscape`, а десктопное окно 1440×900 тоже ландшафтное:
 * правило `flex-none` у ленты ставило футер посередине карточки, а в телефоне
 * боком кнопки уезжали за границу. Поэтому — `[@media(max-height:520px)]`.
 */
describe("вёрстка звонка", () => {
  const raw = readFileSync(join(process.cwd(), "src/components/tutor/call/ui/CallScreen.tsx"), "utf8");
  // Комментарии объясняют запрет — их не считаем: ищем только в коде.
  const source = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  it("не использует landscape: — десктоп тоже ландшафтный", () => {
    expect(source).not.toMatch(/(^|[\s"'`])landscape:/);
  });

  it("ужимает только низкие экраны", () => {
    expect(source).toContain("[@media(max-height:520px)]:");
  });

  it("карточка на десктопе имеет явную высоту, иначе overflow-hidden режет футер", () => {
    expect(source).toMatch(/sm:h-\[min\(88dvh,44rem\)\]/);
  });
});
