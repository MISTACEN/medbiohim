import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DataTable, type DataTableColumn } from "../DataTable";

type Row = { id: string; title: string };

const rows: Row[] = [
  { id: "1", title: "Первый" },
  { id: "2", title: "Второй" },
  { id: "3", title: "Третий" },
];

const columns: Array<DataTableColumn<Row>> = [
  { key: "title", header: "Билет", render: (row) => row.title },
];

describe("DataTable: пагинация и поиск (B-034)", () => {
  it("по умолчанию листает сама", () => {
    render(<DataTable rows={rows} columns={columns} rowKey={(row) => row.id} pageSize={2} />);
    expect(screen.getAllByText(/Первый|Второй/)).toHaveLength(2);
    expect(screen.queryByText("Третий")).not.toBeInTheDocument();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
  });

  it("paginate=false отдаёт все строки и не рисует второй пейджер", () => {
    render(
      <DataTable rows={rows} columns={columns} rowKey={(row) => row.id} paginate={false} pageSize={2} />,
    );
    expect(screen.getByText("Третий")).toBeInTheDocument();
    expect(screen.queryByText("Вперёд")).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Поиск…")).not.toBeInTheDocument();
  });

  it("без searchText поиска внутри таблицы нет — он остаётся серверным", () => {
    render(<DataTable rows={rows} columns={columns} rowKey={(row) => row.id} paginate={false} />);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
