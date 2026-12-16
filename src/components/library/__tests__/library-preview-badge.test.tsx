import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LibraryPreviewBadge, LibraryPreviewUnknown } from "@/components/library/LibraryPreviewBadge";

/** стр. 88 — бейдж предпросмотра честно говорит, что будет при открытии файла. */

describe("LibraryPreviewBadge", () => {
  it("inline-файл: «откроется здесь» и kind inline", () => {
    render(<LibraryPreviewBadge name="методичка.pdf" mime="application/pdf" size={1024} />);
    const badge = screen.getByTestId("library-preview-badge");
    expect(badge.dataset.previewKind).toBe("inline");
    expect(badge.textContent).toContain("откроется здесь");
    expect(badge.getAttribute("aria-label")).toContain("PDF-документ");
  });

  it("старый формат: «после конвертации»", () => {
    render(<LibraryPreviewBadge name="лекция.ppt" />);
    const badge = screen.getByTestId("library-preview-badge");
    expect(badge.dataset.previewKind).toBe("conversion");
    expect(badge.textContent).toContain("после конвертации");
  });

  it("неизвестный формат и слишком большой файл: «только скачивание»", () => {
    const first = render(<LibraryPreviewBadge name="архив.xyz" />);
    expect(screen.getByTestId("library-preview-badge").dataset.previewKind).toBe("download_only");
    first.unmount();

    const { unmount } = render(<LibraryPreviewBadge name="огромный.pdf" mime="application/pdf" size={90 * 1024 * 1024} />);
    expect(screen.getByTestId("library-preview-badge").dataset.previewKind).toBe("download_only");
    unmount();
  });

  it("LibraryPreviewUnknown появляется только для нераспознанных файлов", () => {
    render(<LibraryPreviewUnknown name="что-то.xyz" />);
    expect(screen.getByTestId("library-preview-unknown")).toBeTruthy();
  });
});
