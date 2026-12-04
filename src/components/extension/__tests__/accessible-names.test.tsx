import { render } from "@testing-library/react";
// @ts-expect-error — у пакета нет "types" в exports, но типы лежат рядом (dist/index.d.ts).
import { computeAccessibleName } from "dom-accessibility-api";
import { describe, expect, it } from "vitest";

/**
 * B-042: на /extension каждая ссылка называет действие, а иконки — от стрелки
 * «назад» до бейджа браузера — декоративны и скрыты от скринридера.
 */

import ExtensionPage from "@/app/extension/page";

describe("B-042: доступные имена на /extension", () => {
  it("у всех ссылок есть имя, иконки скрыты", () => {
    const { container } = render(<ExtensionPage />);

    const controls = Array.from(
      container.querySelectorAll<HTMLElement>('a[href], button, [role="button"]'),
    );
    expect(controls.length).toBeGreaterThanOrEqual(3);

    const unnamed = controls
      .filter((control) => !computeAccessibleName(control).trim())
      .map((control) => control.outerHTML.slice(0, 160));
    expect(unnamed).toEqual([]);

    const exposed = Array.from(container.querySelectorAll("svg")).filter(
      (icon) => icon.getAttribute("aria-hidden") !== "true",
    );
    expect(exposed).toHaveLength(0);
  });

  it("ссылка на скачивание и ручной импорт названы по действию", () => {
    const { getByRole } = render(<ExtensionPage />);
    expect(getByRole("link", { name: /Скачать расширение/ })).toHaveAttribute(
      "href",
      "/downloads/medbiohim-importer.zip",
    );
    expect(getByRole("link", { name: /Импорт вручную без расширения/ })).toHaveAttribute(
      "href",
      "/university/import",
    );
  });
});
