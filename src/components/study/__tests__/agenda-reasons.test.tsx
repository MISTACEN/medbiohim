import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AgendaTimeline, agendaReason } from "@/components/study/AgendaTimeline";
import type { AgendaItem } from "@/lib/study/agenda";

/**
 * Ф6-07: в ленте дня «почему это в плане».
 *
 * Проверка: у пункта каждого типа видна своя причина; у пункта без данных
 * причины нет; в разметке нет text-slate-300/400 (контраст в тёмной теме).
 */

const TODAY = "2026-12-06";

function base(
  id: string,
  kind: AgendaItem["kind"],
  over: Partial<AgendaItem> = {},
): AgendaItem {
  return {
    id,
    kind,
    label: kind,
    title: id,
    subject: null,
    date: null,
    time: null,
    urgent: false,
    ...over,
  };
}

/** Пункты разных типов — каждый несёт данные для своей причины. */
const items: AgendaItem[] = [
  // Тема с низким освоением (готовность к событию).
  base("exam-1", "exam", {
    label: "экзамен",
    title: "Гистология — экзамен",
    subject: "Гистология",
    date: "2026-12-20",
    urgent: true,
    masteryPct: 62,
  }),
  // Дедлайн: сколько дней осталось.
  base("credit-1", "credit", {
    label: "зачёт",
    title: "Ботаника — зачёт",
    subject: "Ботаника",
    date: "2026-12-11",
    daysLeft: 5,
  }),
  // Дедлайн: просрочено.
  base("cw-1", "control_work", {
    label: "контрольная",
    title: "Микробиология — контрольная",
    subject: "Микробиология",
    date: "2026-12-04",
    daysLeft: -2,
    urgent: true,
  }),
  // Дедлайн ДЗ: явная метка из слоя данных.
  base("hw-1", "homework", {
    label: "ДЗ",
    title: "Домашнее задание",
    subject: "Гистология",
    date: "2026-12-09",
    meta: "срок близко",
  }),
  // Повторение по SRS: явная метка «пора повторить: N карточек».
  base("srs-1", "homework", {
    label: "Повторение",
    title: "SRS-повторение",
    subject: "Фармакология",
    meta: "пора повторить: 5 карточек",
  }),
  // Отработка.
  base("asg-1", "assignment", {
    label: "Отработка",
    title: "Тема: Осмос",
    subject: "Физиология",
  }),
  // Расписание — рядовое занятие (идёт в компактный блок по дням).
  base("lesson-1", "lesson", {
    label: "занятие",
    title: "Гистология",
    subject: "Гистология",
    date: "2026-12-06",
    time: "09:00",
  }),
];

/** Пункт без данных для причины — ни meta, ни освоение, ни дедлайн. */
const noDataItem = base("no-data", "assessment", {
  label: "аттестация",
  title: "Аттестация без данных",
  subject: "Гистология",
});

describe("agendaReason: логика причины по типу", () => {
  it("низкое освоение → «освоено N%»", () => {
    expect(agendaReason(items[0], TODAY)).toBe("освоено 62%");
  });
  it("дедлайн: дни до события", () => {
    expect(agendaReason(items[1], TODAY)).toBe("через 5 дней");
  });
  it("дедлайн: просрочено", () => {
    expect(agendaReason(items[2], TODAY)).toBe("просрочено");
  });
  it("дедлайн ДЗ из явной метки", () => {
    expect(agendaReason(items[3], TODAY)).toBe("срок близко");
  });
  it("SRS из явной метки «пора повторить: N карточек»", () => {
    expect(agendaReason(items[4], TODAY)).toBe("пора повторить: 5 карточек");
  });
  it("отработка", () => {
    expect(agendaReason(items[5], TODAY)).toBe("нужна отработка");
  });
  it("расписание", () => {
    expect(agendaReason(items[6], TODAY)).toBe("занятие по расписанию");
  });
  it("нет данных → причины нет", () => {
    expect(agendaReason(noDataItem, TODAY)).toBeNull();
  });
  it("дедлайн считает из даты, когда daysLeft не задан", () => {
    const d = base("d", "exam", { label: "экзамен", title: "Экзамен", date: "2026-12-08" });
    expect(agendaReason(d, TODAY)).toBe("через 2 дня");
  });
});

describe("AgendaTimeline: причина в разметке ленты", () => {
  it("у каждого пункта разных типов видна своя причина", () => {
    render(
      <AgendaTimeline
        agenda={items}
        loading={false}
        onPrep={vi.fn()}
        onPlan={vi.fn()}
      />,
    );
    expect(screen.getByText("освоено 62%")).toBeInTheDocument();
    expect(screen.getByText("через 5 дней")).toBeInTheDocument();
    expect(screen.getByText("просрочено")).toBeInTheDocument();
    expect(screen.getByText("срок близко")).toBeInTheDocument();
    expect(screen.getByText("пора повторить: 5 карточек")).toBeInTheDocument();
    expect(screen.getByText("нужна отработка")).toBeInTheDocument();
    // Расписание — в компактном блоке по дням.
    expect(screen.getByText("занятие по расписанию")).toBeInTheDocument();
  });

  it("у пункта без данных причины нет", () => {
    const { container } = render(
      <AgendaTimeline
        agenda={[noDataItem]}
        loading={false}
        onPrep={vi.fn()}
        onPlan={vi.fn()}
      />,
    );
    expect(container.querySelector("[data-reason]")).toBeNull();
  });

  it("не дублирует метку: meta показан как причина, а не второй раз", () => {
    const { container } = render(
      <AgendaTimeline
        agenda={[items[3]]}
        loading={false}
        onPrep={vi.fn()}
        onPlan={vi.fn()}
      />,
    );
    // «срок близко» — ровно одна строка (причина), не две.
    const matches = screen.getAllByText("срок близко");
    expect(matches).toHaveLength(1);
    expect(container.querySelector("[data-reason]")).not.toBeNull();
  });

  it("не ломает контраст: в разметке нет text-slate-300/400", () => {
    const { container } = render(
      <AgendaTimeline
        agenda={items}
        loading={false}
        onPrep={vi.fn()}
        onPlan={vi.fn()}
      />,
    );
    const html = container.innerHTML;
    expect(html).not.toContain("text-slate-300");
    expect(html).not.toContain("text-slate-400");
    // Причина — приглушённым токеном темы, а не зашитым серым.
    expect(html).toContain("text-[var(--muted)]");
  });
});
