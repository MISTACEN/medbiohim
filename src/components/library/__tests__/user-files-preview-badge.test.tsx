import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * «Мои файлы»: до открытия файла видно, что будет при клике — встроенный
 * просмотр, конвертация старого формата или только скачивание. Бейдж
 * LibraryPreviewBadge подключён в список файлов (раньше компонент был написан
 * и покрыт тестом, но на экран не попадал).
 */

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u-1" } }),
}));

import UserFiles from "@/components/library/UserFiles";
import { addUserFile, type UserFile } from "@/lib/libraryFiles";

function file(over: Partial<UserFile>): UserFile {
  return {
    id: "f",
    name: "Файл.pdf",
    mime: "application/pdf",
    size: 1024,
    subjectSlug: "",
    collection: "",
    addedAt: "2026-12-26T10:00:00.000Z",
    progressPercent: 0,
    bookmarks: [],
    notes: "",
    ...over,
  };
}

function badgeKindFor(name: string): string | null {
  const item = screen.getByText(name).closest("li");
  return item?.querySelector('[data-testid="library-preview-badge"]')?.getAttribute("data-preview-kind") ?? null;
}

beforeEach(() => {
  window.localStorage.clear();
});

describe("«Мои файлы»: бейдж предпросмотра в списке", () => {
  it("PDF — «откроется здесь», старый DOC — «после конвертации», RAR — только скачивание", () => {
    addUserFile(file({ id: "f-1", name: "Методичка.pdf", mime: "application/pdf", collection: "Гистология" }));
    addUserFile(file({ id: "f-2", name: "Схема.doc", mime: "application/msword", addedAt: "2026-12-26T10:01:00.000Z" }));
    addUserFile(file({ id: "f-3", name: "Архив.rar", mime: "application/x-rar-compressed", addedAt: "2026-12-26T10:02:00.000Z" }));

    render(<UserFiles />);

    expect(screen.getAllByTestId("library-preview-badge")).toHaveLength(3);
    expect(badgeKindFor("Методичка.pdf")).toBe("inline");
    expect(badgeKindFor("Схема.doc")).toBe("conversion");
    expect(badgeKindFor("Архив.rar")).toBe("download_only");
  });

  it("слишком большой файл помечается как доступный только скачиванием", () => {
    addUserFile(file({ id: "f-big", name: "Атлас.pdf", mime: "application/pdf", size: 90 * 1024 * 1024 }));

    render(<UserFiles />);

    const badge = screen.getByTestId("library-preview-badge");
    expect(badge).toHaveAttribute("data-preview-kind", "download_only");
    expect(badge).toHaveAttribute("title", expect.stringContaining("Больше 80 МБ"));
  });
});
