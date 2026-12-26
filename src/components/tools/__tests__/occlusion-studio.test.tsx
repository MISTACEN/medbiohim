import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OcclusionStudio } from "../OcclusionStudio";

/**
 * Студия «Схемы и маски» (У-805): демо-схема, маски, режим самопроверки и
 * добавление/удаление масок кликом. Картинка не уходит на сервер — тест
 * работает без сети и без FileReader для загрузки (только валидация типа).
 */

function rectOf(width: number, height: number): DOMRect {
  return {
    left: 0,
    top: 0,
    width,
    height,
    right: width,
    bottom: height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect;
}

describe("OcclusionStudio", () => {
  it("демо-схема открывается в режиме самопроверки: 4 маски, подписи скрыты", () => {
    render(<OcclusionStudio />);
    expect(screen.getByTestId("occlusion-studio")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("occlusion-demo"));

    expect(screen.getByTestId("occlusion-editor")).toBeInTheDocument();
    expect(screen.getAllByTestId("occlusion-mask")).toHaveLength(4);
    expect(screen.queryByText("Рецептор")).not.toBeInTheDocument();
    expect(screen.getByText(/Масок: 4/)).toBeInTheDocument();
  });

  it("кнопка «Показать / Скрыть» открывает подписи и снова закрывает", () => {
    render(<OcclusionStudio />);
    fireEvent.click(screen.getByTestId("occlusion-demo"));

    fireEvent.click(screen.getByTestId("occlusion-toggle"));
    expect(screen.queryAllByTestId("occlusion-mask")).toHaveLength(0);
    expect(screen.getByText("Рецептор")).toBeInTheDocument();
    expect(screen.getByText("Эффектор")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("occlusion-toggle"));
    expect(screen.getAllByTestId("occlusion-mask")).toHaveLength(4);
  });

  it("в редакторе клик по схеме добавляет маску, крестик и «Удалить все маски» убирают", () => {
    render(<OcclusionStudio />);
    fireEvent.click(screen.getByTestId("occlusion-demo"));
    fireEvent.click(screen.getByRole("button", { name: "Редактор масок" }));

    expect(screen.getByAltText("Редактируемая схема")).toBeInTheDocument();
    const addLayer = screen.getByRole("button", { name: "Добавить маску на схему" });
    addLayer.getBoundingClientRect = () => rectOf(800, 480);

    expect(screen.getAllByRole("button", { name: /Удалить маску/ })).toHaveLength(4);
    fireEvent.click(addLayer, { detail: 1, clientX: 400, clientY: 240 });
    expect(screen.getAllByRole("button", { name: /Удалить маску/ })).toHaveLength(5);
    expect(screen.getByText(/Масок: 5/)).toBeInTheDocument();

    const maskButtons = screen.getAllByRole("button", { name: /Удалить маску/ });
    fireEvent.click(maskButtons[maskButtons.length - 1]);
    expect(screen.getAllByRole("button", { name: /Удалить маску/ })).toHaveLength(4);

    // С клавиатуры (detail=0) маска встаёт в центр схемы — без координат мыши.
    fireEvent.click(addLayer);
    expect(screen.getAllByRole("button", { name: /Удалить маску/ })).toHaveLength(5);

    fireEvent.click(screen.getByRole("button", { name: /Удалить все маски/ }));
    expect(screen.queryAllByRole("button", { name: /Удалить маску/ })).toHaveLength(0);
    expect(screen.getByText(/Масок: 0/)).toBeInTheDocument();
  });

  it("не-картинка отклоняется с понятной ошибкой", () => {
    render(<OcclusionStudio />);
    const input = screen.getByLabelText("Выбрать схему");
    const file = new File(["просто текст"], "notes.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(screen.getByRole("alert")).toHaveTextContent(/Нужен файл изображения/);
  });
});
