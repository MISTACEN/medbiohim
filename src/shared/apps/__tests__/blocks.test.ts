import { describe, expect, it } from "vitest";

import {
  BLOCK_SPECS,
  BLOCK_TYPES,
  DATA_SOURCES,
  validateAppDefinition,
  validateAppSchema,
} from "../blocks";

/** Валидная схема выкатывается по каждому блоку с родным data_source и параметрами из реестра. */
function schemaFor(type: (typeof BLOCK_TYPES)[number]): unknown {
  const spec = BLOCK_SPECS[type];
  const params: Record<string, unknown> = {};
  for (const [key, paramSpec] of Object.entries(spec.params)) {
    if (paramSpec.kind === "string") params[key] = "тема-1";
    else if (paramSpec.kind === "string[]") params[key] = ["тема-1"];
    else if (paramSpec.kind === "int") params[key] = 3;
    else if (paramSpec.kind === "boolean") params[key] = true;
    else if (paramSpec.kind === "enum") params[key] = paramSpec.values?.[0];
  }
  return { blocks: [{ type, data_source: spec.data_sources[0], params, layout: { x: 1, y: 0, w: 6, h: 2 } }] };
}

describe("validateAppSchema — допустимые схемы", () => {
  it("принимает схему без params/layout (минимальный блок)", () => {
    const result = validateAppSchema({ blocks: [{ type: "question_drill", data_source: "user_questions" }] });
    expect(result.ok).toBe(true);
  });

  it("принимает каждый из 7 блоков реестра с его data_source", () => {
    for (const type of BLOCK_TYPES) {
      const result = validateAppSchema(schemaFor(type));
      expect(result.ok, `${type}: ${JSON.stringify(result)}`).toBe(true);
    }
  });

  it("data_source по умолчанию не требуется — неразрешённый для типа — ошибка", () => {
    const okResult = validateAppSchema({ blocks: [{ type: "srs_deck", data_source: "srs_cards" }] });
    expect(okResult.ok).toBe(true);
    const badResult = validateAppSchema({ blocks: [{ type: "srs_deck", data_source: "user_questions" }] });
    expect(badResult.ok).toBe(false);
    expect(badResult.errors.join("; ")).toContain("не разрешён");
  });
});

describe("validateAppSchema — отказы", () => {
  it("неизвестный тип блока — ошибка", () => {
    const result = validateAppSchema({ blocks: [{ type: "magic_block", data_source: "none" }] });
    expect(result.ok).toBe(false);
    expect(result.errors.join("; ")).toContain("неизвестный тип");
  });

  it("неизвестный data_source (вне MVP-whitelist) — ошибка", () => {
    const result = validateAppSchema({ blocks: [{ type: "question_drill", data_source: "payments_api" }] });
    expect(result.ok).toBe(false);
    expect(result.errors.join("; ")).toContain("data_source");
  });

  it("схема не объект или без blocks — ошибка", () => {
    expect(validateAppSchema([{ type: "question_drill" }]).ok).toBe(false);
    expect(validateAppSchema({ no_blocks: 1 }).ok).toBe(false);
    expect(validateAppSchema(null).ok).toBe(false);
    expect(validateAppSchema("string").ok).toBe(false);
  });

  it("больше 24 блоков — ошибка", () => {
    const blocks = Array.from({ length: 25 }, (_, index) => ({
      type: "question_drill" as const,
      data_source: "user_questions" as const,
    }));
    const result = validateAppSchema({ blocks });
    expect(result.ok).toBe(false);
    expect(result.errors.join("; ")).toContain("24");
  });

  it("лишний ключ блока / неизвестный параметр — ошибка", () => {
    const unknownKey = validateAppSchema({
      blocks: [{ type: "question_drill", data_source: "user_questions", on_click: "x" }],
    });
    expect(unknownKey.ok).toBe(false);
    expect(unknownKey.errors.join("; ")).toContain("неизвестный ключ блока");

    const unknownParam = validateAppSchema({
      blocks: [{ type: "question_drill", data_source: "user_questions", params: { karma: 1 } }],
    });
    expect(unknownParam.ok).toBe(false);
    expect(unknownParam.errors.join("; ")).toContain("неизвестный параметр");
  });

  it("тип параметра не совпадает с реестром — ошибка", () => {
    const result = validateAppSchema({
      blocks: [{ type: "question_drill", data_source: "user_questions", params: { count: "5" } }],
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join("; ")).toContain("целое");
  });
});

describe("validateAppSchema — запрет JS/HTML (дизайн §7)", () => {
  it("запрещённые ключи html/script/onClick на любой глубине и в любом регистре", () => {
    const cases: unknown[] = [
      { blocks: [{ type: "question_drill", data_source: "user_questions", html: "<b>x</b>" }] },
      { blocks: [{ type: "question_drill", data_source: "user_questions", SCRIPT: "alert(1)" }] },
      { blocks: [{ type: "question_drill", data_source: "user_questions", params: { onClick: "alert(1)" } }] },
      { blocks: [{ type: "resource_list", data_source: "workspace_items", dangerouslySetInnerHTML: {} }] },
      { script: "bad", blocks: [] },
    ];
    for (const schema of cases) {
      const result = validateAppSchema(schema);
      expect(result.ok, JSON.stringify(schema)).toBe(false);
      expect(result.errors.join("; ")).toMatch(/запрещён/);
    }
  });

  it("URL javascript:/vbscript:/data:text/html в строковых значениях — ошибка", () => {
    const cases: unknown[] = [
      { blocks: [{ type: "resource_list", data_source: "workspace_items", params: { topics: ["javascript:alert(1)"] } }] },
      { blocks: [{ type: "progress_widget", data_source: "progress_stats", params: { topic: "vbscript:x" } }] },
      { blocks: [{ type: "resource_list", data_source: "workspace_items", text: "см. data:text/html,<svg onload=1>" }] },
    ];
    for (const schema of cases) {
      const result = validateAppSchema(schema);
      expect(result.ok, JSON.stringify(schema)).toBe(false);
    }
  });
});

describe("validateAppDefinition — поля приложения", () => {
  const good = { kind: "dashboard", title: "Пульт", description: "x", is_public: true, schema: { blocks: [{ type: "srs_deck", data_source: "srs_cards" }] } };

  it("принимает полное валидное определение", () => {
    expect(validateAppDefinition(good).ok).toBe(true);
  });

  it("неизвестный kind / пустой title / не-объект — ошибка", () => {
    expect(validateAppDefinition({ ...good, kind: "shuttle" }).ok).toBe(false);
    expect(validateAppDefinition({ ...good, title: "   " }).ok).toBe(false);
    expect(validateAppDefinition(null).ok).toBe(false);
    expect(validateAppDefinition([]).ok).toBe(false);
  });

  it("описание длиннее лимита и не-boolean is_public — ошибка", () => {
    expect(validateAppDefinition({ ...good, description: "x".repeat(1001) }).ok).toBe(false);
    expect(validateAppDefinition({ ...good, is_public: "yes" }).ok).toBe(false);
  });

  it("неизвестное поле приложения — ошибка (клиент и сервер не расходятся)", () => {
    const result = validateAppDefinition({ ...good, owner_id: "123" });
    expect(result.ok).toBe(false);
    expect(result.errors.join("; ")).toContain("owner_id");
  });

  it("без schema — ошибка; битая schema тянет ошибки реестра в определение", () => {
    const noSchema = { kind: "dashboard", title: "Пульт" };
    expect(validateAppDefinition(noSchema).ok).toBe(false);
    const badSchema = validateAppDefinition({ ...good, schema: { blocks: [{ type: "nope", data_source: "none" }] } });
    expect(badSchema.ok).toBe(false);
    expect(badSchema.errors.join("; ")).toContain("неизвестный тип");
  });
});

describe("реестр блоков — консистентность", () => {
  it("каждый тип в BLOCK_SPECS, каждый data_source в whitelist DATA_SOURCES", () => {
    for (const type of BLOCK_TYPES) {
      expect(BLOCK_SPECS[type].type).toBe(type);
      expect(BLOCK_SPECS[type].data_sources.length).toBeGreaterThan(0);
      for (const source of BLOCK_SPECS[type].data_sources) {
        expect((DATA_SOURCES as readonly string[]).includes(source)).toBe(true);
      }
    }
  });
});
