import { describe, expect, it } from "vitest";
import {
  COLLOQUIUM_MANUALS,
  PHYSIOLOGY_LECTURE_TITLES,
  lectureHref,
  lectureLinks,
  lectureTitle,
  manualForSection,
  parseSourceRef,
  questionLinks,
  shortLectureTitle,
} from "@/lib/colloquium-links";
import { getColloquiums } from "@/components/physiology/colloquium/registry";

describe("связь вопросов с методичкой и лекциями", () => {
  it("у каждого раздела коллоквиума есть методичка, а у каждого вопроса — лекции из каталога", () => {
    const sections = getColloquiums("physiology");
    expect(sections.map((section) => section.id).sort()).toEqual(
      ["cns", "dyhanie", "krov", "pishchevarenie", "sensornye", "serdce", "vozbudimye"].sort(),
    );
    for (const section of sections) {
      const manual = manualForSection(section.id);
      expect(manual, "методичка раздела " + section.id).not.toBeNull();
      expect(manual?.href.startsWith("/library/physiology/")).toBe(true);
      for (const question of section.questions) {
        expect(question.lectures.length, section.id + " №" + question.id + " без лекций").toBeGreaterThan(0);
        for (const id of question.lectures) {
          expect(PHYSIOLOGY_LECTURE_TITLES[id], "лекция " + id + " вне каталога").toBeTruthy();
        }
        expect(parseSourceRef(question.source)?.file.endsWith(".md"), section.id + " №" + question.id).toBe(true);
      }
      for (const task of section.tasks) {
        expect(task.lectures.length, section.id + " задача №" + task.id + " без лекций").toBeGreaterThan(0);
        for (const id of task.lectures) {
          expect(PHYSIOLOGY_LECTURE_TITLES[id], "лекция " + id + " вне каталога").toBeTruthy();
        }
      }
    }
  });

  it("неизвестный раздел не получает чужую методичку", () => {
    expect(manualForSection("unknown")).toBeNull();
    expect(manualForSection("")).toBeNull();
    expect(manualForSection(null)).toBeNull();
    expect(manualForSection("SERDCE")?.href).toBe(COLLOQUIUM_MANUALS.serdce.href);
  });

  it("источник «файл · раздел» разбирается по первому разделителю", () => {
    const ref = parseSourceRef("cns-2026-11-28.md · Занятие 1 · Контрольный вопрос 7");
    expect(ref).toEqual({
      file: "cns-2026-11-28.md",
      section: "Занятие 1 · Контрольный вопрос 7",
      label: "cns-2026-11-28.md · Занятие 1 · Контрольный вопрос 7",
    });
    expect(parseSourceRef("")).toBeNull();
    expect(parseSourceRef(null)).toBeNull();
  });

  it("ссылки на лекции: без дублей, с каталогом названий и запасной подписью", () => {
    const links = lectureLinks(["lec-physio-cardio-01", "lec-physio-cardio-01", "lec-unknown-99"]);
    expect(links).toHaveLength(2);
    expect(links[0]).toMatchObject({
      id: "lec-physio-cardio-01",
      href: "/lectures/lec-physio-cardio-01",
    });
    expect(links[0].title).toContain("автоматии сердца");
    expect(links[1]).toEqual({
      id: "lec-unknown-99",
      title: "Лекция lec-unknown-99",
      href: "/lectures/lec-unknown-99",
    });
    expect(lectureTitle("")).toBe("");
    expect(lectureHref("a b/c")).toBe("/lectures/a%20b%2Fc");
  });

  it("длинное название лекции режется по границе слова", () => {
    const long = "Физиология клетки. Биоэлектрические явления в живых тканях. Механизмы формирования потенциала покоя и потенциала действия";
    const short = shortLectureTitle(long, 40);
    expect(short.length).toBeLessThanOrEqual(40);
    expect(short.endsWith("…")).toBe(true);
    expect(shortLectureTitle("Коротко", 40)).toBe("Коротко");
  });

  it("questionLinks собирает методичку, источник и лекции вместе", () => {
    const links = questionLinks(
      {
        source: "serdce-sosudistaya-2026-11-28.md · Коллоквиум по разделу, вопрос 1",
        lectures: ["lec-physio-cardio-01"],
      },
      "serdce",
    );
    expect(links.manual?.title).toBe("Физиология системы кровообращения");
    expect(links.source?.section).toBe("Коллоквиум по разделу, вопрос 1");
    expect(links.lectures[0].href).toBe("/lectures/lec-physio-cardio-01");
    expect(questionLinks(null).lectures).toEqual([]);
    expect(questionLinks(null).source).toBeNull();
  });
});
