import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

import { MaterialsTab } from "@/components/subjects/MaterialsTab";
import { MaterialReader } from "@/components/subjects/MaterialReader";
import type { SubjectController } from "@/components/subjects/useSubjectPage";

/**
 * Ф7-06: двусторонняя связь «материал ↔ тема плана».
 *
 * Материал помнит свою тему (`topic_id`/`topic_title`) — карточка и читалка
 * показывают ссылку «Тема: …» на вкладку плана; `?topic=<id>` сужает список
 * «Материалов» до одной темы и показывает сброс «Все материалы». Обратное
 * направление (из темы плана в её материалы) адресуется тем же параметром:
 * `?tab=materials&topic=<id>`.
 */
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: ReactNode }) => <a href={href}>{children}</a>,
}));

const MATERIALS: any[] = [
  {
    id: "m1",
    title: "Конспект по эпителию",
    type: "lecture",
    topic_id: "t1",
    topic_title: "Эпителиальные ткани",
    content_html: "<p>Однослойный эпителий, базальная мембрана…</p>",
  },
  {
    // Материал вне плана: темы у него нет, и карточка не должна ломаться.
    id: "m2",
    title: "Общая методичка кафедры",
    type: "pdf",
    content_html: "<p>Правила оформления протоколов.</p>",
  },
  {
    id: "m3",
    title: "Схема крови",
    type: "table",
    topic_id: "t2",
    topic_title: "Кровь и лимфа",
  },
];

function renderTab(props: Partial<Parameters<typeof MaterialsTab>[0]> = {}) {
  const onRead = vi.fn();
  const onSelectTab = vi.fn();
  render(
    <MaterialsTab
      histology={false}
      materialsRich={MATERIALS}
      subjectLibrary={[]}
      onRead={onRead}
      onSelectTab={onSelectTab}
      {...props}
    />,
  );
  return { onRead, onSelectTab };
}

function readerPage(material: any): SubjectController {
  return {
    activeMaterial: material,
    setActiveMaterial: vi.fn(),
    subject: { name: "Гистология" },
    subjectId: "subj-1",
    materialLoading: false,
    materialError: "",
  } as unknown as SubjectController;
}

beforeEach(() => {
  window.history.replaceState({}, "", "/subjects/physiology?tab=materials");
});

describe("связь материала с темой плана", () => {
  it("у материала с темой есть ссылка «Тема: …» на вкладку плана", () => {
    renderTab();

    expect(screen.getByRole("link", { name: "Тема: Эпителиальные ткани" })).toHaveAttribute(
      "href",
      "/subjects/physiology?tab=plan&topic=t1",
    );
    expect(screen.getByRole("link", { name: "Тема: Кровь и лимфа" })).toHaveAttribute(
      "href",
      "/subjects/physiology?tab=plan&topic=t2",
    );
  });

  it("материал без topic_id рендерится без блока темы", () => {
    renderTab();

    const card = screen.getByText("Общая методичка кафедры").closest("article") as HTMLElement;
    expect(card).not.toBeNull();
    expect(within(card).queryByRole("link")).toBeNull();
    // Кнопка чтения остаётся: поведение материалов вне плана не изменилось.
    expect(within(card).getByRole("button", { name: /Читать материал/ })).toBeInTheDocument();
  });

  it("фильтр ?topic= оставляет материалы одной темы и показывает сброс", () => {
    window.history.replaceState({}, "", "/subjects/physiology?tab=materials&topic=t1");
    renderTab();

    expect(screen.getByText("Конспект по эпителию")).toBeInTheDocument();
    expect(screen.queryByText("Схема крови")).toBeNull();
    expect(screen.queryByText("Общая методичка кафедры")).toBeNull();

    // Название темы видно над списком, а не только в карточке.
    expect(screen.getByText(/Фильтр по теме «Эпителиальные ткани»/)).toBeInTheDocument();

    const reset = screen.getByRole("link", { name: "Все материалы" });
    expect(reset).toHaveAttribute("href", "/subjects/physiology?tab=materials");
    // Обратный путь тоже на месте: из отфильтрованного списка — к теме плана.
    expect(screen.getByRole("link", { name: /К теме в плане/ })).toHaveAttribute(
      "href",
      "/subjects/physiology?tab=plan&topic=t1",
    );
  });

  it("фильтр по теме без материалов показывает пустое состояние, а не полный список", () => {
    window.history.replaceState({}, "", "/subjects/physiology?tab=materials&topic=ghost");
    renderTab();

    expect(screen.getByText(/По теме «ghost» материалов пока нет/)).toBeInTheDocument();
    expect(screen.queryByText("Конспект по эпителию")).toBeNull();
    expect(screen.getByRole("link", { name: "Все материалы" })).toBeInTheDocument();
  });

  it("без фильтра список показывает все материалы, включая внеплановые", () => {
    renderTab();

    expect(screen.getByText("Конспект по эпителию")).toBeInTheDocument();
    expect(screen.getByText("Общая методичка кафедры")).toBeInTheDocument();
    expect(screen.getByText("Схема крови")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Все материалы" })).toBeNull();
  });
});

describe("читалка материала: строка темы плана", () => {
  it("показывает «Тема плана: …» со ссылкой на план", () => {
    render(<MaterialReader page={readerPage({ ...MATERIALS[0], title: "Конспект по эпителию" })} />);

    expect(screen.getByRole("link", { name: "Тема плана: Эпителиальные ткани" })).toHaveAttribute(
      "href",
      "/subjects/subj-1?tab=plan&topic=t1",
    );
  });

  it("у материала вне плана строки темы нет и ничего не падает", () => {
    render(<MaterialReader page={readerPage({ ...MATERIALS[1] })} />);

    expect(screen.getByRole("heading", { name: "Общая методичка кафедры" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Тема плана/ })).toBeNull();
  });
});
