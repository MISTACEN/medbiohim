import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DataTable, tableSummaryText, type DataTableColumn } from "../DataTable";

/**
 * У-515 (B-196/B-183): пустое значение не рисуется прочерком или «0 записей»,
 * пока данные ещё грузятся. Загрузка говорит правду, пусто — только после
 * ответа сервера, ошибка — с кнопкой повтора.
 */
type Row = { id: string; title: string };

const columns: Array<DataTableColumn<Row>> = [{ key: "title", header: "Билет", render: (row) => row.title }];

describe("DataTable: три состояния вместо пустого значения (У-515)", () => {
  it("во время загрузки не пишет «0 записей», а показывает скелетон и «Загружаю…»", () => {
    const { container } = render(
      <DataTable rows={[]} columns={columns} rowKey={(row) => row.id} loading />,
    );

    expect(screen.getByText("Загружаю…")).toBeInTheDocument();
    expect(screen.queryByText("0 записей")).not.toBeInTheDocument();
    expect(screen.queryByText("Записей нет.")).not.toBeInTheDocument();
    expect(container.querySelectorAll("tbody tr")).toHaveLength(6);
  });

  it("после ответа сервера пустая таблица честно говорит, что записей нет", () => {
    render(<DataTable rows={[]} columns={columns} rowKey={(row) => row.id} />);

    expect(screen.getByText("0 записей")).toBeInTheDocument();
    expect(screen.getByText("Записей нет.")).toBeInTheDocument();
    expect(screen.queryByText("Загружаю…")).not.toBeInTheDocument();
  });

  it("своё пустое состояние важнее подписи по умолчанию", () => {
    render(
      <DataTable
        rows={[]}
        columns={columns}
        rowKey={(row) => row.id}
        empty="Пока нет вопросов — они появятся после импорта"
      />,
    );

    expect(screen.getByText("Пока нет вопросов — они появятся после импорта")).toBeInTheDocument();
    expect(screen.queryByText("Записей нет.")).not.toBeInTheDocument();
  });

  it("ошибка — это alert с кнопкой «Повторить», а не пустая таблица", () => {
    const onRetry = vi.fn();
    render(
      <DataTable
        rows={[]}
        columns={columns}
        rowKey={(row) => row.id}
        error="Не удалось загрузить вопросы"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Не удалось загрузить вопросы");
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("подпись под таблицей: диапазон, «0 записей» и «Загружаю…»", () => {
    expect(tableSummaryText({ loading: true, total: 0, start: 0, visible: 0 })).toBe("Загружаю…");
    expect(tableSummaryText({ loading: false, total: 0, start: 0, visible: 0 })).toBe("0 записей");
    expect(tableSummaryText({ loading: false, total: 42, start: 25, visible: 25 })).toBe("26–42 из 42");
  });
});
