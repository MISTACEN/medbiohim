import { requireAuth } from "../../middleware/auth";
import { fail, ok, requestId } from "../../lib/response";
import { createServiceClient } from "../../lib/supabase";
import { diffQuestion, snapshotQuestion } from "../../lib/question-versions";
import { checkDestructiveAdmin } from "../../lib/admin-guards";
import { CONTENT_MODERATORS, QUESTION_FIELDS, STRICT_ADMINS, UUID, bodyJson, error, gate, pick, validText, type AdminApp } from "./shared";

/** Колонки вопроса, из которых складывается версия (снимок) вопроса. */
const QUESTION_VERSION_SELECT = "id,subject_id,module_id,topic_id,type,text,answer,options,answer_pattern,solution_steps,difficulty,is_published,source_key,archived_at";

/**
 * Банк экзаменационных вопросов и редактор банка вопросов.
 */
export function registerQuestions(admin: AdminApp) {

  // Questions: preserve the legacy exam_questions contract used by the admin editor.
  admin.get("/questions", requireAuth, async (c) => {
    const rid = requestId();
    // Банк экзаменационных вопросов — платформенный контент: читают и правят
    // только admin и moderator. Преподаватель работает со СВОИМИ вопросами через
    // /my-questions, чужие через админку ему не открываются (план §10).
    if (!await gate(c, CONTENT_MODERATORS)) return;
    // SEC-002: select * по exam_questions включает эталон answer; после снятия
    // колоночных грантов у authenticated читаем служебным клиентом.
    const db = createServiceClient(c.env) ?? c.get("supabase");
    const subjectSlug = (c.req.query("subject_slug") || "").trim();
    const subject = (c.req.query("subject") || "").trim();
    const kind = (c.req.query("kind") || "ticket").trim();
    const term = (c.req.query("q") || "").trim().slice(0, 120);
    const limit = Math.max(1, Math.min(200, Number(c.req.query("limit") || 50)));
    const offset = Math.max(0, Math.min(50000, Number(c.req.query("offset") || 0)));
    try {
      let query = db.from("exam_questions").select("*", { count: "exact" }).order("created_at", { ascending: false }).range(offset, offset + limit - 1);
      if (subjectSlug) query = query.eq("subject_slug", subjectSlug);
      if (subject) query = query.eq("subject", subject);
      if (kind) query = query.eq("kind", kind);
      if (term) query = query.ilike("text", "%" + term.replace(/[%_]/g, "") + "%");
      const { data, error: dbError, count } = await query;
      if (dbError) return error(c, rid, 503, "DB_UNAVAILABLE", "Банк вопросов временно недоступен");
      return c.json(ok({ items: data || [], total: count ?? (data || []).length, source: "supabase" }, rid));
    } catch (dbError) { console.error("[admin]", dbError); return error(c, rid, 503, "DB_UNAVAILABLE", "Банк вопросов временно недоступен"); }
  });
  admin.post("/questions", requireAuth, async (c) => {
    const rid = requestId(), input = await bodyJson(c);
    if (!await gate(c, CONTENT_MODERATORS)) return;
    // SEC-002: insert + select * по exam_questions читают эталон answer.
    const db = createServiceClient(c.env) ?? c.get("supabase");
    if (!input || !validText(input.text, 30000) || !validText(input.subject_slug || "general", 100)) return error(c, rid, 422, "VALIDATION_ERROR", "Текст вопроса и предмет обязательны");
    const row = pick({ subject: "Общий", subject_slug: "general", type: "open", kind: "ticket", is_published: true, ...input }, QUESTION_FIELDS);
    try {
      const { data, error: dbError } = await db.from("exam_questions").insert(row).select("*").single();
      if (dbError) return error(c, rid, 503, "DB_ERROR", "Не удалось сохранить вопрос");
      return c.json(ok({ question: data }, rid), 201);
    } catch (dbError) { console.error("[admin]", dbError); return error(c, rid, 503, "DB_ERROR", "Не удалось сохранить вопрос"); }
  });
  admin.put("/questions/:id", requireAuth, async (c) => {
    const rid = requestId(), id = (c.req.param("id") ?? ""), input = await bodyJson(c);
    if (!await gate(c, CONTENT_MODERATORS)) return;
    // SEC-002: update + select * по exam_questions читают эталон answer.
    const db = createServiceClient(c.env) ?? c.get("supabase");
    if (!UUID.test(id) && !/^[-a-zA-Z0-9_]{1,100}$/.test(id)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный ID вопроса");
    const patch = pick(input, QUESTION_FIELDS);
    if (!Object.keys(patch).length) return error(c, rid, 422, "VALIDATION_ERROR", "Нет полей для обновления");
    if (patch.text !== undefined && !validText(patch.text, 30000)) return error(c, rid, 422, "VALIDATION_ERROR", "Текст вопроса обязателен");
    try {
      const { data, error: dbError } = await db.from("exam_questions").update(patch).eq("id", id).select("*").maybeSingle();
      if (dbError) return error(c, rid, 503, "DB_ERROR", "Не удалось сохранить вопрос");
      if (!data) return error(c, rid, 404, "NOT_FOUND", "Вопрос не найден");
      return c.json(ok({ question: data }, rid));
    } catch (dbError) { console.error("[admin]", dbError); return error(c, rid, 503, "DB_ERROR", "Не удалось сохранить вопрос"); }
  });
  admin.delete("/questions/:id", requireAuth, async (c) => {
    const rid = requestId(), db = c.get("supabase"), id = (c.req.param("id") ?? "");
    // У-464: жёсткое удаление вопроса банка на проде — только с ALLOW_DESTRUCTIVE_ADMIN=1.
    const blocked = checkDestructiveAdmin(c, c.env);
    if (blocked) return blocked;
    if (!await gate(c, CONTENT_MODERATORS)) return;
    try {
      const { data, error: dbError } = await db.from("exam_questions").delete().eq("id", id).select("id").maybeSingle();
      if (dbError) return error(c, rid, 503, "DB_ERROR", "Не удалось удалить вопрос");
      if (!data) return error(c, rid, 404, "NOT_FOUND", "Вопрос не найден");
      return c.json(ok({ deleted: true }, rid));
    } catch (dbError) { console.error("[admin]", dbError); return error(c, rid, 503, "DB_ERROR", "Не удалось удалить вопрос"); }
  });

  admin.put("/question-bank/:id", requireAuth, async (c) => {
    const rid = requestId(), db = c.get("supabase"), id = (c.req.param("id") ?? ""), input = await bodyJson(c);
    // Банк вопросов — общий контент платформы, а не «своё» преподавателя.
    // Его правят только администратор и модератор; преподаватель ведёт ЛИЧНЫЕ
    // вопросы через /my-questions и чужие не меняет (контракт MA8, план §10).
    if (!await gate(c, CONTENT_MODERATORS)) return;
    if (!UUID.test(id)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный ID вопроса");
    const type = String(input?.type || "");
    const text = String(input?.text || "").trim();
    const answer = input?.answer == null ? "" : String(input.answer);
    // У-791: «и почему» — необязательная причина правки, уходит в журнал версий
    // рядом со снимком (content_versions.note). Длинную молча режем до 300 знаков.
    const changeNote = input?.change_note == null ? null : String(input.change_note).trim().slice(0, 300) || null;
    let options = input?.options;
    if (!validText(text, 30000)) return error(c, rid, 422, "VALIDATION_ERROR", "Текст вопроса обязателен");
    // Тип — enum question_type в таблице questions: значений "multiple"/"short"
    // там нет, и апдейт падал бы на касте. Проверяем ровно то, что принимает БД.
    // Тип — enum question_type: держим список ровно как в БД, иначе апдейт
    // падает на касте. short/long появились в миграциях 2026121323…235000.
    // У-519b: это НЕ канон типов (question-format.js OPEN_TYPES/CLOSED_TYPES) —
    // список равен enum public.question_type (matching/ordering добавлены
    // миграциями 20261202000000 и 20261216010000). Сворачивать к канону нельзя:
    // CLOSED_TYPES канона шире и содержит значения, которых в enum нет.
    if (!["mcq","open","problem","theory","practical","matching","short_answer","long_answer","ordering"].includes(type)) {
      return error(c, rid, 422, "VALIDATION_ERROR", "Недопустимый тип вопроса для банка: " + type);
    }
    // «mcq» в enum — одиночный выбор (multiple в enum нет, до этой ветки он не
    // доходит: отсеян проверкой выше), поэтому ниже требуется ровно один верный вариант.
    if (type === "mcq") {
      if (!Array.isArray(options) || options.length < 2 || options.length > 30) return error(c, rid, 422, "VALIDATION_ERROR", "Нужно от 2 до 30 вариантов ответа");
      options = options.map((option: any) => typeof option === "string" ? { label: option.trim(), correct: false } : { label: String(option?.label || "").trim(), correct: option?.correct === true });
      if (options.some((option: any) => !option.label) || !options.some((option: any) => option.correct)) return error(c, rid, 422, "VALIDATION_ERROR", "Укажите текст вариантов и хотя бы один правильный ответ");
      if (options.some((option: any) => option.label.length > 500)) return error(c, rid, 422, "VALIDATION_ERROR", "Текст варианта ответа не должен превышать 500 символов");
      if (options.filter((option: any) => option.correct).length !== 1) return error(c, rid, 422, "VALIDATION_ERROR", "Для одиночного выбора должен быть один правильный вариант");
    } else if (type === "ordering") {
      // «Расположите в порядке» (У-816): варианты — элементы ряда без флага верного,
      // правильная последовательность — в `answer` цифрами 1..N (как у ряда в mcq:
      // «312» = третий, первый, второй). Проверяет её medbiohim_grade_order.
      if (!Array.isArray(options) || options.length < 2 || options.length > 30) return error(c, rid, 422, "VALIDATION_ERROR", "Нужно от 2 до 30 элементов последовательности");
      options = options.map((option: any) => ({ label: String(typeof option === "string" ? option : option?.label || "").trim() }));
      if (options.some((option: any) => !option.label) || options.some((option: any) => option.label.length > 500)) return error(c, rid, 422, "VALIDATION_ERROR", "Укажите текст элементов (до 500 знаков каждый)");
      const digits = String(answer).replace(/[^0-9]/g, "");
      const inRange = digits.split("").every((digit: string) => Number(digit) >= 1 && Number(digit) <= options.length);
      if (digits.length !== options.length || new Set(digits.split("")).size !== digits.length || !inRange) {
        return error(c, rid, 422, "VALIDATION_ERROR", "Правильный порядок — цифры 1.." + options.length + ", каждая по одному разу");
      }
    } else if (options != null && !Array.isArray(options)) return error(c, rid, 422, "VALIDATION_ERROR", "options должен быть массивом");
    if (answer.length > 10000) return error(c, rid, 422, "VALIDATION_ERROR", "Ответ/объяснение не должен превышать 10000 символов");

    // Короткий ответ: эталон — строка (цифры/слово), правило сравнения —
    // answer_pattern {any_order}. Без эталона вопрос бессмысленен: проверять нечего.
    let answerPattern: Record<string, unknown> | null = null;
    if (type === "short_answer") {
      if (!answer.trim()) return error(c, rid, 422, "VALIDATION_ERROR", "Для короткого ответа нужен эталон в поле «ответ»");
      if (answer.trim().length > 200) return error(c, rid, 422, "VALIDATION_ERROR", "Эталон короткого ответа не должен превышать 200 символов");
      const anyOrder = input?.answer_pattern?.any_order === true;
      answerPattern = { any_order: anyOrder };
    }

    // Развёрнутый ответ: эталон по шагам. Вопрос без шагов опубликовать нельзя —
    // иначе студент получит «0» без объяснения, а редактор — бессмысленный балл.
    let solutionSteps: Array<{ text: string; keywords: string[] }> | null = null;
    if (type === "long_answer") {
      const rawSteps = input?.solution_steps;
      if (!Array.isArray(rawSteps) || rawSteps.length < 2 || rawSteps.length > 12) {
        return error(c, rid, 422, "VALIDATION_ERROR", "Для развёрнутого ответа нужно от 2 до 12 шагов эталона");
      }
      const parsed: Array<{ text: string; keywords: string[] }> = [];
      for (const step of rawSteps) {
        const text = String(step?.text || "").trim();
        const keywords = Array.isArray(step?.keywords)
          ? step.keywords.map((keyword: any) => String(keyword || "").trim()).filter(Boolean).slice(0, 10)
          : [];
        if (!text) return error(c, rid, 422, "VALIDATION_ERROR", "У каждого шага должен быть текст");
        if (text.length > 500) return error(c, rid, 422, "VALIDATION_ERROR", "Текст шага не должен превышать 500 символов");
        if (!keywords.length) return error(c, rid, 422, "VALIDATION_ERROR", "У каждого шага должен быть хотя бы один признак (по нему считается балл)");
        parsed.push({ text, keywords });
      }
      solutionSteps = parsed;
      if (input?.is_published === true && solutionSteps.length < 2) {
        return error(c, rid, 422, "VALIDATION_ERROR", "Вопрос без шагов нельзя опубликовать как развёрнутый");
      }
    }
    // updated_at в questions нет (аудит ведётся через content_versions): раньше
    // апдейт с этим полем падал с 42703 и редактор отвечал «Не удалось сохранить вопрос».
    const patch: Record<string, unknown> = {
      type,
      text,
      answer,
      options: type === "mcq" ? options || [] : [],
      // Шаблоны не должны переживать смену типа: у mcq из старого long остались
      // бы шаги, и студент увидел бы «эталон» к вопросу с вариантами.
      answer_pattern: type === "short_answer" ? answerPattern : null,
      solution_steps: type === "long_answer" ? solutionSteps : null,
    };
    if (input?.is_published !== undefined) {
      if (typeof input.is_published !== "boolean") return error(c, rid, 422, "VALIDATION_ERROR", "is_published должен быть булевым значением");
      patch.is_published = input.is_published;
    }
    if (input?.difficulty !== undefined && input?.difficulty !== null && input?.difficulty !== "") {
      const difficulty = Number(input.difficulty);
      if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) return error(c, rid, 422, "VALIDATION_ERROR", "Сложность должна быть целым числом от 1 до 5");
      patch.difficulty = difficulty;
    }
    for (const key of ["subject_id", "module_id", "topic_id"] as const) {
      const value = input?.[key];
      if (value === undefined) continue;
      if (value === null || value === "") { patch[key] = null; continue; }
      if (!UUID.test(String(value))) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный ID привязки вопроса (" + key + ")");
      patch[key] = String(value);
    }
    try {
      const scoped = c.get("supabase");
      const service = createServiceClient(c.env);
      /** У `questions` есть только SELECT-политика: общий банк читают студенты,
       *  а UPDATE/INSERT/DELETE токеном пользователя RLS блокирует — именно из-за
       *  этого «Быстрое исправление» отвечало «Не удалось сохранить вопрос».
       *  Роль уже проверена gate(CONTENT_MODERATORS), поэтому повторяем операцию
       *  служебным клиентом (та же схема, что у анонсов в admin/shared.ts). */
      const readCurrent = (client: any) => client.from("questions")
        .select("id,subject_id,module_id,topic_id,type,text,answer,options,answer_pattern,solution_steps,difficulty,is_published,source_key,archived_at")
        .eq("id", id).maybeSingle();
      let currentResult = await readCurrent(scoped);
      if ((currentResult.error || !currentResult.data) && service) currentResult = await readCurrent(service);
      if (currentResult.error) return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось загрузить вопрос");
      const current = currentResult.data;
      if (!current) return error(c, rid, 404, "NOT_FOUND", "Вопрос не найден");

      // Версия — аудит: без неё правка всё равно сохраняется, поэтому ошибка
      // журнала только логируется и не превращает успешную запись в 503.
      let versionNo: number | null = null;
      let versionErrorText: string | null = null;
      try {
        // row_key — jsonb, а точечное сравнение через PostgREST не совпадает
        // (сравнивается jsonb со строкой): берём последние версии таблицы и
        // отбираем свою в памяти, иначе версия всегда «1» и вставка падает на unique.
        const readVersions = (client: any) => client.from("content_versions")
          .select("version_no,row_key").eq("table_name", "questions")
          .order("version_no", { ascending: false }).limit(200);
        let versions = await readVersions(scoped);
        if (versions.error && service) {
          const viaService = await readVersions(service);
          if (!viaService.error) versions = viaService;
        }
        let candidate = (versions?.data || [])
          .filter((row: any) => String(row?.row_key?.id || "") === id)
          .reduce((max: number, row: any) => Math.max(max, Number(row?.version_no) || 0), 0) + 1;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const insertVersion = (client: any) => client.from("content_versions").insert({
            table_name: "questions", row_key: { id }, version_no: candidate,
            // У-804: снимок канонический — формулировка, варианты, эталон и
            // критерии проверки (answer_pattern, solution_steps).
            data: snapshotQuestion(current), source: "admin_ui", actor_user_id: c.get("user").id,
            ...(changeNote ? { note: changeNote } : {}),
          });
          let versionWrite = await insertVersion(scoped);
          if (versionWrite.error && service) versionWrite = await insertVersion(service);
          if (!versionWrite.error) { versionNo = candidate; break; }
          versionErrorText = String(versionWrite.error.message || versionWrite.error.code || "insert failed");
          if (!/duplicate key/i.test(versionErrorText)) break;
          candidate += 1;
        }
      } catch (versionError) {
        console.warn("[admin:question-version]", versionError instanceof Error ? versionError.message : String(versionError));
        versionErrorText = versionError instanceof Error ? versionError.message : String(versionError);
        versionNo = null;
      }

      const update = (client: any) => client.from("questions").update(patch).eq("id", id)
        .select("id,subject_id,module_id,topic_id,type,text,answer,options,answer_pattern,solution_steps,difficulty,is_published,source_key,archived_at").maybeSingle();
      let writeResult = await update(scoped);
      if ((writeResult.error || !writeResult.data) && service) writeResult = await update(service);
      if (writeResult.error) {
        console.error("[admin:question-bank]", writeResult.error.code || "", writeResult.error.message || "");
        // Админ и так видит свою БД: без кода ошибки 503 невозможно починить
        // (именно так «Не удалось сохранить вопрос» скрывало missing column).
        const { body, status } = fail("DB_ERROR", "Не удалось сохранить вопрос", 503, rid);
        (body as any).error.details = {
          db_code: writeResult.error.code ?? null,
          db_message: writeResult.error.message ?? null,
          db_hint: writeResult.error.hint ?? null,
        };
        return c.json(body, status as 503);
      }
      if (!writeResult.data) return error(c, rid, 404, "NOT_FOUND", "Вопрос не найден");
      return c.json(ok({
        question: writeResult.data,
        version_no: versionNo,
        ...(versionNo ? {} : { version_error: versionErrorText }),
      }, rid));
    } catch (dbError) { console.error("[admin]", dbError); return error(c, rid, 503, "DB_ERROR", "Не удалось выполнить операцию с вопросом"); }
  });

  /**
   * У-804: история версий одного вопроса — снимки из content_versions и готовый
   * diff «версия → сейчас» (формулировка, варианты, эталон, критерии проверки).
   * Откат — существующий POST /admin/db/audit/:id/rollback (только администратор),
   * поэтому и чтение истории админское: модератор видит 403 и понятное сообщение.
   */
  admin.get("/questions/:id/versions", requireAuth, async (c) => {
    const rid = requestId(), db = c.get("supabase"), id = (c.req.param("id") ?? "");
    if (!await gate(c, STRICT_ADMINS)) return;
    if (!UUID.test(id)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный ID вопроса");
    const limit = Math.max(1, Math.min(50, Number(c.req.query("limit") || 20)));
    try {
      const service = createServiceClient(c.env);
      const readCurrent = (client: any) => client.from("questions").select(QUESTION_VERSION_SELECT).eq("id", id).maybeSingle();
      let currentResult = await readCurrent(db);
      if ((currentResult.error || !currentResult.data) && service) currentResult = await readCurrent(service);
      if (currentResult.error) return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось загрузить вопрос");
      if (!currentResult.data) return error(c, rid, 404, "NOT_FOUND", "Вопрос не найден");
      const currentSnapshot = snapshotQuestion(currentResult.data);

      const readVersions = (client: any) => client.from("content_versions")
        .select("id,version_no,source,actor_user_id,created_at,note,data")
        .eq("table_name", "questions").eq("row_key->>id", id)
        .order("version_no", { ascending: false }).limit(limit);
      let versionsResult = await readVersions(db);
      if (versionsResult.error && service) versionsResult = await readVersions(service);
      if (versionsResult.error) return error(c, rid, 503, "DB_UNAVAILABLE", "Журнал версий вопроса недоступен");
      const rows = versionsResult.data || [];

      // В журнале только id автора — администратору нужно имя.
      const actorIds = [...new Set(rows.map((row: any) => String(row?.actor_user_id || "")).filter(Boolean))];
      const actors: Record<string, string> = {};
      if (actorIds.length) {
        const readPeople = (client: any) => client.from("users").select("id,email,full_name").in("id", actorIds).limit(200);
        let peopleResult = await readPeople(db);
        if (peopleResult.error && service) peopleResult = await readPeople(service);
        for (const person of peopleResult.data || []) {
          actors[String((person as any).id)] = String((person as any).full_name || (person as any).email || "");
        }
      }

      const items = rows.map((row: any) => {
        const snapshot = snapshotQuestion(row?.data && typeof row.data === "object" ? row.data : {});
        return {
          id: row.id,
          version_no: row.version_no ?? null,
          source: row.source || null,
          actor_user_id: row.actor_user_id || null,
          actor_name: actors[String(row.actor_user_id || "")] || null,
          created_at: row.created_at || null,
          note: row.note || null,
          published: snapshot.is_published === true,
          restorable: Boolean(row?.data && typeof row.data === "object" && !Array.isArray(row.data)),
          changes: diffQuestion(snapshot, currentSnapshot),
        };
      });
      return c.json(ok({ items, total: items.length, current: currentSnapshot }, rid));
    } catch (dbError) {
      console.error("[admin:question-versions]", dbError);
      return error(c, rid, 503, "DB_UNAVAILABLE", "Журнал версий вопроса недоступен");
    }
  });
}
