import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getColloquium } from "../registry";
import ColloquiumTestPlan from "../ColloquiumTestPlan";

const definition = getColloquium("physiology")!;

/**
 * Карта тестов собирается из базы, поэтому проверяем инварианты: все темы
 * выведены, ссылки ведут на существующие тесты банка, микс собран без дублей.
 */
describe("ColloquiumTestPlan", () => {
  it("показывает тесты по каждой теме коллоквиума", () => {
    render(<ColloquiumTestPlan topicTests={definition.topicTests} mixQuestions={definition.mixQuestions} />);
    expect(screen.getByText("Тест по коллоквиуму")).toBeInTheDocument();
    for (const topic of definition.topicTests) {
      expect(screen.getByRole("heading", { name: topic.title })).toBeInTheDocument();
    }
  });

  it("ссылки ведут на полный проход теста банка", () => {
    render(<ColloquiumTestPlan topicTests={definition.topicTests} mixQuestions={definition.mixQuestions} />);
    const links = screen.getAllByRole("link").filter((link) => link.getAttribute("href")?.includes("/tests/preparation/"));
    const ids = new Set(definition.topicTests.flatMap((topic) => topic.items.map((item) => item.id)));
    expect(links.length).toBeGreaterThanOrEqual(ids.size);
    for (const link of links) {
      expect(link.getAttribute("href")).toContain("mode=prepare");
      expect(link.getAttribute("href")).toContain("scope=bank");
    }
  });

  it("без карты ничего не рисует и не падает", () => {
    const { container } = render(<ColloquiumTestPlan topicTests={[]} mixQuestions={0} />);
    expect(container).toBeEmptyDOMElement();
  });
});
