import { describe, expect, it } from "vitest";

/**
 * Паспорт агента: роль, данные, действия, пределы (Том IV).
 *
 * Паспорт — договор, поэтому проверка строгая: неизвестная роль или действие —
 * ошибка, а не тихое отбрасывание (иначе в базе окажется «какие-то действия»).
 */
import {
  AGENT_ACTION_SCOPES,
  AGENT_DATA_SCOPES,
  AGENT_ROLES,
  DEFAULT_AGENT_LIMITS,
  validatePassport,
} from "../src/lib/agent-passport";

const base = {
  name: "Проверяющий",
  purpose: "Разбирает мои развёрнутые ответы и ссылается на эталон",
  role: "verifier",
  allowed_data: ["own_answers"],
  allowed_actions: ["check", "explain"],
};

describe("паспорт агента: проверка", () => {
  it("корректный паспорт проходит и нормализуется", () => {
    const result = validatePassport({ ...base, name: "  Проверяющий  ", allowed_data: ["own_answers", "own_answers"] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.name).toBe("Проверяющий");
    expect(result.value.allowed_data).toEqual(["own_answers"]);
    expect(result.value.limits).toEqual(DEFAULT_AGENT_LIMITS);
  });

  it("неизвестная роль — ошибка со списком допустимых", () => {
    const result = validatePassport({ ...base, role: "маг" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join(" ")).toContain("роль");
  });

  it("роль по умолчанию — наставник", () => {
    const result = validatePassport({ ...base, role: undefined });
    expect(result.ok && result.value.role).toBe("mentor");
  });

  it("неизвестное действие не проходит молча", () => {
    const result = validatePassport({ ...base, allowed_actions: ["check", "лечить"] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join(" ")).toContain("лечить");
  });

  it("неизвестные данные тоже ошибка", () => {
    const result = validatePassport({ ...base, allowed_data: ["чужие_ответы"] });
    expect(result.ok).toBe(false);
  });

  it("короткое имя и назначение не проходят", () => {
    expect(validatePassport({ ...base, name: "аб" }).ok).toBe(false);
    expect(validatePassport({ ...base, purpose: "мало" }).ok).toBe(false);
  });

  it("пределы зажимаются в границы, а не отбрасываются", () => {
    const result = validatePassport({ ...base, limits: { requests_per_day: 5000, questions_per_run: 0 } });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.limits).toEqual({ requests_per_day: 1000, questions_per_run: 1 });
  });

  it("пределы по умолчанию, если не переданы", () => {
    const result = validatePassport(base);
    expect(result.ok && result.value.limits).toEqual(DEFAULT_AGENT_LIMITS);
  });

  it("модель: пустая — null, длинная — ошибка", () => {
    const empty = validatePassport({ ...base, model: "   " });
    expect(empty.ok && empty.value.model).toBeNull();
    expect(validatePassport({ ...base, model: "м".repeat(81) }).ok).toBe(false);
  });

  it("словари ролей и действий непустые и совпадают по ключам с планом", () => {
    expect(Object.keys(AGENT_ROLES)).toEqual(["mentor", "methodist", "importer", "verifier"]);
    expect(Object.keys(AGENT_ACTION_SCOPES)).toContain("check");
    expect(Object.keys(AGENT_DATA_SCOPES)).toContain("own_answers");
  });
});
