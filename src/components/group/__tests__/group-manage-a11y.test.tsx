import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import type { GroupManageView } from "../useGroupManage";
import {
  GroupHomeworkPanel,
  GroupJoinRequestsPanel,
  GroupMembersPanel,
  GroupSettingsPanel,
  GroupWorkshopPanel,
} from "../GroupManagePanels";

/**
 * B-194/B-205/B-206: у полей есть подписи, а повторяющиеся кнопки
 * называют студента и действие — иначе 13 кнопок «OK» и 13 «Заморозить»
 * неразличимы для скринридера.
 */

const members = [
  { user_id: "u1", name: "Иванова Анна", role_in_group: "starosta", email: "a@example.test", course_number: 2 },
  { user_id: "u2", name: "Петров Борис", role_in_group: "student", email: "b@example.test", course_number: 2 },
  { user_id: "u3", name: "Сидорова Вера", role_in_group: "student", email: "c@example.test", course_number: 2 },
];

function makeGm(overrides: Record<string, unknown> = {}): GroupManageView {
  const base = {
    capabilities: { groups: [] },
    groupId: "g1",
    data: {
      group: { display_name: "МБХ 201", course_number: 2, admission_year: 2025, semester: 3, stream: "01" },
      members,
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
    subgroups: { u1: "", u2: "", u3: "" },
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
  };
  return { ...base, ...overrides } as unknown as GroupManageView;
}

function allPanels(gm: GroupManageView) {
  return (
    <>
      <GroupSettingsPanel gm={gm} />
      <GroupMembersPanel gm={gm} />
      <GroupJoinRequestsPanel gm={gm} />
      <GroupWorkshopPanel gm={gm} />
      <GroupHomeworkPanel gm={gm} />
    </>
  );
}

describe("кабинет старосты: подписи полей", () => {
  it("у каждого поля есть доступное имя (label или aria-label)", () => {
    const { container } = render(allPanels(makeGm({
      data: {
        group: { display_name: "МБХ 201", course_number: 2, admission_year: 2025, semester: 3, stream: "01" },
        members,
        join_requests: [],
        workshop_items: [],
        homeworks: [{ id: "h1", title: "Эссе по гистологии" }],
      },
      homeworkDrafts: { h1: { title: "Эссе по гистологии", due: "2026-12-10" } },
    })));

    const fields = Array.from(container.querySelectorAll("input, select, textarea"));
    expect(fields.length).toBeGreaterThan(0);
    for (const field of fields) {
      expect(field).toHaveAccessibleName();
    }
  });

  it("поле «Подгруппа» подписано именем студента", () => {
    render(<GroupMembersPanel gm={makeGm()} />);

    expect(screen.getByRole("textbox", { name: "Подгруппа: Иванова Анна" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Подгруппа: Петров Борис" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Подгруппа: Сидорова Вера" })).toBeInTheDocument();
  });
});

describe("кабинет старосты: повторяющиеся кнопки", () => {
  it("кнопки сохранения подгруппы различаются именами студентов", () => {
    render(<GroupMembersPanel gm={makeGm()} />);

    const buttons = screen.getAllByRole("button", { name: /Сохранить подгруппу/ });
    const names = buttons.map((button) => button.getAttribute("aria-label"));
    expect(buttons).toHaveLength(3);
    expect(new Set(names).size).toBe(3);
    expect(names).toContain("Сохранить подгруппу: Иванова Анна");
  });

  it("кнопки заморозки называют и действие, и студента", () => {
    render(<GroupMembersPanel gm={makeGm()} />);

    expect(screen.getByRole("button", { name: "Заморозить доступ: Петров Борис" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Заморозить доступ/ })).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "OK" })).toBeNull();
  });

  it("для замороженного курса кнопка называется «Разморозить доступ»", () => {
    render(<GroupMembersPanel gm={makeGm({
      data: {
        group: { display_name: "МБХ 201" },
        members: [{ ...members[1], course_source: "override" }],
        join_requests: [],
        workshop_items: [],
        homeworks: [],
      },
    })} />);

    expect(screen.getByRole("button", { name: "Разморозить доступ: Петров Борис" })).toBeInTheDocument();
  });
});

describe("кабинет старосты: пустые состояния", () => {
  it("пустые списки объясняют, что появится в секции", () => {
    render(allPanels(makeGm({
      data: {
        group: { display_name: "МБХ 201" },
        members: [],
        join_requests: [],
        workshop_items: [],
        homeworks: [],
      },
    })));

    expect(screen.getByText(/В группе пока нет студентов/)).toBeInTheDocument();
    expect(screen.getByText(/Новых заявок нет/)).toBeInTheDocument();
    expect(screen.getByText(/Материалов пока нет/)).toBeInTheDocument();
    expect(screen.getByText(/ДЗ пока нет/)).toBeInTheDocument();
  });

  it("секции не падают, если массивы не пришли с сервера", () => {
    const gm = makeGm({ data: { group: { display_name: "МБХ 201" } } });
    expect(() => render(allPanels(gm))).not.toThrow();
    expect(screen.getByText(/В группе пока нет студентов/)).toBeInTheDocument();
  });
});
