import { describe, expect, it } from "vitest";
import {
  PDFMENTOR_BASE,
  buildPdfMentorUrl,
  describePdfMentorContext,
  parsePdfMentorContext,
} from "@/lib/pdfmentor";

describe("pdfmentor handoff (У-807)", () => {
  it("собирает URL с контекстом в стабильном порядке параметров", () => {
    const url = buildPdfMentorUrl("https://pdfmentor.example.ru/", {
      fromUrl: "/subjects/physiology/lesson/3",
      fragment: "fig-2",
      page: 12,
      document: "lec-42",
      topic: "Нервная ткань",
      subject: "physiology",
    });

    expect(url).toBe(
      "https://pdfmentor.example.ru?subject=physiology&topic=%D0%9D%D0%B5%D1%80%D0%B2%D0%BD%D0%B0%D1%8F+%D1%82%D0%BA%D0%B0%D0%BD%D1%8C&document=lec-42&page=12&fragment=fig-2&from=%2Fsubjects%2Fphysiology%2Flesson%2F3",
    );
  });

  it("кириллица кодируется и читается обратно без потерь", () => {
    const context = {
      subject: "Гистология",
      topic: "Эпителиальная ткань — общий обзор",
      fragment: "§ 2.1",
    };
    const url = buildPdfMentorUrl("https://pdfmentor.example.ru", context);

    expect(url).toContain("%D0%93%D0%B8%D1%81%D1%82%D0%BE%D0%BB%D0%BE%D0%B3%D0%B8%D1%8F");
    expect(url).not.toContain("Гистология");
    expect(parsePdfMentorContext(new URL(url).search)).toEqual({
      subject: "Гистология",
      topic: "Эпителиальная ткань — общий обзор",
      fragment: "§ 2.1",
    });
  });

  it("пустые и пробельные поля не попадают в URL", () => {
    const url = buildPdfMentorUrl("https://pdfmentor.example.ru", {
      subject: "  ",
      topic: "Миология",
      document: "",
      page: null,
      fragment: undefined,
      fromUrl: "   ",
    });

    expect(url).toBe(
      "https://pdfmentor.example.ru?topic=%D0%9C%D0%B8%D0%BE%D0%BB%D0%BE%D0%B3%D0%B8%D1%8F",
    );
  });

  it("без полей возвращает базовый адрес без вопросительного знака", () => {
    expect(buildPdfMentorUrl("https://pdfmentor.example.ru/", {})).toBe(
      "https://pdfmentor.example.ru",
    );
    expect(buildPdfMentorUrl("https://pdfmentor.example.ru", { topic: "  " })).toBe(
      "https://pdfmentor.example.ru",
    );
  });

  it("parse понимает строку с ? и полный URL, игнорирует чужие параметры", () => {
    expect(parsePdfMentorContext("?subject=physiology&page=7&unknown=1")).toEqual({
      subject: "physiology",
      page: "7",
    });
    expect(
      parsePdfMentorContext("https://pdfmentor.example.ru?topic=%D0%A5%D0%B8%D0%BC%D0%B8%D1%8F&from=%2Ftests%2Fpreparation%2F1"),
    ).toEqual({ topic: "Химия", fromUrl: "/tests/preparation/1" });
    expect(parsePdfMentorContext("")).toEqual({});
  });

  it("PDFMENTOR_BASE — непустой адрес без завершающего слэша", () => {
    expect(PDFMENTOR_BASE).toMatch(/^https?:\/\//);
    expect(PDFMENTOR_BASE.endsWith("/")).toBe(false);
    expect(buildPdfMentorUrl(PDFMENTOR_BASE, { topic: "Тема" })).toBe(
      `${PDFMENTOR_BASE}?topic=%D0%A2%D0%B5%D0%BC%D0%B0`,
    );
  });

  it("describePdfMentorContext перечисляет переданные поля", () => {
    expect(
      describePdfMentorContext({
        subject: "physiology",
        topic: "Кровь",
        document: "lec-1",
        page: 4,
      }),
    ).toBe("предмет: physiology · тема: Кровь · документ: lec-1 · стр. 4");
    expect(describePdfMentorContext({})).toBe("");
  });
});
