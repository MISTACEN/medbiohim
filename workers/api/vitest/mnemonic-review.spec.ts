import { describe, expect, it } from "vitest";
import {
  MNEMONIC_REVIEWER_ROLES,
  canPublishMnemonic,
  mnemonicStatusLabel,
  nextMnemonicStatus,
} from "../src/lib/mnemonic-review";

/** У-788: ИИ-мнемоника становится контентом только после проверки преподавателем. */
describe("canPublishMnemonic", () => {
  it("публикация возможна только для approved с проверяющим teacher/admin", () => {
    expect(canPublishMnemonic({ status: "approved", reviewedBy: "t1", role: "teacher" })).toBe(true);
    expect(canPublishMnemonic({ status: "approved", reviewedBy: "a1", role: "admin" })).toBe(true);
  });

  it("не-approved статусы не публикуются ни при какой роли", () => {
    for (const status of ["draft", "pending", "rejected", "", null, undefined]) {
      expect(canPublishMnemonic({ status: status as string, reviewedBy: "t1", role: "teacher" })).toBe(false);
    }
  });

  it("approved без проверяющего или с ролью student/moderator не публикуется", () => {
    expect(canPublishMnemonic({ status: "approved", reviewedBy: "", role: "teacher" })).toBe(false);
    expect(canPublishMnemonic({ status: "approved", reviewedBy: null, role: "teacher" })).toBe(false);
    expect(canPublishMnemonic({ status: "approved", reviewedBy: "s1", role: "student" })).toBe(false);
    expect(canPublishMnemonic({ status: "approved", reviewedBy: "m1", role: "moderator" })).toBe(false);
    expect(canPublishMnemonic({ status: "approved", reviewedBy: "x1", role: "" })).toBe(false);
  });

  it("роль регистронезависима и пробелы по краям не мешают", () => {
    expect(canPublishMnemonic({ status: "approved", reviewedBy: " t1 ", role: " Teacher " })).toBe(true);
  });

  it("набор ролей проверяющего совпадает с серверной моделью (teacher/admin)", () => {
    expect([...MNEMONIC_REVIEWER_ROLES].sort()).toEqual(["admin", "teacher"]);
  });
});

describe("nextMnemonicStatus", () => {
  it("жизненный цикл: draft → pending → approved", () => {
    expect(nextMnemonicStatus("draft", "submit")).toBe("pending");
    expect(nextMnemonicStatus("pending", "approve")).toBe("approved");
  });

  it("отклонённая возвращается в draft через revise", () => {
    expect(nextMnemonicStatus("pending", "reject")).toBe("rejected");
    expect(nextMnemonicStatus("rejected", "revise")).toBe("draft");
  });

  it("повторная отправка отклонённой снова попадает в очередь", () => {
    expect(nextMnemonicStatus(nextMnemonicStatus("rejected", "revise"), "submit")).toBe("pending");
  });

  it("недопустимые переходы бросают ошибку (публикация мимо проверки невозможна)", () => {
    expect(() => nextMnemonicStatus("draft", "approve")).toThrow();
    expect(() => nextMnemonicStatus("pending", "submit")).toThrow();
    expect(() => nextMnemonicStatus("approved", "reject")).toThrow();
    expect(() => nextMnemonicStatus("approved", "revise")).toThrow();
    expect(() => nextMnemonicStatus("rejected", "approve")).toThrow();
    expect(() => nextMnemonicStatus("unknown", "submit")).toThrow();
  });
});

describe("mnemonicStatusLabel", () => {
  it("даёт русские подписи для всех статусов очереди", () => {
    expect(mnemonicStatusLabel("draft")).toBe("Черновик");
    expect(mnemonicStatusLabel("pending")).toBe("На проверке");
    expect(mnemonicStatusLabel("approved")).toBe("Одобрено");
    expect(mnemonicStatusLabel("rejected")).toBe("Отклонено");
  });

  it("незнакомый статус не кидает исключение", () => {
    expect(mnemonicStatusLabel("??")).toBe("Неизвестный статус");
    expect(mnemonicStatusLabel("")).toBe("Неизвестный статус");
  });
});
