import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GroupLibraryMaterialAccess } from "@/components/library/GroupLibraryMaterialAccess";
import type { GroupLibraryMaterial, Viewer } from "@/lib/groupLibrary";

const student: Viewer = {
  userId: "u-student",
  platformRole: "student",
  memberships: [{ groupId: "g1", role: "student", isActive: true }],
};

const material: GroupLibraryMaterial = {
  id: "m1",
  title: "Конспект по ферментам",
  ownerId: "u-owner",
  fileId: "f1",
  groupIds: ["g1"],
  sharedWithUserIds: [],
  access: { listing: "group", download: "viewers", coManagerUserIds: [], blockedUserIds: [] },
  uploadedAt: "2026-12-17T10:00:00.000Z",
};

describe("GroupLibraryMaterialAccess", () => {
  it("рядовой участник видит просмотр и скачивание, но не удаление и не управление доступом", () => {
    render(<GroupLibraryMaterialAccess viewer={student} material={material} />);
    expect(screen.getByTestId("group-library-access-note").textContent).toBe("Доступно: просмотр, скачивание");
    expect(screen.getByTestId("group-library-permission-view").getAttribute("data-allowed")).toBe("true");
    expect(screen.getByTestId("group-library-permission-download").getAttribute("data-allowed")).toBe("true");
    expect(screen.getByTestId("group-library-permission-delete").getAttribute("data-allowed")).toBe("false");
    expect(screen.getByTestId("group-library-permission-manage_access").getAttribute("data-allowed")).toBe("false");
  });

  it("материал вне группы: «Материал недоступен», все права «нет»", () => {
    const outsider: Viewer = { userId: "u-outsider", platformRole: "student", memberships: [] };
    render(<GroupLibraryMaterialAccess viewer={outsider} material={material} />);
    expect(screen.getByTestId("group-library-access-note").textContent).toBe("Материал недоступен");
    expect(screen.getAllByText(/нет$/)).toHaveLength(7);
  });

  it("без материала компонент не падает", () => {
    render(<GroupLibraryMaterialAccess viewer={null} material={null} />);
    expect(screen.getByTestId("group-library-access-note").textContent).toBe("Материал недоступен");
  });
});
