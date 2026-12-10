import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FEATURE_LABELS, MODEL_LABELS, PROVIDER_LABELS, SplitTable, prettyModelKey } from "../AiUsageTable";

const row = (key: string) => ({
  key,
  calls: 10,
  ok: 9,
  errors: 1,
  rate_limited: 0,
  avg_latency_ms: 500,
  p95_latency_ms: 900,
});

describe("ИИ-расход: подписи вместо технических ключей (B-036)", () => {
  it("функция показывается по-русски, ключ — в title ячейки", () => {
    render(
      <SplitTable
        title="По функциям"
        rows={[row("tutor_chat")]}
        labels={{ tutor_chat: "Ответы тьютора" }}
      />,
    );
    const cell = screen.getByText("Ответы тьютора");
    expect(cell).toBeInTheDocument();
    expect(cell).toHaveAttribute("title", "Ответы тьютора · tutor_chat");
  });

  it("модели и провайдеры подписаны человекочитаемо", () => {
    render(<SplitTable title="По моделям" rows={[row("gpt-4o-mini")]} labels={MODEL_LABELS} />);
    const model = screen.getByText("OpenAI GPT-4o mini");
    expect(model).toHaveAttribute("title", "OpenAI GPT-4o mini · gpt-4o-mini");

    render(<SplitTable title="По провайдерам" rows={[row("cloudflare")]} labels={PROVIDER_LABELS} />);
    expect(screen.getByText("Cloudflare Workers AI")).toBeInTheDocument();
  });

  it("неизвестная модель не остаётся сырым @cf-ключом", () => {
    expect(prettyModelKey("@cf/meta/some-new-model")).toBe("meta/some new model");
    expect(prettyModelKey("@cf/meta/llama-3.2-3b-instruct")).toBe("Cloudflare Llama 3.2 3B");
  });

  it("функции воркера tests_open/practice_open и unknown подписаны (B-036)", () => {
    render(<SplitTable title="По функциям" rows={[row("tests_open"), row("practice_open")]} labels={FEATURE_LABELS} />);
    expect(screen.getByText("Проверка открытого ответа в тесте")).toBeInTheDocument();
    expect(screen.getByText("Проверка открытого ответа в практикуме")).toBeInTheDocument();

    render(<SplitTable title="По провайдерам" rows={[row("unknown")]} labels={PROVIDER_LABELS} />);
    expect(screen.getByText("Не определён")).toBeInTheDocument();
    expect(screen.queryByText("unknown")).not.toBeInTheDocument();
  });
});
