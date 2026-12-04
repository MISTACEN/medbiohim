/**
 * B-195/B-167: снимок микропрепарата — содержание карточки, поэтому у миниатюры
 * есть alt с названием, а чип «препарат» объявлен как состояние, а не как
 * безымянная пилюля рядом с кнопками `aria-pressed`.
 */
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  getTrainerImageUrl: vi.fn(),
  retryTrainerImage: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, getTrainerImageUrl: apiMock.getTrainerImageUrl, retryTrainerImage: apiMock.retryTrainerImage };
});

import { AtlasThumb } from "@/components/trainers/HistologyTrainerParts";
import { DiagnosticumToolbar } from "@/components/trainers/DiagnosticumToolbar";

beforeEach(() => {
  apiMock.getTrainerImageUrl.mockReset().mockResolvedValue("https://img.test/prep.jpg");
});

describe("тренажёры: alt миниатюр и чип режима (B-195, B-167)", () => {
  it("миниатюра атласа называет препарат, а не остаётся без alt", async () => {
    render(<AtlasThumb id="feed-1" alt="Спинной мозг — поперечный срез" />);

    const image = await screen.findByAltText("Спинной мозг — поперечный срез");
    expect(image).toHaveAttribute("src", "https://img.test/prep.jpg");
    expect(image.getAttribute("alt")).not.toBe("");
  });

  it("без названия миниатюра всё равно не остаётся с пустым alt", async () => {
    render(<AtlasThumb id="feed-2" />);
    const image = await screen.findByAltText("Микропрепарат");
    expect(image).toBeInTheDocument();
  });

  it("чип «препарат» читается как тип задания, кнопки частей — aria-pressed", async () => {
    render(
      <DiagnosticumToolbar
        overview={null}
        mode="complex"
        showModeChips={false}
        onSelectMode={vi.fn()}
        section=""
        onSectionChange={vi.fn()}
        examLength={10}
        examTime={0}
        onExamLengthChange={vi.fn()}
        onExamTimeChange={vi.fn()}
        busy={false}
        attemptActive={false}
        textMode={false}
        onTextModeChange={vi.fn()}
        parts={["structures"]}
        onTogglePart={vi.fn()}
        onStart={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByLabelText("Тип задания: препарат")).toBeInTheDocument());
    expect(screen.getByRole("note", { name: "Тип задания: препарат" })).toHaveTextContent("препарат");
    expect(screen.getByRole("button", { name: "структуры", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "утверждения", pressed: false })).toBeInTheDocument();
  });
});
