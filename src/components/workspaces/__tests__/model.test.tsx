import { describe, expect, it } from "vitest";

import {
  buildItemPayload,
  buildWorkspacePayload,
  itemHeadline,
  itemTypeLabel,
  kindLabel,
  validateItemDraft,
  validateWorkspaceDraft,
  TITLE_MAX,
  TEXT_MAX,
  HTTP_URL_RE,
} from "../model";

describe("validateWorkspaceDraft: поля формы создания", () => {
  it("пустое название отклоняется", () => {
    expect(validateWorkspaceDraft({ kind: "personal", title: "   ", subjectId: "", groupId: "" })).toBe("Введите название пространства");
  });

  it("название длиннее 120 символов отклоняется", () => {
    const title = "а".repeat(TITLE_MAX + 1);
    expect(validateWorkspaceDraft({ kind: "personal", title, subjectId: "", groupId: "" })).toContain(`не длиннее ${TITLE_MAX}`);
  });

  it("personal проходит без привязок", () => {
    expect(validateWorkspaceDraft({ kind: "personal", title: "Открытый конспект", subjectId: "", groupId: "" })).toBeNull();
  });

  it("subject требует предмет", () => {
    expect(validateWorkspaceDraft({ kind: "subject", title: "Налоги", subjectId: "", groupId: "" })).toContain("выберите предмет");
    expect(validateWorkspaceDraft({ kind: "subject", title: "Налоги", subjectId: "s-1", groupId: "" })).toBeNull();
  });

  it("group требует группу", () => {
    expect(validateWorkspaceDraft({ kind: "group", title: "Остаться", subjectId: "", groupId: "" })).toContain("выберите группу");
    expect(validateWorkspaceDraft({ kind: "group", title: "Остаться", subjectId: "", groupId: "g-1" })).toBeNull();
  });
});

describe("buildWorkspacePayload: тело POST /workspaces", () => {
  it("personal не несёт привязок", () => {
    expect(buildWorkspacePayload({ kind: "personal", title: " Личное ", subjectId: "", groupId: "" })).toEqual({
      kind: "personal",
      title: "Личное",
      subject_id: null,
      group_id: null,
    });
  });

  it("subject несёт subject_id, group — group_id", () => {
    expect(buildWorkspacePayload({ kind: "subject", title: "Тема", subjectId: "s-1", groupId: "" })).toEqual({
      kind: "subject",
      title: "Тема",
      subject_id: "s-1",
      group_id: null,
    });
    expect(buildWorkspacePayload({ kind: "group", title: "Тема", subjectId: "", groupId: "g-1" })).toEqual({
      kind: "group",
      title: "Тема",
      subject_id: null,
      group_id: "g-1",
    });
  });
});

describe("validateItemDraft / buildItemPayload: элементы", () => {
  it("ссылка: пустой адрес отклоняется", () => {
    expect(validateItemDraft({ itemType: "link", itemId: "", text: "  " })).toBe("Введите ссылку http(s)://…");
  });

  it("ссылка: допустим http(s) без пробелов", () => {
    expect(validateItemDraft({ itemType: "link", itemId: "", text: "https://example.com/a b" })).toContain("пробелов");
    expect(validateItemDraft({ itemType: "link", itemId: "", text: "https://example.com/a" })).toBeNull();
  });

  it("ссылка длиннее лимита отклоняется", () => {
    const long = `https://example.com/${"x".repeat(TEXT_MAX)}`;
    expect(validateItemDraft({ itemType: "link", itemId: "", text: long })).toContain(`не длиннее ${TEXT_MAX}`);
  });

  it("не-ссылка: нужен item_id", () => {
    expect(validateItemDraft({ itemType: "note", itemId: "  ", text: "" })).toContain("item_id");
    expect(validateItemDraft({ itemType: "note", itemId: "note-1", text: "" })).toBeNull();
  });

  it("не-ссылка: подпись длиннее лимита отклоняется", () => {
    const text = "я".repeat(TEXT_MAX + 1);
    expect(validateItemDraft({ itemType: "file", itemId: "f-1", text })).toContain(`не длиннее ${TEXT_MAX}`);
  });

  it("buildItemPayload: ссылка не тянет item_id", () => {
    expect(buildItemPayload({ itemType: "link", itemId: "", text: "https://example.com" })).toEqual({
      item_type: "link",
      text: "https://example.com",
    });
  });

  it("buildItemPayload: объект несёт item_id и необязательную подпись", () => {
    expect(buildItemPayload({ itemType: "note", itemId: "n-1", text: "  тест  " })).toEqual({
      item_type: "note",
      item_id: "n-1",
      text: "тест",
    });
    expect(buildItemPayload({ itemType: "lecture", itemId: "lec-1", text: " " })).toEqual({
      item_type: "lecture",
      item_id: "lec-1",
    });
  });
});

describe("подписи и URL", () => {
  it("kindLabel / itemTypeLabel", () => {
    expect(kindLabel("personal")).toBe("Личное");
    expect(kindLabel("unknown")).toBe("unknown");
    expect(itemTypeLabel("link")).toBe("Ссылка (URL)");
    expect(itemTypeLabel("question")).toBe("Вопрос");
  });

  it("itemHeadline: ссылка — URL, объект — id", () => {
    expect(itemHeadline({ item_type: "link", item_id: null, text: "https://example.com" })).toBe("https://example.com");
    expect(itemHeadline({ item_type: "link", item_id: null, text: null })).toBe("Ссылка без адреса");
    expect(itemHeadline({ item_type: "note", item_id: "note-1", text: null })).toBe("note-1");
    expect(itemHeadline({ item_type: "note", item_id: null, text: null })).toBe("Объект без идентификатора");
  });

  it("HTTP_URL_RE не принимает ftp и без протокола", () => {
    expect(HTTP_URL_RE.test("ftp://example.com")).toBe(false);
    expect(HTTP_URL_RE.test("example.com")).toBe(false);
  });
});
