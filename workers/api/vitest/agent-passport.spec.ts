import { describe, expect, it } from "vitest";

/**
 * Паспорт агента: роль, данные, действия, пределы (Том IV).
 *
 * Паспорт — договор, поэтому проверка строгая: неизвестная роль или действие —
 * ошибка, а не тихое отбрасывание (иначе в базе окажется «какие-то действия»).
 */
import {
  AGENT_ACTION_SCOPES,
  AGENT_ROLE_PRESETS,
  canEnableRole,
  loadRoleCodes,
  roleDeniedMessage,
  suggestPassport,
  AGENT_DATA_SCOPES,
  AGENT_ROLES,
  DEFAULT_AGENT_LIMITS,
  passportAllowsCheck,
  resolveActionDecision,
  rolePreset,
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
    // Пределы берутся из шаблона роли, а не из общего значения по умолчанию
    expect(result.value.limits).toEqual(rolePreset("verifier")!.limits);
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

  it("пределы по умолчанию берутся из шаблона роли", () => {
    const result = validatePassport(base);
    expect(result.ok && result.value.limits).toEqual(rolePreset("verifier")!.limits);
    expect(DEFAULT_AGENT_LIMITS.requests_per_day).toBeGreaterThan(0);
  });

  it("модель: пустая — null, длинная — ошибка", () => {
    const empty = validatePassport({ ...base, model: "   " });
    expect(empty.ok && empty.value.model).toBeNull();
    expect(validatePassport({ ...base, model: "м".repeat(81) }).ok).toBe(false);
  });

  it("исполнитель: нет паспорта проверяющего — решение no_passport", () => {
    expect(passportAllowsCheck([{ role: "mentor", is_active: true }])).toMatchObject({ allowed: false, reason: "no_passport" });
  });

  it("исполнитель: паспорт без действия check — отказ", () => {
    const decision = passportAllowsCheck([{ role: "verifier", is_active: true, allowed_actions: ["explain"], allowed_data: ["own_answers"] }]);
    expect(decision).toMatchObject({ allowed: false, reason: "denied" });
  });

  it("исполнитель: без доступа к своим ответам — отказ", () => {
    const decision = passportAllowsCheck([{ role: "verifier", is_active: true, allowed_actions: ["check"], allowed_data: ["schedule"] }]);
    expect(decision).toMatchObject({ allowed: false, reason: "no_data" });
  });

  it("исполнитель: всё разрешено — пускает и отдаёт пределы", () => {
    const decision = passportAllowsCheck([
      { id: "p1", role: "verifier", is_active: true, allowed_actions: ["check"], allowed_data: ["own_answers"], limits: { requests_per_day: 5, questions_per_run: 2 } },
    ]);
    expect(decision).toMatchObject({ allowed: true, passportId: "p1" });
    if (decision.allowed) expect(decision.limits.requests_per_day).toBe(5);
  });

  it("исполнитель: дневной предел исчерпан — отказ с числами", () => {
    const decision = passportAllowsCheck(
      [{ id: "p1", role: "verifier", is_active: true, allowed_actions: ["check"], allowed_data: ["own_answers"], limits: { requests_per_day: 3, questions_per_run: 2 } }],
      3,
    );
    expect(decision).toMatchObject({ allowed: false, reason: "limit" });
    if (!decision.allowed) expect(decision.message).toContain("3 из 3");
  });

  it("исполнитель: выключенный паспорт не действует", () => {
    const decision = passportAllowsCheck([
      { role: "verifier", is_active: false, allowed_actions: ["check"], allowed_data: ["own_answers"] },
    ]);
    expect(decision).toMatchObject({ allowed: false, reason: "no_passport" });
  });

  it("шаблон каждой роли проходит собственную проверку паспорта", () => {
    for (const preset of AGENT_ROLE_PRESETS) {
      const check = validatePassport({
        name: preset.label,
        purpose: preset.purpose,
        role: preset.key,
        allowed_data: preset.allowed_data,
        allowed_actions: preset.allowed_actions,
        limits: preset.limits,
      });
      expect(check.ok, `${preset.key}: ${check.ok ? "" : check.errors.join("; ")}`).toBe(true);
    }
  });

  it("в шаблонах четыре роли, без повторов", () => {
    const keys = AGENT_ROLE_PRESETS.map((preset) => preset.key);
    expect(keys.sort()).toEqual(Object.keys(AGENT_ROLES).sort());
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("шаблон проверяющего сразу разрешает проверку ответов", () => {
    const preset = rolePreset("verifier");
    expect(preset).not.toBeNull();
    if (!preset) return;
    const decision = passportAllowsCheck([
      { id: "p1", role: preset.key, is_active: true, allowed_actions: preset.allowed_actions, allowed_data: preset.allowed_data, limits: preset.limits },
    ]);
    expect(decision.allowed).toBe(true);
  });

  it("создание из шаблона: имя и роль достаточно", () => {
    const check = validatePassport({ name: "Проверяющий ответов", role: "verifier" });
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.value.allowed_actions).toEqual(["check", "explain"]);
    expect(check.value.allowed_data).toEqual(["own_answers"]);
    expect(check.value.purpose).toContain("эталон");
    expect(check.value.limits).toEqual({ requests_per_day: 30, questions_per_run: 10 });
  });

  it("явные пустые права шаблон не перебивает", () => {
    const check = validatePassport({ name: "Пустой паспорт", role: "verifier", allowed_data: [], allowed_actions: [] });
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.value.allowed_actions).toEqual([]);
    expect(check.value.allowed_data).toEqual([]);
  });

  it("шаблон по неизвестной роли не выдумывается", () => {
    expect(rolePreset("маг")).toBeNull();
  });

  // Фейк базы: ровно те цепочки, которые использует resolveActionDecision.
  const fakeDb = (passports: any[], runs: number) => {
    const chain = (result: any) => {
      const builder: any = {
        select: () => builder,
        eq: () => builder,
        gte: () => builder,
        then: (resolve: any) => resolve(result),
      };
      return builder;
    };
    return {
      from: (table: string) => chain(
        table === "agent_passports"
          ? { data: passports, error: null }
          : { data: null, count: runs, error: null },
      ),
    };
  };

  it("общий вход считает предел по прогонам за сутки", async () => {
    const methodist = { id: "m1", role: "methodist", is_active: true, allowed_actions: ["explain"], allowed_data: ["own_answers", "schedule"], limits: { requests_per_day: 2, questions_per_run: 5 } };
    const query = { role: "methodist" as const, actions: ["explain"], data: ["own_answers", "schedule"] };
    expect((await resolveActionDecision(fakeDb([methodist], 1), "u1", query)).allowed).toBe(true);
    const exhausted = await resolveActionDecision(fakeDb([methodist], 2), "u1", query);
    expect(exhausted).toMatchObject({ allowed: false, reason: "limit" });
  });

  it("общий вход: нет паспорта — no_passport, без обращения к счётчику", async () => {
    const decision = await resolveActionDecision(fakeDb([], 0), "u1", { role: "methodist", actions: ["explain"], data: ["own_answers"] });
    expect(decision).toMatchObject({ allowed: false, reason: "no_passport" });
  });

  it("общий вход: база недоступна — no_passport, а не падение маршрута", async () => {
    const broken = { from: () => { throw new Error("нет связи"); } };
    const decision = await resolveActionDecision(broken, "u1", { role: "verifier", actions: ["check"], data: ["own_answers"] });
    expect(decision).toMatchObject({ allowed: false, reason: "no_passport" });
  });

  it("права: три роли человек включает себе сам", () => {
    expect(canEnableRole("mentor", ["student"])).toBe(true);
    expect(canEnableRole("methodist", [])).toBe(true);
    expect(canEnableRole("verifier", ["student"])).toBe(true);
  });

  it("права: импортёр — только администратору", () => {
    expect(canEnableRole("importer", ["student"])).toBe(false);
    expect(canEnableRole("importer", [])).toBe(false);
    expect(canEnableRole("importer", ["student", "admin"])).toBe(true);
    expect(canEnableRole("importer", ["ADMIN"])).toBe(true);
  });

  it("права: отказ называет роль по-русски", () => {
    expect(roleDeniedMessage("importer")).toContain("Импортёр");
    expect(roleDeniedMessage("importer")).toContain("администратор");
  });

  it("права: коды ролей читаются из user_roles, сбой чтения — пустой список", async () => {
    const db = { from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: [{ roles: { code: "admin" } }, { roles: [{ code: "student" }] }], error: null }) }) }) }) };
    expect(await loadRoleCodes(db, "u1")).toEqual(["admin", "student"]);
    expect(await loadRoleCodes({ from: () => { throw new Error("нет связи"); } }, "u1")).toEqual([]);
    expect(await loadRoleCodes(null, "u1")).toEqual([]);
  });

  it("подсказка: назначение дописывается слабыми темами, права из шаблона", () => {
    const s = suggestPassport("mentor", [
      { title: "Кровь", wrong: 7, total: 10 },
      { title: "Дыхание", wrong: 1, total: 40 },
      { title: "Почки", wrong: 3, total: 5 },
    ]);
    expect(s).not.toBeNull();
    if (!s) return;
    expect(s.role).toBe("mentor");
    expect(s.purpose).toContain("Кровь (неверно 7 из 10)");
    expect(s.purpose.indexOf("Кровь")).toBeLessThan(s.purpose.indexOf("Дыхание") === -1 ? 1e9 : s.purpose.indexOf("Дыхание"));
    expect(s.allowed_actions).toEqual(rolePreset("mentor")!.allowed_actions);
    expect(s.limits).toEqual(rolePreset("mentor")!.limits);
    expect(s.evidence).toHaveLength(3);
  });

  it("подсказка: без ошибок назначение — как в шаблоне, доказательств нет", () => {
    const s = suggestPassport("verifier", [{ title: "Кровь", wrong: 0, total: 10 }]);
    expect(s?.purpose).toBe(rolePreset("verifier")!.purpose);
    expect(s?.evidence).toEqual([]);
  });

  it("подсказка: больше трёх тем не берём, назначение не длиннее 500 знаков", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ title: `Очень длинная тема номер ${i} с названием`, wrong: 5 - (i % 5), total: 10 }));
    const s = suggestPassport("methodist", many);
    expect(s?.evidence).toHaveLength(3);
    expect((s?.purpose || "").length).toBeLessThanOrEqual(500);
  });

  it("подсказка: неизвестная роль — null", () => {
    expect(suggestPassport("маг", [])).toBeNull();
    expect(suggestPassport(undefined, [])).toBeNull();
    expect(suggestPassport("mentor", [])?.role).toBe("mentor");
  });

  it("словари ролей и действий непустые и совпадают по ключам с планом", () => {
    expect(Object.keys(AGENT_ROLES)).toEqual(["mentor", "methodist", "importer", "verifier"]);
    expect(Object.keys(AGENT_ACTION_SCOPES)).toContain("check");
    expect(Object.keys(AGENT_DATA_SCOPES)).toContain("own_answers");
  });
});
