import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { UUID, LAB_TYPES, labsQuery } from "./shared";
import { createServiceClient } from "../../lib/supabase";

import type { LabsRouter } from "./types";


type ScenarioStep = {
  order?: number;
  type?: string;               // quiz | calculation | identification | simulation | dissection
  title?: string;
  description?: string;
  prompt?: string;
  question?: string;
  options?: unknown;
  correct?: string | number;
  answer?: string | number;
  accept?: Array<string | number>;
  tolerance?: number;
  tolerance_pct?: number;
  explain?: string;
  max_points?: number;
};

const CHECKPOINT_TYPES = new Set(["identification", "dissection", "simulation", "quiz", "calculation"]);

/** Тип шага сценария → тип контрольной точки в БД. */
function checkpointType(step: ScenarioStep): string {
  const raw = String(step.type || "quiz").toLowerCase();
  if (CHECKPOINT_TYPES.has(raw)) return raw;
  if (raw === "calc" || raw === "numeric") return "calculation";
  if (raw === "identify" || raw === "click") return "identification";
  return "quiz";
}

/** Эталон ответа из шага сценария — только то, что умеет проверять grading.ts. */
function answerSchema(step: ScenarioStep) {
  const schema: Record<string, unknown> = {};
  if (step.correct !== undefined) schema.correct = step.correct;
  if (step.answer !== undefined) schema.answer = step.answer;
  if (Array.isArray(step.accept)) schema.accept = step.accept;
  if (step.tolerance !== undefined) schema.tolerance = step.tolerance;
  if (step.tolerance_pct !== undefined) schema.tolerance_pct = step.tolerance_pct;
  return Object.keys(schema).length ? schema : null;
}

export function registerStartRoutes(labs: LabsRouter) {
labs.post("/start", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), user = c.get("user");
  
  let payload: any;
  try {
    payload = await c.req.json();
  } catch {
    return c.json(fail("VALIDATION_ERROR", "Некорректный JSON", 400, rid), 400);
  }
  
  const templateId = payload?.template_id;
  const labName = String(payload?.lab_name || "").trim().slice(0, 255);
  
  if ((!templateId && !labName) || (templateId && !UUID.test(templateId))) {
    return c.json(fail("VALIDATION_ERROR", "Некорректные параметры", 422, rid), 422);
  }
  
  try {
    let steps: ScenarioStep[] = [];
    const insert: {
      user_id: string;
      template_id?: string;
      status: string;
      progress_pct: number;
      lab_type: string;
      lab_name: string;
      metadata?: Record<string, unknown>;
    } = {
      user_id: user.id,
      status: "in_progress",
      progress_pct: 0,
      lab_type: "physiology",
      lab_name: labName || "Лабораторная работа",
    };
    
    if (templateId) {
      const { data: template } = await labsQuery(c, (client) => client
        .from("lab_templates")
        .select("title,subject_area,content_body,is_published,slug")
        .eq("id", templateId)
        .maybeSingle());
      if (!template) {
        return c.json(fail("NOT_FOUND", "Шаблон лабораторной не найден", 404, rid), 404);
      }
      if ((template as any).is_published === false) {
        // Черновик кафедры студенту не виден: отвечаем как на отсутствующий шаблон.
        return c.json(fail("NOT_FOUND", "Шаблон лабораторной не найден", 404, rid), 404);
      }
      const title = String((template as any).title || "").trim();
      if (title) insert.lab_name = title.slice(0, 255);
      const subjectArea = String((template as any).subject_area || "");
      if (LAB_TYPES.includes(subjectArea)) insert.lab_type = subjectArea;
      insert.template_id = templateId;
      const body = (template as any).content_body || {};
      if (Array.isArray(body.steps)) steps = body.steps as ScenarioStep[];
      insert.metadata = {
        goal: body.goal ?? null,
        equipment: Array.isArray(body.equipment) ? body.equipment : [],
        template_slug: (template as any).slug ?? null,
        steps_total: steps.length,
      };
    }
    
    const { data, error } = await db.from("lab_sessions")
      .insert(insert)
      .select()
      .single();

    if (error || !data) {
      console.error("[labs:start]", error);
      return c.json(fail("LAB_START_FAILED", "Не удалось создать сессию", 503, rid), 503);
    }

    // Шаги шаблона превращаются в контрольные точки сессии: без них опыт «пустой».
    let checkpoints: Array<Record<string, unknown>> = [];
    if (steps.length) {
      checkpoints = steps.map((step, index) => ({
        session_id: (data as any).id,
        checkpoint_order: Number.isFinite(Number(step.order)) ? Number(step.order) : index + 1,
        checkpoint_type: checkpointType(step),
        title: String(step.title || step.prompt || `Шаг ${index + 1}`).slice(0, 255),
        description: step.description || step.prompt || step.question || null,
        question_snapshot: {
          prompt: step.prompt || step.question || step.title || null,
          options: step.options ?? null,
          explain: step.explain ?? null,
        },
        expected_answer_schema: answerSchema(step),
        max_points: Number.isFinite(Number(step.max_points)) ? Number(step.max_points) : 10,
        is_mandatory: true,
      }));
      // Контрольные точки создаёт сервер: у студента политики INSERT на этой
      // таблице нет (и быть не должно), поэтому клиент — сервисный.
      const writer = createServiceClient(c.env) || db;
      const { error: cpError } = await writer.from("laboratory_checkpoints").insert(checkpoints);
      if (cpError) {
        console.error("[labs:start:checkpoints]", cpError);
        await writer.from("lab_sessions").delete().eq("id", (data as any).id);
        return c.json(fail("LAB_START_FAILED", "Не удалось подготовить шаги лабораторной", 503, rid), 503);
      }
    }

    return c.json(ok({ session: data, checkpoints_total: checkpoints.length }, rid), 201);
  } catch (error) {
    console.error("[labs:start]", error);
    return c.json(fail("LAB_START_FAILED", "Не удалось создать сессию", 503, rid), 503);
  }
});
}
