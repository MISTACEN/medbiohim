/**
 * У-657. Каркас визуальной регрессии: 5 экранов × 2 темы.
 *
 * Снимки сравниваются с эталонами Playwright (`toHaveScreenshot`), поэтому
 * тест включается только явно: E2E_VISUAL=1 + SMOKE_BASE_URL (или E2E_LOCAL=1).
 * Без стенда все 10 кейсов skip — CI не зависит от картинок и шрифтов.
 *
 * Первый прогон с `--update-snapshots` создаёт эталоны:
 *   E2E_VISUAL=1 SMOKE_BASE_URL=… npx playwright test e2e/visual.spec.ts --update-snapshots
 */
import { expect, test } from "@playwright/test";

import { SKIP_NO_STAND, STAND, openApp, setTheme } from "./lib/auth";

const ENABLED = STAND && process.env.E2E_VISUAL === "1";

/** Экраны, которые ломаются тише всего: шелл, карточки, таблица, форма, тест. */
const SCREENS = ["/", "/subjects", "/schedule", "/tests", "/help"] as const;
const THEMES = ["classic-light", "classic-dark"] as const;

test.describe("Визуальная регрессия", () => {
  for (const theme of THEMES) {
    for (const screen of SCREENS) {
      const name = `${screen === "/" ? "home" : screen.slice(1).replaceAll("/", "-")}-${theme}`;
      test(`${screen} · ${theme}`, async ({ page }) => {
        test.skip(!ENABLED, `${SKIP_NO_STAND} (и/или E2E_VISUAL≠1)`);
        await setTheme(page, theme);
        await openApp(page, screen);

        // Детерминированность: без анимаций, без случайных картинок.
        await page.addStyleTag({
          content: "*,*::before,*::after{transition:none!important;animation:none!important}",
        });
        await expect(page).toHaveScreenshot(`${name}.png`, {
          fullPage: false,
          animations: "disabled",
          maxDiffPixelRatio: 0.02,
        });
      });
    }
  }
});
