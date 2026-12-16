import { describe, expect, it } from "vitest";
import {
  ATTACHMENT_LESSON_MAX, ATTACHMENT_TOPIC_MAX, attachmentKey, attachmentMatches,
  emptyAttachment, groupByAttachment, normalizeAttachment, normalizeAttachmentSlug,
  normalizeAttachmentText,
} from "../libraryAttachments";

/** стр. 92 — привязка файлов к предметам, темам и занятиям: нормализация и группировка. */

describe("normalizeAttachmentText", () => {
  it("схлопывает пробелы и обрезает до лимита", () => {
    expect(normalizeAttachmentText("  Кровь   и   сосуды  ", 200)).toBe("Кровь и сосуды");
    expect(normalizeAttachmentText("ж".repeat(300), ATTACHMENT_TOPIC_MAX)).toHaveLength(ATTACHMENT_TOPIC_MAX);
  });

  it("пустое и мусорное — null", () => {
    expect(normalizeAttachmentText("", 10)).toBeNull();
    expect(normalizeAttachmentText("   ", 10)).toBeNull();
    expect(normalizeAttachmentText(null, 10)).toBeNull();
  });
});

describe("normalizeAttachmentSlug", () => {
  it("нижний регистр, латиница, дефисы", () => {
    expect(normalizeAttachmentSlug("Physiology")).toBe("physiology");
    expect(normalizeAttachmentSlug("  Organic Chemistry  ")).toBe("organic-chemistry");
    expect(normalizeAttachmentSlug("химия")).toBeNull();
    expect(normalizeAttachmentSlug("")).toBeNull();
  });

  it("сжимает повторные дефисы и обрезает крайние", () => {
    expect(normalizeAttachmentSlug("--a--b--")).toBe("a-b");
  });
});

describe("normalizeAttachment", () => {
  it("полная привязка сохраняется", () => {
    const normalized = normalizeAttachment({
      subject: "физиология",
      subjectSlug: "Physiology",
      topic: "  кровь   и  сосуды ",
      lesson: "неделя 8–9 · сердце",
    });
    expect(normalized).toEqual({
      subject: "физиология",
      subjectSlug: "physiology",
      topic: "Кровь и сосуды",
      lesson: "Неделя 8–9 · сердце",
    });
  });

  it("неполная пара предмет+slug: имя отбрасывается, slug остаётся ключом", () => {
    expect(normalizeAttachment({ subject: "Физиология", subjectSlug: null }).subject).toBeNull();
    expect(normalizeAttachment({ subject: null, subjectSlug: "physiology" }).subjectSlug).toBe("physiology");
    // Только имя без slug — имя не хранится, привязки предмета нет.
    const nameOnly = normalizeAttachment({ subject: "Физиология" });
    expect(nameOnly.subject).toBeNull();
    expect(nameOnly.subjectSlug).toBeNull();
  });

  it("тема и занятие живут без предмета", () => {
    const normalized = normalizeAttachment({ topic: "митоз", lesson: "повторение" });
    expect(normalized.topic).toBe("Митоз");
    expect(normalized.lesson).toBe("Повторение");
    expect(normalized.subject).toBeNull();
  });

  it("пустые строки → null, мусор не ломает", () => {
    expect(normalizeAttachment(null)).toEqual(emptyAttachment());
    expect(normalizeAttachment({ topic: "   ", lesson: "" })).toEqual(emptyAttachment());
    expect(normalizeAttachment({ subject: "  ", subjectSlug: "  " })).toEqual(emptyAttachment());
  });

  it("первая буква темы становится заглавной", () => {
    expect(normalizeAttachment({ topic: "кровообращение" }).topic).toBe("Кровообращение");
    expect(normalizeAttachment({ lesson: "Неделя 1" }).lesson).toBe("Неделя 1");
  });
});

describe("attachmentKey", () => {
  it("варианты записи дают один и тот же ключ", () => {
    expect(attachmentKey({ subject: "Физиология", subjectSlug: "Physiology", topic: "кровь" })).toBe(
      attachmentKey({ subject: "физиология", subjectSlug: "physiology", topic: "Кровь" }),
    );
  });

  it("пустая привязка — пустой ключ", () => {
    expect(attachmentKey({})).toBe("");
    expect(attachmentKey(null)).toBe("");
    expect(attachmentKey({ topic: "Митоз" })).toBe("митоз");
    expect(attachmentKey({ subjectSlug: "physiology", lesson: "Неделя 1" })).toBe("physiology//неделя 1");
    // Слеш в теме не ломает структуру ключа.
    expect(attachmentKey({ topic: "а/б" })).toBe("а∕б");
  });

  it("ключ не зависит от регистра темы и занятия", () => {
    expect(attachmentKey({ topic: "Митоз" })).toBe(attachmentKey({ topic: "митоз" }));
    expect(attachmentKey({ lesson: "Неделя 1" })).toBe(attachmentKey({ lesson: "неделя 1" }));
  });
});

describe("attachmentMatches", () => {
  const attachment = normalizeAttachment({
    subject: "Физиология", subjectSlug: "physiology", topic: "Кровообращение", lesson: "Неделя 8–9 · Сердце",
  });

  it("пустой фильтр не сужает", () => {
    expect(attachmentMatches(attachment, {})).toBe(true);
    expect(attachmentMatches(attachment, null)).toBe(true);
    expect(attachmentMatches(null, {})).toBe(true);
  });

  it("фильтры по slug, теме и занятию", () => {
    expect(attachmentMatches(attachment, { subjectSlug: "physiology" })).toBe(true);
    expect(attachmentMatches(attachment, { subjectSlug: "histology" })).toBe(false);
    expect(attachmentMatches(attachment, { topic: "крово" })).toBe(true);
    expect(attachmentMatches(attachment, { topic: "дыхание" })).toBe(false);
    expect(attachmentMatches(attachment, { lesson: "сердце" })).toBe(true);
  });

  it("файл без привязки не проходит непустой фильтр", () => {
    expect(attachmentMatches(null, { subjectSlug: "physiology" })).toBe(false);
    expect(attachmentMatches({ topic: "Митоз" }, { subjectSlug: "physiology" })).toBe(false);
  });
});

describe("groupByAttachment", () => {
  it("группирует предмет → темы → занятия и сортирует по-русски", () => {
    const groups = groupByAttachment([
      { title: "1", attachment: { subject: "Физиология", subjectSlug: "physiology", topic: "Дыхание" } },
      { title: "2", attachment: { subject: "Физиология", subjectSlug: "physiology", topic: "Кровь", lesson: "Неделя 8" } },
      { title: "3", attachment: { subject: "физиология", subjectSlug: "physiology", topic: "Кровь", lesson: "Неделя 9" } },
      { title: "4", attachment: { subject: "Гистология", subjectSlug: "histology" } },
      { title: "5", attachment: null },
    ]);
    expect(groups.map((g) => g.subject)).toEqual(["Без предмета", "Гистология", "Физиология"]);
    const physiology = groups.find((g) => g.subjectSlug === "physiology")!;
    expect(physiology.topics.map((t) => t.topic)).toEqual(["Дыхание", "Кровь"]);
    const blood = physiology.topics.find((t) => t.topic === "Кровь")!;
    // «Кровь» из двух вариантов записи собрана в одну тему.
    expect(blood.lessons).toEqual(["Неделя 8", "Неделя 9"]);
    expect(physiology.count).toBe(2);
  });

  it("гистология без темы не создаёт пустую тему", () => {
    const [group] = groupByAttachment([{ attachment: { subject: "Гистология", subjectSlug: "histology" } }]);
    expect(group.topics).toEqual([]);
    expect(group.count).toBe(0);
  });

  it("тема без предмета попадает в «Без предмета»", () => {
    const [group] = groupByAttachment([{ attachment: { topic: "Митоз" } }]);
    expect(group.subject).toBe("Без предмета");
    expect(group.topics[0].topic).toBe("Митоз");
  });
});
