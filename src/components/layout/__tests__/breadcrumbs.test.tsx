import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => ({ value: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.value,
}));

import { Breadcrumbs } from "@/components/layout/Breadcrumbs";

/**
 * B-154: последняя крошка страницы предмета показывала технический слаг
 * (`histology`) вместо названия. B-003: UUID попытки в крошках не рендерится.
 */
describe("Breadcrumbs", () => {
  it("слаг предмета показывается названием, а не техникой", () => {
    pathname.value = "/subjects/histology";
    render(<Breadcrumbs />);
    expect(screen.getByText("Гистология")).toBeInTheDocument();
    expect(screen.queryByText("histology")).not.toBeInTheDocument();
  });

  it("неизвестный слаг остаётся как есть, без пустой крошки", () => {
    pathname.value = "/subjects/unknown-thing";
    render(<Breadcrumbs />);
    expect(screen.getByText("unknown thing")).toBeInTheDocument();
  });

  it("UUID попытки не попадает в крошки", () => {
    pathname.value = "/tests/attempt/b62756f9-9b32-48e3-9254-9e05615c6885";
    render(<Breadcrumbs />);
    expect(screen.queryByText(/b62756f9/)).not.toBeInTheDocument();
    expect(screen.getByText("Тесты")).toBeInTheDocument();
  });

  it("сегмент preparation подписан по-русски, а не техническим слагом (У-316)", () => {
    pathname.value = "/tests/preparation/b62756f9-9b32-48e3-9254-9e05615c6885";
    render(<Breadcrumbs />);
    expect(screen.getByText("Подготовка")).toBeInTheDocument();
    expect(screen.queryByText("preparation")).not.toBeInTheDocument();
  });
});
