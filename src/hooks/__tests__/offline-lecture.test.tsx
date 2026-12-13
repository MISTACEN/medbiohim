import { beforeEach, describe, expect, it } from "vitest";
import { cachedLectureIds, readLecture, saveLecture, savedAtLabel } from "@/lib/offline-lecture";

const lecture = (title: string) => ({ id: title, title, body_markdown: `# ${title}` });

describe("кэш лекции на устройстве", () => {
  beforeEach(() => window.localStorage.clear());

  it("сохраняет и отдаёт текст", () => {
    saveLecture("lec-1", lecture("Первая"));
    const cached = readLecture("lec-1");
    expect(cached?.lecture).toMatchObject({ title: "Первая" });
    expect(typeof cached?.savedAt).toBe("number");
  });

  it("не отдаёт то, чего не кэшировали", () => {
    expect(readLecture("нет-такой")).toBeNull();
  });

  it("держит только пять последних лекций", () => {
    for (let i = 1; i <= 7; i += 1) saveLecture(`lec-${i}`, lecture(`Лекция ${i}`));
    const ids = cachedLectureIds();
    expect(ids).toHaveLength(5);
    expect(ids).not.toContain("lec-1");
    expect(ids).toContain("lec-7");
  });

  it("слишком большой текст не кладём — иначе квота кончится на одной лекции", () => {
    saveLecture("big", { id: "big", body_markdown: "я".repeat(410_000) });
    expect(readLecture("big")).toBeNull();
  });

  it("подпись даты читается человеком", () => {
    const label = savedAtLabel(new Date("2026-12-13T09:40:00").getTime());
    expect(label).toMatch(/13/);
    expect(label).toMatch(/:/);
  });

  it("битые данные в localStorage не ломают страницу", () => {
    window.localStorage.setItem("mbh:lecture-cache", "{это не json");
    expect(readLecture("lec-1")).toBeNull();
    saveLecture("lec-1", lecture("Первая"));
    expect(readLecture("lec-1")?.lecture).toMatchObject({ title: "Первая" });
  });
});
