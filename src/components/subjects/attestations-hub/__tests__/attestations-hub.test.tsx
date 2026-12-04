import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  attestationsQuery,
  availableKinds,
  kindCounter,
  kindForTab,
  parseKind,
  pickKind,
  pickSection,
} from "../config";
import { COLLOQUIUM_SUBJECTS, getColloquiums } from "@/components/physiology/colloquium/registry";
import { AttestationsHub } from "../AttestationsHub";

/**
 * Единый раздел «Аттестации»: две оси (kind + раздел), обе в URL, старые
 * вкладки — алиасы, пустые типы работ не показываются как мёртвые плашки.
 *
 * Панели других агентов подменены узкими заглушками того же контракта:
 * проверяем оболочку (навигацию и адрес), а не содержимое панелей.
 */
vi.mock("../panels", async () => {
  const React = await import("react");
  const box = (testId: string, text: string, extra?: Record<string, string>) =>
    React.createElement("div", { "data-testid": testId, ...(extra || {}) }, text);
  return {
    COLLOQUIUM_SECTION_CONTROL: true,
    ColloquiumPanel: (props: { sectionId?: string; subjectSlug: string }) =>
      box("colloquium", props.subjectSlug, { "data-section": props.sectionId || "" }),
    AttestationKindPanel: (props: { type: string }) => box("kind-panel", props.type),
    ExamKindPanel: (props: { mode: string }) => box("exam-panel", props.mode),
  };
});

vi.mock("@/lib/api", () => ({
  listAttestations: vi.fn(async (_slug?: string, type?: string) => ({
    ok: true,
    data: { items: type === "control" ? [{ id: "kr-1" }, { id: "kr-2" }] : [] },
  })),
  listExamQuestions: vi.fn(async () => ({ ok: true, data: { items: [], topics: [], total: 41 } })),
  listTicketBanks: vi.fn(async () => ({
    ok: true,
    data: { items: [{ id: "bank-1", subject_slug: "physiology", count: 10 }] },
  })),
}));

function Harness() {
  const params = new URLSearchParams(window.location.search);
  return (
    <AttestationsHub
      subjectSlug="physiology"
      subjectName="Физиология"
      initialKind={params.get("kind") || ""}
      initialSection={params.get("section") || ""}
    />
  );
}

/** Предмет без коллоквиума в данных: гистология. */
function HistologyHarness() {
  return <AttestationsHub subjectSlug="histology" subjectName="Гистология" />;
}

async function mount() {
  const view = render(<Harness />);
  // Счётчики приходят запросом — дожидаемся их, иначе плашки ещё «без чисел».
  await screen.findByText("7 разделов");
  return view;
}

beforeEach(() => {
  window.history.replaceState({}, "", "/subjects/physiology?tab=attestations");
});

describe("раздел «Аттестации»: ось типов работ", () => {
  it("показывает только непустые типы работ со счётчиками", async () => {
    await mount();
    expect(screen.getByRole("button", { name: /Коллоквиумы/ })).toHaveTextContent("7 разделов");
    expect(screen.getByRole("button", { name: /Контрольные/ })).toHaveTextContent("2 работы");
    expect(screen.getByRole("button", { name: /Экзамен/ })).toHaveTextContent("41 вопрос");
    expect(screen.getByRole("button", { name: /Билеты/ })).toHaveTextContent("1 банк");
    // Зачёт не опубликован — мёртвой плашки нет.
    expect(screen.queryByRole("button", { name: /Зачёт/ })).toBeNull();
  });

  it("тип работы пишется в URL и не сбрасывает раздел", async () => {
    window.history.replaceState({}, "", "/subjects/physiology?tab=attestations&kind=colloquium&section=cns");
    await mount();
    fireEvent.click(screen.getByRole("button", { name: /Экзамен/ }));
    await waitFor(() => expect(screen.getByTestId("exam-panel")).toHaveTextContent("exam"));
    expect(window.location.search).toContain("kind=exam");
    expect(window.location.search).toContain("section=cns");
  });

  it("недоступный в адресе тип работы заменяется первым доступным", async () => {
    window.history.replaceState({}, "", "/subjects/physiology?tab=attestations&kind=credit&section=krov");
    await mount();
    await waitFor(() => expect(window.location.search).toContain("kind=colloquium"));
    expect(window.location.search).toContain("section=krov");
    expect(screen.getByTestId("colloquium")).toHaveAttribute("data-section", "krov");
    expect(screen.queryByRole("button", { name: /Зачёт/ })).toBeNull();
  });
});

describe("раздел «Аттестации»: ось разделов курса", () => {
  it("раздел пишется в URL и доходит до панели", async () => {
    window.history.replaceState({}, "", "/subjects/physiology?tab=attestations&kind=colloquium");
    await mount();
    expect(screen.getByTestId("colloquium")).toHaveAttribute("data-section", "vozbudimye");

    const axis = screen.getByRole("group", { name: "Раздел курса" });
    fireEvent.click(within(axis).getByRole("button", { name: "ЦНС" }));
    await waitFor(() => expect(screen.getByTestId("colloquium")).toHaveAttribute("data-section", "cns"));
    expect(window.location.search).toContain("section=cns");
    expect(window.location.search).toContain("kind=colloquium");
  });

  it("адрес переживает F5: тип работы и раздел восстанавливаются", async () => {
    window.history.replaceState({}, "", "/subjects/physiology?tab=attestations&kind=colloquium");
    const first = await mount();
    const axis = screen.getByRole("group", { name: "Раздел курса" });
    fireEvent.click(within(axis).getByRole("button", { name: "Дыхание и выделение" }));
    await waitFor(() => expect(window.location.search).toContain("section=dyhanie"));

    first.unmount();
    render(<Harness />);
    await screen.findByTestId("colloquium");
    expect(screen.getByTestId("colloquium")).toHaveAttribute("data-section", "dyhanie");
    expect(screen.getByRole("button", { name: /Коллоквиумы/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("легенда «где что» стоит одной строкой", async () => {
    await mount();
    expect(
      screen.getByText("Здесь — коллоквиум, контрольные, зачёт, экзамен и билеты. Тренировочные тесты — в разделе «Тесты»."),
    ).toBeInTheDocument();
  });
});

describe("чистая логика раздела", () => {
  it("алиасы старых вкладок дают нужный тип работы", () => {
    expect(kindForTab("exam")).toBe("exam");
    expect(kindForTab("tickets")).toBe("tickets");
    expect(kindForTab("colloquium")).toBe("colloquium");
    expect(kindForTab("attestations")).toBeNull();
    expect(parseKind("credit")).toBe("credit");
    expect(parseKind("nonsense")).toBeNull();
  });

  it("недоступный kind заменяется первым доступным, раздел — первым существующим", () => {
    expect(pickKind("credit", ["colloquium", "exam"])).toBe("colloquium");
    expect(pickKind("exam", ["colloquium", "exam"])).toBe("exam");
    expect(pickKind("exam", [])).toBeNull();
    expect(pickSection("cns", [{ id: "vozbudimye" }, { id: "cns" }])).toBe("cns");
    expect(pickSection("nope", [{ id: "vozbudimye" }])).toBe("vozbudimye");
    expect(pickSection(null, [])).toBeNull();
  });

  it("счётчики склоняются по-русски и не рисуются для нуля", () => {
    expect(kindCounter("colloquium", 7)).toBe("7 разделов");
    expect(kindCounter("control", 1)).toBe("1 работа");
    expect(kindCounter("credit", 2)).toBe("2 зачёта");
    expect(kindCounter("exam", 41)).toBe("41 вопрос");
    expect(kindCounter("exam", 0)).toBeNull();
    expect(kindCounter("exam", null)).toBeNull();
  });

  it("адрес раздела собирается из двух осей", () => {
    expect(attestationsQuery("exam", "cns")).toBe("tab=attestations&kind=exam&section=cns");
    expect(attestationsQuery("colloquium", null)).toBe("tab=attestations&kind=colloquium");
  });
});


describe("коллоквиум берётся из данных предмета, а не из хардкода", () => {
  it("реестр ключуется слагом: у физиологии разделы, у гистологии и химии — пусто", () => {
    expect(COLLOQUIUM_SUBJECTS).toContain("physiology");
    expect(getColloquiums("physiology").length).toBeGreaterThan(0);
    expect(getColloquiums("histology")).toEqual([]);
    expect(getColloquiums("chemistry")).toEqual([]);
    expect(getColloquiums("unknown-subject")).toEqual([]);
  });

  it("тип «Коллоквиум» показывается только при наличии разделов", () => {
    expect(availableKinds(0, { control: 1 })).not.toContain("colloquium");
    expect(availableKinds(3, { control: 1 })).toContain("colloquium");
  });

  it("у гистологии плашки коллоквиума нет, а рабочие типы остаются", async () => {
    window.history.replaceState({}, "", "/subjects/histology?tab=attestations");
    render(<HistologyHarness />);
    await screen.findByRole("button", { name: /Контрольные/ });
    expect(screen.queryByRole("button", { name: /Коллоквиумы/ })).toBeNull();
    expect(screen.queryByTestId("colloquium")).toBeNull();
  });
});
