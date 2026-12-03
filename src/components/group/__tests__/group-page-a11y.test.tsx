import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

/** B-181: у страницы кабинета старосты есть h1 с текстом в любом состоянии. */

const { state } = vi.hoisted(() => ({ state: { gm: {} as Record<string, unknown> } }));

vi.mock("@/components/group/useGroupManage", () => ({ useGroupManage: () => state.gm }));
vi.mock("@/components/group/JoinRequests", () => ({
  JoinRequests: () => <section aria-label="Заявки на вступление" />,
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

import GroupManagePage from "@/app/group/page";

function makeGm(overrides: Record<string, unknown> = {}) {
  return {
    capabilities: { groups: [{ group_id: "g1", group_name: "МБХ 201" }] },
    groupId: "g1",
    data: {
      group: { display_name: "МБХ 201", course_number: 2, admission_year: 2025, semester: 3, stream: "01" },
      members: [],
      join_requests: [],
      workshop_items: [],
      homeworks: [],
    },
    loading: false,
    busy: "",
    note: "",
    error: "",
    groupForm: { semester: "3", stream: "01" },
    setGroupForm: () => {},
    subgroups: {},
    setSubgroups: () => {},
    courseBusy: "",
    homeworkDrafts: {},
    setHomeworkDrafts: () => {},
    request: { kind: "course_change", value: "", reason: "" },
    setRequest: () => {},
    starosta: true,
    load: () => {},
    saveGroup: () => {},
    saveSubgroup: () => {},
    toggleCourseFreeze: () => {},
    saveHomework: () => {},
    curateWorkshop: () => {},
    reviewJoin: () => {},
    sendRequest: () => {},
    ...overrides,
  };
}

describe("страница кабинета старосты: заголовок и селектор группы", () => {
  beforeEach(() => {
    state.gm = makeGm();
  });

  it("главный заголовок — h1 с текстом, а не сразу h2", () => {
    render(<GroupManagePage />);

    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("Кабинет старосты");
  });

  it("во время загрузки h1 тоже есть", () => {
    state.gm = makeGm({ loading: true });
    render(<GroupManagePage />);

    expect(screen.getByRole("heading", { level: 1, name: "Кабинет старосты" })).toBeInTheDocument();
  });

  it("у выбора группы есть доступное имя", () => {
    render(<GroupManagePage />);

    expect(screen.getByRole("combobox", { name: "Группа" })).toBeInTheDocument();
  });
});
