import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import QuestionSources from "../QuestionSources";
import { questions } from "../data";

describe("QuestionSources: методичка, разбор и лекции", () => {
  it("показывает методичку раздела, разбор и ссылки на лекции вопроса", () => {
    render(<QuestionSources question={questions[0]} sectionId="vozbudimye" />);
    const manual = screen.getByTestId("question-manual");
    expect(manual).toHaveTextContent("Вводное занятие. Физиология возбудимых систем");
    expect(manual).toHaveAttribute("href", "/library/physiology/vozbudimye-sistemy.docx");

    const source = screen.getByTestId("question-source-ref");
    expect(source).toHaveTextContent("Разбор:");
    expect(source).toHaveTextContent(/vozbudimye-sistemy-.*\.md/);

    const lectures = screen.getByTestId("question-lectures");
    const links = lectures.querySelectorAll("a");
    expect(links.length).toBeGreaterThan(0);
    expect(links[0].getAttribute("href")).toMatch(/^\/lectures\/lec-/);
    expect(links[0].textContent?.length).toBeGreaterThan(3);
  });

  it("без раздела методичка не рисуется, остальные материалы остаются", () => {
    render(<QuestionSources question={questions[0]} />);
    expect(screen.queryByTestId("question-manual")).toBeNull();
    expect(screen.getByTestId("question-lectures")).toBeInTheDocument();
    expect(screen.getByTestId("question-source-ref")).toBeInTheDocument();
  });

  it("вопрос без материалов не рисует пустой блок", () => {
    const { container } = render(
      <QuestionSources
        question={{ ...questions[0], source: null, lectures: [] }}
      />,
    );
    expect(container.querySelector('[data-testid="question-sources"]')).toBeNull();
  });

  it("незнакомая лекция получает понятную подпись, а не пустую ссылку", () => {
    render(
      <QuestionSources
        question={{ ...questions[0], lectures: ["lec-test-1"] }}
        sectionId="serdce"
      />,
    );
    expect(screen.getByRole("link", { name: "Лекция lec-test-1" })).toHaveAttribute(
      "href",
      "/lectures/lec-test-1",
    );
    expect(screen.getByTestId("question-manual")).toHaveAttribute(
      "href",
      "/library/physiology/serdce-sosudistaya.doc",
    );
  });
});
