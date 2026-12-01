import type { ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FullPassBlock, stageTestId, stageTotals } from "@/components/attestations/FullPassBlock";
import type { AttestationStage } from "@/types/attestations";

const getTest = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => ({ getTest }));

// next/link в jsdom не рендерит href без роутера — подменяем обычной ссылкой.
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string | { pathname?: string }; children: ReactNode }) => (
    <a href={typeof href === "string" ? href : String(href?.pathname || "")} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  getTest.mockReset();
});

function stage(extra: Partial<AttestationStage> = {}): AttestationStage {
  return {
    id: "kr1-check",
    title: "Самопроверка",
    items: [
      { id: "kr1-q1", kind: "test", title: "Вопрос 1", options: ["а", "б"], correct: [0] },
    ],
    ...extra,
  };
}

describe("FullPassBlock: блок «Полный проход» в этапе КР", () => {
  it("без test_id не рендерится: сервер ещё не привязал банк", () => {
    const { container } = render(<FullPassBlock stage={stage()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("берёт тест аттестации, если этап его не задаёт", () => {
    render(<FullPassBlock stage={stage()} fallbackTestId="common-1" />);
    expect(screen.getByRole("link", { name: /Пройти весь банк предмета/ })).toHaveAttribute(
      "href",
      "/tests/preparation/common-1?mode=prepare&count=all&scope=bank",
    );
  });

  it("показывает вопросы и темы из полей сервера и ведёт на весь банк предмета", () => {
    render(<FullPassBlock stage={stage({ test_id: "t-1", question_count: 340, topic_count: 5 })} />);

    expect(screen.getByText("340")).toBeInTheDocument();
    expect(screen.getByText("вопросов")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("тем")).toBeInTheDocument();
    expect(screen.getByText(/Весь банк предмета/)).toBeInTheDocument();

    const full = screen.getByRole("link", { name: /Пройти весь банк предмета \(340\)/ });
    expect(full).toHaveAttribute("href", "/tests/preparation/t-1?mode=prepare&count=all&scope=bank");

    const quick = screen.getByRole("link", { name: /Быстрый срез/ });
    expect(quick).toHaveAttribute("href", "/tests/preparation/t-1?mode=prepare&count=30");
  });

  it("считает количество по группам тем, если question_count нет", () => {
    render(
      <FullPassBlock
        stage={stage({
          test_id: "t-2",
          groups: [
            { topic_title: "Строение атома", question_count: 12 },
            { topic_title: "Химическая связь", question_count: 8 },
          ],
        })}
      />,
    );

    expect(screen.getByRole("link", { name: /Пройти весь банк предмета \(20\)/ })).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("темы")).toBeInTheDocument();
    expect(getTest).not.toHaveBeenCalled();
  });

  it("дочитывает состав через getTest, если сервер не прислал счётчики", async () => {
    getTest.mockResolvedValue({
      ok: true,
      data: {
        questions: [
          { id: "a", topic_title: "Тема 1" },
          { id: "b", topic_title: "Тема 1" },
          { id: "c", topic_title: "Тема 2" },
        ],
      },
    });

    render(<FullPassBlock stage={stage({ test_id: "t-3" })} />);

    await waitFor(() => expect(getTest).toHaveBeenCalledWith("t-3"));
    expect(await screen.findByRole("link", { name: /Пройти весь банк предмета \(3\)/ })).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("на пустом банке показывает сообщение, а не пустую кнопку", async () => {
    getTest.mockResolvedValue({ ok: true, data: { questions: [] } });

    render(<FullPassBlock stage={stage({ test_id: "t-4" })} />);

    expect(await screen.findByText(/пока нет опубликованных вопросов/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Быстрый срез/ })).toBeInTheDocument();
  });

  it("сбой загрузки не ломает блок: остаются входы в проход", async () => {
    getTest.mockResolvedValue({ ok: false, error: { code: "DB_UNAVAILABLE", message: "нет связи" } });

    render(<FullPassBlock stage={stage({ test_id: "t-5" })} />);

    await waitFor(() => expect(getTest).toHaveBeenCalled());
    expect(screen.getByRole("link", { name: /Пройти весь банк предмета/ })).toBeInTheDocument();
    expect(screen.queryByText(/пока нет опубликованных вопросов/i)).not.toBeInTheDocument();
  });
});

describe("хелперы блока", () => {
  it("stageTestId понимает test_id и вложенный test.id, но не мусор", () => {
    expect(stageTestId(stage({ test_id: "a" }))).toBe("a");
    expect(stageTestId(stage({ test: { id: "b" } }))).toBe("b");
    expect(stageTestId(stage())).toBe("");
    expect(stageTestId(stage({ test_id: 42 as any }))).toBe("");
  });

  it("stageTotals не выдумывает числа из пустых групп", () => {
    expect(stageTotals(stage())).toEqual({ total: null, topics: null });
    expect(stageTotals(stage({ groups: [] }))).toEqual({ total: null, topics: null });
    expect(stageTotals(stage({ question_count: 0 }))).toEqual({ total: null, topics: null });
  });
});

describe("FullPassBlock: собирательный тест по темам КР", () => {
  it("сужает банк до тем работы: topics в ссылке и свой заголовок", () => {
    render(
      <FullPassBlock
        stage={stage({ test_id: "t-kr1", question_count: 355, topic_count: 4 })}
        fallbackTopicKeys={["1.1", "1.2", "1.3", "1.4"]}
      />,
    );
    const full = screen.getByRole("link", { name: /Пройти тест по темам КР \(355\)/ });
    expect(full).toHaveAttribute(
      "href",
      "/tests/preparation/t-kr1?mode=prepare&count=all&scope=bank&topics=1.1%2C1.2%2C1.3%2C1.4",
    );
    expect(screen.getByText(/Собирательный тест по темам контрольной/)).toBeInTheDocument();
    expect(screen.getByText(/1\.1, 1\.2, 1\.3, 1\.4/)).toBeInTheDocument();
  });

  it("темы этапа важнее общих тем аттестации", () => {
    render(
      <FullPassBlock
        stage={stage({ test_id: "t-3", topic_keys: ["3.4", "3.5"] })}
        fallbackTopicKeys={["1.1"]}
      />,
    );
    expect(screen.getByRole("link", { name: /Пройти тест по темам КР/ })).toHaveAttribute(
      "href",
      "/tests/preparation/t-3?mode=prepare&count=all&scope=bank&topics=3.4%2C3.5",
    );
  });

  it("без тем остаётся прежний проход по всему предмету", () => {
    render(<FullPassBlock stage={stage({ test_id: "t-1" })} />);
    expect(screen.getByRole("link", { name: /Пройти весь банк предмета/ })).toHaveAttribute(
      "href",
      "/tests/preparation/t-1?mode=prepare&count=all&scope=bank",
    );
  });
});
