import { authenticateSupabaseRequest } from "./supabase-auth.js";
import { createB2DownloadUrls } from "./b2-download.js";
import { normalizeQuestion, publicOptions, gradeClosedAnswer, shuffleQuestionOptions, matchRightsOf } from "./question-format.js";
// Открытый ответ: короткий — детерминированно, развёрнутый — самопроверка.
import { assessExtendedAnswer, classifyOpenAnswer, gradeShortOpenAnswer } from "./open-answer.js";

const fail = (status, code, message, extra = {}) => ({ ok: false, status, code, message, ...extra });
const uuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(v || ""));
const rel = (v) => Array.isArray(v) ? v[0] : v;

function logPresenceRestRedirect(response, endpoint, table, method, expectedHost) {
  const location = response.headers.get("location");
  let target = null;
  try { if (location) target = new URL(location, endpoint); } catch {}
  console.error("MEDBIOHIM_PRESENCE_REST_REDIRECT", JSON.stringify({
    table,
    method,
    status: response.status,
    hasLocation: Boolean(location),
    sourceHostMatchesExpectedProject: endpoint.hostname === expectedHost,
    targetIsHttps: target ? target.protocol === "https:" : false,
    targetSameOrigin: target ? target.origin === endpoint.origin : false,
    targetIsSupabaseDomain: target ? target.hostname.endsWith(".supabase.co") : false,
    targetMatchesExpectedProject: target ? target.hostname === expectedHost : false,
    targetPathCategory: !target ? "unknown" :
      target.pathname.startsWith("/auth/v1/") ? "auth" :
      target.pathname.startsWith("/rest/v1/") ? "rest" :
      target.pathname === "/" ? "root" : "other",
  }));
}

async function client(request, env, fetcher) {
  const auth = await authenticateSupabaseRequest(request, env, fetcher);
  if (!auth.ok) return auth;
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") || "")?.[1] || "";
  const key = String(env.SUPABASE_ANON_KEY || "").trim();
  // SEC-002: sensitive-колонки questions (answer/options/explanation) читаем
  // служебным ключом, если он настроен; без него — прежний user-клиент.
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY || env.SUPABASE_SECRET_KEY || "").trim();
  let base;
  try { base = new URL(String(env.SUPABASE_URL || "").trim()); if (base.protocol !== "https:" || !key) throw new Error("config"); }
  catch { return fail(503, "AUTH_NOT_CONFIGURED", "Supabase REST must use HTTPS and an anon key"); }
  async function rows(table, params = {}, init = {}) {
    const { service: readAsService = false, ...fetchInit } = init;
    const asService = Boolean(readAsService && serviceKey);
    const u = new URL("/rest/v1/" + table, base);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
    const r = await fetcher(u.toString(), {
      ...fetchInit, method: fetchInit.method || "GET",
      headers: { apikey: asService ? serviceKey : key, authorization: "Bearer " + (asService ? serviceKey : token), accept: "application/json",
        ...(fetchInit.body ? { "content-type": "application/json", prefer: "return=representation" } : {}),
        ...(fetchInit.headers || {}) },
      // Do not follow a REST redirect with the caller's bearer token.
      redirect: "manual", signal: AbortSignal.timeout(7000),
    });
    if (r.status >= 300 && r.status < 400) {
      const method = fetchInit.method || "GET";
      logPresenceRestRedirect(r, u, table, method, base.hostname);
      const error = new Error("Supabase REST redirect blocked");
      error.status = r.status;
      error.code = "UPSTREAM_REDIRECT";
      error.table = table;
      error.method = method;
      throw error;
    }
    if (!r.ok) {
      let payload = null;
      try { payload = await r.json(); } catch {}
      const e = new Error("REST failure");
      e.status = r.status;
      e.code = typeof payload?.code === "string" ? payload.code : "REST_ERROR";
      e.table = table;
      e.method = fetchInit.method || "GET";
      throw e;
    }
    // DELETE/PATCH без Prefer:return=representation приходят с 204 и пустым телом —
    // json() на нём бросает исключение уже после успешного удаления.
    if (r.status === 204) return [];
    const text = await r.text();
    if (!text) return [];
    let data = null;
    try { data = JSON.parse(text); } catch { return []; }
    return Array.isArray(data) ? data : [];
  }
  async function rpc(functionName, payload) {
    if (!/^[a-z_][a-z0-9_]*$/i.test(String(functionName || ""))) throw new Error("Invalid RPC name");
    const endpoint = new URL("/rest/v1/rpc/" + functionName, base);
    const response = await fetcher(endpoint.toString(), {
      method: "POST",
      headers: {
        apikey: key,
        authorization: "Bearer " + token,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
      redirect: "manual",
      signal: AbortSignal.timeout(7000),
    });
    if (response.status >= 300 && response.status < 400) {
      logPresenceRestRedirect(response, endpoint, "rpc/" + functionName, "POST", base.hostname);
      const error = new Error("Supabase RPC redirect blocked");
      error.status = response.status;
      error.code = "UPSTREAM_REDIRECT";
      throw error;
    }
    if (!response.ok) {
      let payloadError = null;
      try { payloadError = await response.json(); } catch {}
      const error = new Error("Supabase RPC failed");
      error.status = response.status;
      error.code = typeof payloadError?.code === "string" ? payloadError.code : "RPC_ERROR";
      throw error;
    }
    return await response.json();
  }
  return { ok: true, identity: auth.user, rows, rpc };
}

async function groupFor(rows, userId, requested) {
  const memberships = await rows("group_memberships", {
    select: "group_id,groups(id,name,code,course_number,specialty_slug,is_active)",
    user_id: "eq." + userId, is_active: "eq.true", limit: "100",
  });
  const groups = [...new Map(memberships.map((m) => {
    const g = rel(m.groups);
    return !g || g.is_active === false || !m.group_id ? null : [String(m.group_id), { ...g, group_id: String(m.group_id) }];
  }).filter(Boolean)).values()];
  if (!groups.length) return fail(422, "NO_GROUP", "Назначьте активную учебную группу");
  if (requested) {
    if (!uuid(requested)) return fail(422, "VALIDATION_ERROR", "group_id должен быть UUID");
    const found = groups.find((g) => g.group_id === requested);
    return found ? { ok: true, group: found } : fail(403, "FORBIDDEN", "Нет доступа к указанной группе");
  }
  if (groups.length !== 1) return fail(409, "GROUP_REQUIRED", "Выберите учебную группу", { details: { groups: groups.map((g) => ({ id: g.group_id, name: g.name, code: g.code })) } });
  return { ok: true, group: groups[0] };
}

export async function getSupabasePlanner(request, env, filters = {}, fetcher = fetch) {
  const c = await client(request, env, fetcher); if (!c.ok) return c;
  const uid = c.identity.id;
  const from = String(filters.from || "").trim(), to = String(filters.to || "").trim();
  if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to))) return fail(422, "VALIDATION_ERROR", "from и to должны иметь формат YYYY-MM-DD");
  try {
    const gr = await groupFor(c.rows, uid, String(filters.group_id || "")); if (!gr.ok) return gr;
    const gid = gr.group.group_id;
    const hwParams = {
      select: "id,title,description,due_at,due_date,subject_id,group_id,schedule_entry_id,created_by,created_at,subjects(name,slug,color_hex)",
      or: "(group_id.is.null,group_id.eq." + gid + ")",
      order: "due_date.asc.nullslast,due_at.asc.nullslast,created_at.desc", limit: "500",
    };
    if (from) hwParams.due_date = "gte." + from;
    let hw = await c.rows("homeworks", hwParams);
    hw = hw.filter((h) => !(to && h.due_date && String(h.due_date) > to));
    const ids = hw.map((h) => String(h.id)).filter(uuid);
    let prog = new Map(), subs = new Map(), attachmentsByHomework = new Map();
    if (ids.length) {
      const byIds = "in.(" + ids.join(",") + ")";
      const results = await Promise.all([
        c.rows("homework_progress", { select: "homework_id,completed,submitted_at", user_id: "eq." + uid, homework_id: byIds, limit: "500" }),
        c.rows("homework_submissions", { select: "id,homework_id,status,grade,submitted_at", user_id: "eq." + uid, homework_id: byIds, order: "submitted_at.desc", limit: "500" }),
        c.rows("homework_attachments", {
          select: "homework_id,file_id,attachment_type,caption,sort_order,inline_view,files(id,original_name,mime_type,size_bytes,object_key,status)",
          homework_id: byIds,
          order: "homework_id.asc,sort_order.asc,created_at.asc",
          limit: "1500",
        }),
      ]);
      for (const p of results[0]) prog.set(String(p.homework_id), p);
      for (const sub of results[1]) if (!subs.has(String(sub.homework_id))) subs.set(String(sub.homework_id), sub);

      const attachmentCandidates = results[2].map((attachment) => ({
        attachment,
        file: rel(attachment.files),
      })).filter(({ file }) => file && String(file.status || "").toLowerCase() === "active");
      const signableKeys = [];
      const uniqueKeys = new Set();
      if (env.B2_KEY_ID && env.B2_APPLICATION_KEY && env.B2_BUCKET) {
        for (const { file } of attachmentCandidates) {
          const objectKey = String(file.object_key || "").trim();
          if (!objectKey || uniqueKeys.has(objectKey)) continue;
          uniqueKeys.add(objectKey);
          // Stay below Cloudflare's free-tier subrequest budget even on large
          // homework lists; metadata remains visible when a link is not signed.
          if (signableKeys.length < 24) signableKeys.push(objectKey);
        }
      }
      let signedUrls = Object.create(null);
      if (signableKeys.length) {
        const signed = await createB2DownloadUrls(env, signableKeys, 3600, fetcher);
        if (signed.ok) signedUrls = signed.urls;
      }

      for (const { attachment, file } of attachmentCandidates) {
        const objectKey = String(file.object_key || "").trim();
        const value = {
          file_id: String(attachment.file_id),
          name: file.original_name ?? null,
          mime_type: file.mime_type ?? null,
          size_bytes: file.size_bytes == null ? null : Number(file.size_bytes),
          attachment_type: attachment.attachment_type ?? "file",
          caption: attachment.caption ?? null,
          inline_view: attachment.inline_view === true,
          download_url: objectKey && Object.prototype.hasOwnProperty.call(signedUrls, objectKey) ? signedUrls[objectKey] : null,
        };
        const key = String(attachment.homework_id);
        if (!attachmentsByHomework.has(key)) attachmentsByHomework.set(key, []);
        attachmentsByHomework.get(key).push(value);
      }
    }
    const homeworks = hw.map((h) => {
      const p = prog.get(String(h.id)), s = subs.get(String(h.id)), sub = rel(h.subjects);
      const status = String(s?.status || "").toLowerCase();
      const mine = ["graded", "returned", "submitted"].includes(status)
        ? { my_status: status, my_status_source: "submission", submission_id: s.id || null, grade: s.grade ?? null }
        : p?.completed === true
          ? { my_status: "done", my_status_source: "progress", submission_id: null, grade: null }
          : { my_status: "pending", my_status_source: "none", submission_id: null, grade: null };
      return { id: h.id, title: h.title, description: h.description, due_at: h.due_at, due_date: h.due_date,
        subject_id: h.subject_id, group_id: h.group_id, schedule_entry_id: h.schedule_entry_id,
        created_by: h.created_by, created_at: h.created_at, subject_name: sub?.name ?? null,
        subject_slug: sub?.slug ?? null, color_hex: sub?.color_hex ?? null, my_completed: p?.completed === true,
        completed_at: p?.submitted_at ?? null, submission_status: s?.status ?? null, ...mine, attachments: attachmentsByHomework.get(String(h.id)) || [] };
    });
    const schedules = await c.rows("schedules", { select: "id,semester,version", group_id: "eq." + gid, is_active: "eq.true", limit: "20" });
    const scheduleIds = schedules.map((s) => String(s.id)).filter(uuid);
    let attendance = [];
    if (scheduleIds.length) {
      const ep = { select: "id,date,start_time,end_time,subject_id,subject_name,type,is_makeup,session_id,schedule_id,subjects(name,slug,color_hex)",
        schedule_id: "in.(" + scheduleIds.join(",") + ")", order: "date.asc,start_time.asc", limit: "1000" };
      if (from) ep.date = "gte." + from;
      let entries = await c.rows("schedule_entries", ep);
      entries = entries.filter((e) => !(to && e.date && String(e.date) > to));
      const eids = entries.map((e) => String(e.id)).filter(uuid);
      const ar = eids.length ? await c.rows("attendance_records", { select: "id,schedule_entry_id,status,note,marked_at",
        user_id: "eq." + uid, schedule_entry_id: "in.(" + eids.join(",") + ")", limit: "1000" }) : [];
      const byEntry = new Map(ar.map((a) => [String(a.schedule_entry_id), a]));
      const bySchedule = new Map(schedules.map((s) => [String(s.id), s]));
      attendance = entries.filter((e) => byEntry.has(String(e.id))).map((e) => {
        const a = byEntry.get(String(e.id)), subject = rel(e.subjects), schedule = bySchedule.get(String(e.schedule_id)) || {};
        return { id: a.id, schedule_entry_id: e.id, status: a.status, note: a.note, marked_at: a.marked_at,
          date: e.date, start_time: e.start_time, end_time: e.end_time, subject_id: e.subject_id,
          subject_name: e.subject_name || subject?.name || null, subject_slug: subject?.slug ?? null,
          color_hex: subject?.color_hex ?? null, type: e.type, is_makeup: e.is_makeup === true,
          session_id: e.session_id, schedule_id: e.schedule_id, semester: schedule.semester ?? null, schedule_version: schedule.version ?? null };
      });
    }
    const recovery = new Map();
    for (const a of attendance) {
      if (a.status === "present") continue;
      const key = String(a.subject_id || a.subject_name || "Без предмета");
      if (!recovery.has(key)) recovery.set(key, { subject_id: a.subject_id ?? null, subject_name: a.subject_name || "Без предмета",
        subject_slug: a.subject_slug ?? null, color_hex: a.color_hex ?? null, missed: 0, unexcused: 0, excused: 0, sick: 0, entries: [] });
      const v = recovery.get(key); v.missed++; if (a.status === "unexcused") v.unexcused++; else if (a.status === "sick") v.sick++; else v.excused++;
      v.entries.push({ date: a.date, start_time: a.start_time, status: a.status, is_makeup: a.is_makeup });
    }
    for (const h of homeworks) {
      if (["submitted", "graded", "returned", "done"].includes(String(h.my_status))) continue;
      const key = String(h.subject_id || h.subject_name || "Без предмета");
      if (!recovery.has(key)) recovery.set(key, { subject_id: h.subject_id ?? null, subject_name: h.subject_name || "Без предмета",
        subject_slug: h.subject_slug ?? null, color_hex: h.color_hex ?? null, missed: 0, unexcused: 0, excused: 0, sick: 0, entries: [] });
      const v = recovery.get(key); v.homeworks_pending = (v.homeworks_pending || 0) + 1;
    }
    return { ok: true, data: { group: gr.group, homeworks, attendance, recovery: [...recovery.values()] } };
  } catch (e) {
    if (e?.status === 401) return fail(401, "UNAUTHORIZED", "Требуется войти в систему");
    if (e?.status === 403) return fail(403, "FORBIDDEN", "Недостаточно прав");
    return fail(503, "PLANNER_ERROR", "Учебный планер временно недоступен");
  }
}

export async function setSupabaseAttendance(request, env, entryId, input, fetcher = fetch) {
  const c = await client(request, env, fetcher); if (!c.ok) return c;
  const uid = c.identity.id, status = String(input?.status || "").trim();
  if (!["present", "excused", "sick", "unexcused"].includes(status)) return fail(422, "VALIDATION_ERROR", "Недопустимый статус посещения");
  if (!uuid(entryId)) return fail(422, "VALIDATION_ERROR", "Некорректный id занятия");
  try {
    const gr = await groupFor(c.rows, uid, String(input?.group_id || "")); if (!gr.ok) return gr;
    const entries = await c.rows("schedule_entries", { select: "id,schedule_id,schedules!inner(id,group_id,is_active,version)", id: "eq." + entryId, limit: "1" });
    const entry = entries[0], schedule = rel(entry?.schedules);
    if (!entry || !schedule || schedule.is_active === false || String(schedule.group_id) !== gr.group.group_id) return fail(422, "INVALID_LESSON_CONTEXT", "Занятие не найдено в расписании выбранной группы");
    const saved = await c.rows("attendance_records", { on_conflict: "schedule_entry_id,user_id", select: "*" }, {
      method: "POST", headers: { prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({ schedule_entry_id: entryId, user_id: uid, status, note: input?.note == null ? null : String(input.note).slice(0, 1000) }),
    });
    if (!saved[0]) return fail(503, "DB_ERROR", "Не удалось сохранить посещаемость");
    return { ok: true, data: { attendance: saved[0], context: { group_id: gr.group.group_id, schedule_id: schedule.id, schedule_version: schedule.version ?? null, session_id: null } } };
  } catch (e) {
    if (e?.status === 401) return fail(401, "UNAUTHORIZED", "Требуется войти в систему");
    if (e?.status === 403) return fail(403, "FORBIDDEN", "Недостаточно прав");
    if (e?.status === 400 || e?.status === 422) return fail(422, "VALIDATION_ERROR", "База данных отклонила параметры посещаемости");
    return fail(503, "DB_ERROR", "Не удалось сохранить посещаемость");
  }
}


// Presence handlers are kept in this module to make the deploy bundle leaner.
const presenceFail = (status, code, message) => ({ ok: false, status, code, message });
async function presenceClient(request, env, fetcher) {
  const auth = await authenticateSupabaseRequest(request, env, fetcher);
  if (!auth.ok) return auth;
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") || "")?.[1] || "";
  const key = String(env.SUPABASE_ANON_KEY || "").trim();
  let base;
  try { base = new URL(String(env.SUPABASE_URL || "").trim()); if (base.protocol !== "https:" || !key) throw new Error("config"); }
  catch { return presenceFail(503, "AUTH_NOT_CONFIGURED", "Supabase REST must use HTTPS and an anon key"); }
  const expectedHost = base.hostname;
  async function rows(table, params = {}, init = {}) {
    const u = new URL("/rest/v1/" + table, base);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
    const method = init.method || "GET";
    let r;
    try {
      r = await fetcher(u.toString(), {
        ...init, method,
        headers: { apikey: key, authorization: "Bearer " + token, accept: "application/json",
          ...(init.body ? { "content-type": "application/json", prefer: "return=representation" } : {}), ...(init.headers || {}) },
        // Inspect redirect responses but never follow them with the caller's bearer token.
        redirect: "manual", signal: AbortSignal.timeout(5000),
      });
    } catch (error) {
      const message = [error?.name, error?.message, error?.cause?.code].filter(Boolean).join(" ").toLowerCase();
      const category = /redirect/.test(message) ? "redirect"
        : /timeout|timed out|aborted/.test(message) ? "timeout"
        : /enotfound|eai_again|dns|getaddrinfo/.test(message) ? "dns"
        : /certificate|tls|ssl/.test(message) ? "tls"
        : /fetch failed|network|socket|connect/.test(message) ? "connection" : "upstream";
      console.error("MEDBIOHIM_PRESENCE_REST_FETCH_ERROR", JSON.stringify({
        table, method, category,
        sourceMatchesExpectedProject: base.hostname === expectedHost,
      }));
      throw error;
    }
    if (r.status >= 300 && r.status < 400) {
      logPresenceRestRedirect(r, u, table, method, base.hostname);
      const error = new Error("Supabase REST redirect blocked");
      error.status = r.status;
      error.code = "UPSTREAM_REDIRECT";
      error.table = table;
      error.method = method;
      throw error;
    }
    if (!r.ok) {
      let errorPayload = null;
      try { errorPayload = await r.json(); } catch {}
      const error = new Error("REST failure");
      error.status = r.status;
      error.code = typeof errorPayload?.code === "string"
        ? errorPayload.code
        : typeof errorPayload?.error === "string" ? errorPayload.error : "REST_ERROR";
      error.table = table;
      error.method = init.method || "GET";
      console.error("MEDBIOHIM_PRESENCE_DB_ERROR", JSON.stringify({
        table: error.table, method: error.method, status: error.status, code: error.code,
      }));
      throw error;
    }
    const data = await r.json(); return Array.isArray(data) ? data : [];
  }
  return { ok: true, identity: auth.user, rows };
}
async function rolesFor(rows, uid) {
  try {
    const data = await rows("user_roles", { select: "roles(code)", user_id: "eq." + uid, limit: "20" });
    return [...new Set(data.flatMap((row) => {
      const roles = Array.isArray(row?.roles) ? row.roles : row?.roles ? [row.roles] : [];
      return roles.map((r) => String(r?.code || "").toLowerCase().trim()).filter(Boolean);
    }))];
  } catch { return []; }
}
export async function heartbeatSupabasePresence(request, env, fetcher = fetch) {
  const c = await presenceClient(request, env, fetcher); if (!c.ok) return c;
  const uid = c.identity.id, roles = await rolesFor(c.rows, uid);
  const cf = request.cf && typeof request.cf === "object" ? request.cf : {};
  const row = { user_id: uid, name: null, role: roles[0] || null, region: cf.region || null, country: cf.country || null,
    geo_source: cf.country ? "cf" : "unknown", last_seen: new Date().toISOString() };
  try {
    const old = await c.rows("presence_online", { select: "user_id", user_id: "eq." + uid, limit: "1" });
    const result = old[0]
      ? await c.rows("presence_online", { user_id: "eq." + uid, select: "*" }, { method: "PATCH", body: JSON.stringify(row) })
      : await c.rows("presence_online", { select: "*" }, { method: "POST", body: JSON.stringify(row) });
    return { ok: true, data: { presence: result[0] || row } };
  } catch (e) {
    const cause = e && typeof e === "object" ? e.cause : undefined;
    const failureText = [e?.name, e?.message, cause?.name, cause?.code].filter(Boolean).join(" ").toLowerCase();
    const category = /redirect/.test(failureText) ? "redirect"
      : /timeout|timed out|aborted/.test(failureText) ? "timeout"
      : /enotfound|eai_again|dns|getaddrinfo/.test(failureText) ? "dns"
      : /certificate|tls|ssl/.test(failureText) ? "tls"
      : /fetch failed|network|socket|connect/.test(failureText) ? "connection"
      : "upstream";
    console.error("MEDBIOHIM_PRESENCE_FAILURE", JSON.stringify({
      status: Number(e?.status) || 0,
      code: String(e?.code || "UNEXPECTED_ERROR").slice(0, 40),
      category,
    }));
    if (e?.status === 401) return presenceFail(401, "UNAUTHORIZED", "Требуется войти в систему");
    if (e?.status === 403 || e?.status === 404) return presenceFail(503, "PRESENCE_ERROR", "Таблица presence_online недоступна под JWT/RLS");
    return presenceFail(500, "PRESENCE_ERROR", "Не удалось обновить статус присутствия");
  }
}
export async function listSupabaseAdminPresence(request, env, withinSec = 180, fetcher = fetch) {
  const c = await presenceClient(request, env, fetcher); if (!c.ok) return c;
  const roles = await rolesFor(c.rows, c.identity.id);
  if (!roles.some((r) => ["admin", "moderator", "teacher"].includes(r))) return presenceFail(403, "FORBIDDEN", "Недостаточно прав");
  const within = Math.max(60, Math.min(Number(withinSec) || 180, 900));
  const cutoff = new Date(Date.now() - within * 1000).toISOString();
  try {
    const rows = await c.rows("presence_online", { select: "user_id,name,role,region,country,geo_source,last_seen", last_seen: "gte." + cutoff, order: "last_seen.desc", limit: "500" });
    const now = Date.now();
    const items = rows.map((r) => { const seen = Date.parse(String(r.last_seen || "")) || 0; return { ...r, seconds_ago: seen ? Math.max(0, Math.floor((now - seen) / 1000)) : null, online: true }; });
    return { ok: true, data: { items, count: items.length, within_sec: within } };
  } catch (e) {
    if (e?.status === 401) return presenceFail(401, "UNAUTHORIZED", "Требуется войти в систему");
    if (e?.status === 403) return presenceFail(403, "FORBIDDEN", "Недостаточно прав");
    return presenceFail(500, "PRESENCE_ERROR", "Не удалось обновить статус присутствия");
  }
}


export async function createSupabaseHomework(request, env, input, fetcher = fetch) {
  const c = await client(request, env, fetcher);
  if (!c.ok) return c;
  const uid = c.identity.id;
  const body = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const title = String(body.title || "").trim();
  const description = body.description == null ? null : String(body.description).trim();
  const groupId = String(body.group_id || "").trim();
  const scope = String(body.scope || (groupId ? "group" : "personal")).trim().toLowerCase();
  const isPersonal = scope === "personal";
  const subjectId = String(body.subject_id || "").trim();
  const dueDate = String(body.due_date || "").trim();
  const scheduleEntryId = String(body.schedule_entry_id || "").trim();
  if (body.attachment_file_ids != null && !Array.isArray(body.attachment_file_ids)) {
    return fail(422, "VALIDATION_ERROR", "attachment_file_ids должен быть массивом");
  }
  const attachments = [...new Set((Array.isArray(body.attachment_file_ids) ? body.attachment_file_ids : [])
    .map((value) => String(value || "").trim()).filter(Boolean))];

  if (!title) return fail(422, "VALIDATION_ERROR", "title is required");
  if (title.length > 240 || (description && description.length > 20000)) return fail(422, "VALIDATION_ERROR", "Заголовок или описание слишком длинные");
  if (!["group", "personal"].includes(scope)) return fail(422, "VALIDATION_ERROR", "scope должен быть group или personal");
  if (isPersonal && scheduleEntryId) return fail(422, "INVALID_LESSON_CONTEXT", "Личную задачу нельзя привязать к общему занятию расписания");
  if (!isPersonal && (!groupId || !uuid(groupId))) return fail(422, "VALIDATION_ERROR", "Для общего задания требуется корректный group_id");
  if (subjectId && !uuid(subjectId)) return fail(422, "VALIDATION_ERROR", "subject_id должен быть UUID");
  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return fail(422, "VALIDATION_ERROR", "due_date должен иметь формат YYYY-MM-DD");
  if (scheduleEntryId && !uuid(scheduleEntryId)) return fail(422, "VALIDATION_ERROR", "schedule_entry_id должен быть UUID");
  if (attachments.length > 12) return fail(422, "VALIDATION_ERROR", "Можно прикрепить не более 12 файлов");
  if (attachments.some((id) => !uuid(id))) return fail(422, "VALIDATION_ERROR", "Каждый attachment_file_id должен быть UUID");

  let membership = null;
  if (!isPersonal) {
    try {
      const memberships = await c.rows("group_memberships", {
        select: "group_id,role_in_group,is_active",
        user_id: "eq." + uid,
        group_id: "eq." + groupId,
        is_active: "eq.true",
        limit: "1",
      });
      membership = memberships[0] || null;
    } catch (error) {
      if (error?.status === 401) return fail(401, "UNAUTHORIZED", "Требуется войти в систему");
      if (error?.status === 403) return fail(403, "FORBIDDEN", "Нет доступа к указанной учебной группе");
      return fail(503, "DB_UNAVAILABLE", "Не удалось проверить учебную группу");
    }
    if (!membership) return fail(403, "FORBIDDEN", "Нет доступа к указанной учебной группе");
  }

  try {
    let dueAt = String(body.due_at || "").trim();
    if (!dueAt && dueDate) dueAt = dueDate + "T23:59:00";
    if (dueAt && !Number.isFinite(Date.parse(dueAt))) return fail(422, "VALIDATION_ERROR", "due_at имеет неверный формат");

    if (scheduleEntryId) {
      const entries = await c.rows("schedule_entries", {
        select: "id,date,subject_id,schedule_id,schedules!inner(id,group_id,is_active)",
        id: "eq." + scheduleEntryId,
        limit: "1",
      });
      const entry = entries[0];
      const schedule = rel(entry?.schedules);
      if (!entry || !schedule || schedule.is_active === false || String(schedule.group_id) !== groupId) {
        return fail(422, "INVALID_LESSON_CONTEXT", "Занятие не найдено в активном расписании выбранной группы");
      }
      if (subjectId && entry.subject_id && String(entry.subject_id) !== subjectId) {
        return fail(422, "INVALID_LESSON_CONTEXT", "Предмет не совпадает с выбранным занятием");
      }
    }

    const row = {
      title,
      description,
      subject_id: subjectId || null,
      group_id: isPersonal ? null : groupId,
      schedule_entry_id: scheduleEntryId || null,
      due_date: dueDate || null,
      due_at: dueAt || null,
      created_by: uid,
      created_by_role: isPersonal
        ? "student"
        : String(membership?.role_in_group || "").toLowerCase() === "starosta" ? "starosta" : "student",
    };

    if (attachments.length) {
      const files = await c.rows("files", {
        select: "id,original_name,mime_type,size_bytes,group_id,uploaded_by,status",
        id: "in.(" + attachments.join(",") + ")",
        status: "eq.active",
        uploaded_by: "eq." + uid,
        limit: String(attachments.length),
      });
      if (files.length !== attachments.length) {
        return fail(403, "ATTACHMENT_NOT_ACCESSIBLE", "Один или несколько файлов недоступны или загружены другим пользователем");
      }
      if (files.some((file) => file.group_id && (isPersonal || String(file.group_id) !== groupId))) {
        return fail(403, "ATTACHMENT_GROUP_MISMATCH", "Вложение относится к другой учебной группе");
      }

      const created = await c.rpc("create_homework_with_attachments", {
        p_homework: row,
        p_attachment_file_ids: attachments,
      });
      if (!created?.homework?.id) return fail(503, "DB_UNAVAILABLE", "Задание с вложениями не было сохранено");
      return {
        ok: true,
        status: 201,
        data: {
          homework: created.homework,
          attachments: Array.isArray(created.attachments) ? created.attachments : [],
        },
      };
    }

    const saved = await c.rows("homeworks", { select: "*" }, {
      method: "POST",
      headers: { prefer: "return=representation" },
      body: JSON.stringify(row),
    });
    if (!saved[0]) return fail(503, "DB_UNAVAILABLE", "Задание не было сохранено");
    return { ok: true, status: 201, data: { homework: saved[0], attachments: [] } };
  } catch (error) {
    if (error?.status === 401) return fail(401, "UNAUTHORIZED", "Требуется войти в систему");
    if (error?.status === 403) return fail(403, "FORBIDDEN", "Недостаточно прав для создания задания");
    if (error?.status === 400 || error?.status === 422) return fail(422, "VALIDATION_ERROR", "База данных отклонила параметры задания");
    return fail(503, "DB_UNAVAILABLE", "Не удалось сохранить задание");
  }
}

export async function submitSupabaseHomework(request, env, homeworkId, input, fetcher = fetch) {
  const c = await client(request, env, fetcher);
  if (!c.ok) return c;
  const uid = c.identity.id;
  if (!uuid(homeworkId)) return fail(422, "VALIDATION_ERROR", "Некорректный id задания");
  const body = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const textAnswer = body.text_answer == null ? null : String(body.text_answer);
  const fileId = body.file_id == null || String(body.file_id).trim() === "" ? null : String(body.file_id).trim();
  if (textAnswer && textAnswer.length > 30000) return fail(422, "VALIDATION_ERROR", "Текст ответа слишком длинный");
  if (!textAnswer?.trim() && !fileId) return fail(422, "VALIDATION_ERROR", "Добавьте текст ответа или файл");

  try {
    const homeworkRows = await c.rows("homeworks", {
      select: "id,group_id,created_by,subject_id,title,status,due_date",
      id: "eq." + homeworkId,
      limit: "1",
    });
    const homework = homeworkRows[0];
    if (!homework) return fail(403, "HOMEWORK_NOT_ACCESSIBLE", "Задание недоступно в вашем учебном контексте");

    if (homework.group_id) {
      const memberships = await c.rows("group_memberships", {
        select: "group_id",
        user_id: "eq." + uid,
        group_id: "eq." + String(homework.group_id),
        is_active: "eq.true",
        limit: "1",
      });
      if (!memberships.length) return fail(403, "FORBIDDEN", "Вы не состоите в группе, для которой выдано задание");
    } else if (String(homework.created_by || "") !== uid) {
      return fail(403, "FORBIDDEN", "Личное задание доступно только создавшему его пользователю");
    }

    if (fileId) {
      if (!uuid(fileId)) return fail(422, "VALIDATION_ERROR", "file_id должен быть UUID");
      const files = await c.rows("files", {
        select: "id,uploaded_by,group_id,visibility,status",
        id: "eq." + fileId,
        limit: "1",
      });
      const file = files[0];
      if (!file || String(file.status || "").toLowerCase() !== "active") {
        return fail(403, "FORBIDDEN", "Файл недоступен для отправки этого задания");
      }
      const isOwner = String(file.uploaded_by || "") === uid;
      const sameGroup = homework.group_id && String(file.group_id || "") === String(homework.group_id);
      const isPublic = String(file.visibility || "").toLowerCase() === "public";
      if (!isOwner && !sameGroup && !isPublic) return fail(403, "FORBIDDEN", "Файл принадлежит другому учебному контексту");
    }

    const existingRows = await c.rows("homework_submissions", {
      select: "id,status,grade,teacher_comment,submitted_at",
      homework_id: "eq." + homeworkId,
      user_id: "eq." + uid,
      limit: "1",
    });
    const existing = existingRows[0];
    if (existing && ["submitted", "graded"].includes(String(existing.status || "").toLowerCase())) {
      return fail(409, "SUBMISSION_LOCKED", "Работа уже сдана и ожидает проверки");
    }
    const now = new Date().toISOString();
    const patch = {
      homework_id: homeworkId,
      user_id: uid,
      text_answer: textAnswer,
      file_id: fileId,
      status: "submitted",
      submitted_at: now,
      updated_at: now,
    };
    let saved;
    if (existing?.id) {
      saved = await c.rows("homework_submissions", { id: "eq." + String(existing.id), user_id: "eq." + uid, select: "*" }, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
    } else {
      saved = await c.rows("homework_submissions", { select: "*" }, {
        method: "POST",
        body: JSON.stringify(patch),
      });
    }
    if (!saved[0]) return fail(503, "DB_UNAVAILABLE", "Не удалось сохранить ответ на задание");

    // Progress is a separate optional projection; the authoritative submission is
    // already saved. RLS still restricts the progress row to this user.
    try {
      await c.rows("homework_progress", {
        on_conflict: "homework_id,user_id",
        select: "*",
      }, {
        method: "POST",
        headers: { prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify({
          homework_id: homeworkId, user_id: uid, completed: true, answer_text: textAnswer,
          file_id: fileId, submitted_at: now,
        }),
      });
    } catch {}
    return { ok: true, status: 201, data: { submission: saved[0] } };
  } catch (error) {
    if (error?.status === 401) return fail(401, "UNAUTHORIZED", "Требуется войти в систему");
    if (error?.status === 403) return fail(403, "FORBIDDEN", "Недостаточно прав для отправки задания");
    if (error?.status === 400 || error?.status === 422) return fail(422, "VALIDATION_ERROR", "База данных отклонила ответ на задание");
    return fail(503, "DB_UNAVAILABLE", "Не удалось отправить задание. Попробуйте позже");
  }
}


function parsePreparationIds(value) {
  if (Array.isArray(value)) return value.map(String).filter(uuid);
  if (typeof value !== "string") return [];
  const raw = value.trim();
  if (!raw || raw === "{}") return [];
  if (raw.startsWith("[")) { try { const data = JSON.parse(raw); return Array.isArray(data) ? data.map(String).filter(uuid) : []; } catch {} }
  const inner = raw.startsWith("{") && raw.endsWith("}") ? raw.slice(1, -1) : raw;
  return inner ? inner.split(",").map((v) => v.trim().replace(/^"|"$/g, "")).filter(uuid) : [];
}
function parsePreparationJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === "object") return value;
  if (typeof value === "string") { try { return JSON.parse(value); } catch {} }
  return fallback;
}
function gradePreparationAnswer(snapshot, given) {
  const question = normalizeQuestion(snapshot);
  const now = new Date().toISOString();
  const base = {
    grading_source: "rule_engine",
    model: null,
    correct_keys: question.correct_keys,
    answer_display: question.answer_display,
    // Клиенту нужен режим проверки ДО ответа (подпись кнопки и панель
    // самопроверки). Это не эталон, а его форма — утечки правильного ответа нет.
    answer_kind: question.is_closed ? null : classifyOpenAnswer(question.answer),
  };
  if (question.is_closed) {
    const graded = gradeClosedAnswer(question, given);
    if (graded.is_correct === null) {
      return {
        ...base,
        is_correct: null,
        score: null,
        grading_status: "pending",
        confidence: null,
        feedback: question.answer
          ? "Эталон не удалось однозначно сопоставить с вариантами; вопрос требует ручной проверки."
          : "Для этого вопроса не заполнен эталон; он не считается ошибкой и требует ручной проверки.",
        graded_at: null,
      };
    }
    return {
      ...base,
      // У соответствий и прочих «нетривиальных» форм эталон разбирает именно
      // gradeClosedAnswer, а normalizeQuestion отдаёт пустой список. Без этой
      // подмены после проверки не показывался правильный ответ.
      correct_keys: Array.isArray(graded.correct_keys) && graded.correct_keys.length
        ? graded.correct_keys
        : base.correct_keys,
      is_correct: graded.is_correct,
      score: graded.is_correct ? 100 : 0,
      grading_status: "deterministic",
      confidence: 0.99,
      feedback: graded.is_correct
        ? "Ответ совпадает с эталоном."
        : "Ответ отличается от эталона; сравните его с правильным ответом после завершения теста.",
      graded_at: now,
    };
  }

  const answer = String(question.answer || "").trim();
  if (!answer) {
    return {
      ...base,
      is_correct: null,
      score: null,
      grading_status: "pending",
      confidence: null,
      feedback: "Для этого вопроса не заполнен эталон; он не считается ошибкой и требует ручной проверки.",
      graded_at: null,
    };
  }
  // Развёрнутый эталон (абзац) нельзя сравнить с пересказом построчно: раньше
  // верный ответ «своими словами» гарантированно получал «не засчитано».
  // Автоматического вердикта здесь нет — только эталон и подсказка по
  // терминам, решение принимает студент (самопроверка).
  if (classifyOpenAnswer(answer) === "extended") {
    const hint = assessExtendedAnswer(answer, given);
    return {
      ...base,
      is_correct: null,
      score: null,
      grading_status: "pending",
      grading_source: "self_check",
      confidence: null,
      feedback: "Развёрнутый ответ: автоматическое сравнение по тексту здесь не работает. Сверьте свой ответ с эталоном и отметьте результат сами.",
      key_terms: hint.key_terms,
      matched_terms: hint.matched_terms,
      missing_terms: hint.missing_terms,
      self_assessment: null,
      graded_at: null,
    };
  }
  // Короткий ответ (термин, формула) — проверяем детерминированно, но строже:
  // нормализация регистра/ё/пробелов/пунктуации и скобочные синонимы. Любой
  // пересказ остаётся неверным, поэтому авто-зачёт не «снижает порог».
  const correct = gradeShortOpenAnswer(answer, given);
  return {
    ...base,
    is_correct: correct,
    score: correct ? 100 : 0,
    grading_status: "deterministic",
    grading_source: "rule_engine",
    confidence: 0.99,
    feedback: correct
      ? "Ответ совпадает с эталоном."
      : "Ответ не совпадает с эталоном. Короткий ответ сравнивается точно, без синонимов.",
    graded_at: now,
  };
}
/**
 * Вердикт по ответу показывается сразу только в тренировке («Подготовка»),
 * где проверка обещана до сдачи. Решение/экзамен/контроль получают эталон и
 * is_correct после завершения попытки.
 */
function verdictRevealed(session) {
  // Сессии, созданные до появления experience, были подготовкой.
  return String(session?.experience || "prepare") === "prepare";
}

/**
 * B-109 / pack-284: вопрос без эталона не оценивается — SQL-финиш такие
 * вопросы не считает. Политика та же, что в воркере
 * (`workers/api/src/routes/tests/answer-status.ts`): без эталона — не только
 * `missing`, но и `self_check` (самопроверка без эталона). В контроле и
 * экзамене такой вопрос только тратит время студента, поэтому в выборку не
 * попадает; в решении и тренировке остаётся со своим статусом в пометке.
 */
const STRICT_EXPERIENCES = new Set(["control", "exam"]);
const NO_ANSWER_STATUSES = new Set(["missing", "self_check"]);
// SELF-CHECK-UI-MODE: коды и текст для строгого опыта, когда после отсева
// вопросов без эталона не осталось ни одного оцениваемого. Дублирует
// `workers/api/src/routes/tests/answer-status.ts` (NO_GRADABLE_QUESTIONS /
// SELF_CHECK_ONLY_MESSAGE), чтобы подготовка отвечала так же, как старт попытки.
const NO_GRADABLE_QUESTIONS = "NO_GRADABLE_QUESTIONS";
const SELF_CHECK_ONLY_MESSAGE = "Тест состоит только из вопросов-самопроверок — откройте его в режиме решения";

/** Нормализованный статус «без эталона» (`missing` / `self_check`) либо "". */
function noAnswerStatus(question) {
  const status = String(question?.answer_status || "").trim().toLowerCase();
  return NO_ANSWER_STATUSES.has(status) ? status : "";
}

/** Нейтральное подтверждение сохранения: ни вердикта, ни эталона. */
function savedOnlyGrading(questionId) {
  return {
    question_id: String(questionId),
    saved: true,
    feedback: "Ответ сохранён. Результат будет показан после завершения.",
  };
}

function publicPreparationQuestion(snapshot, completed) {
  const question = normalizeQuestion(snapshot);
  const options = publicOptions(question, completed);
  const out = {
    id: String(snapshot?.id || ""),
    body: question.text,
    text: question.text,
    options,
    type: question.type,
    subject_id: snapshot?.subject_id ?? null,
    module_id: snapshot?.module_id ?? null,
    topic_id: snapshot?.topic_id ?? null,
    module_name: snapshot?.module_name ?? null,
    topic_name: snapshot?.topic_name ?? null,
    topic_title: snapshot?.topic_title ?? snapshot?.topic_name ?? null,
    topic_order_index: snapshot?.topic_order_index ?? null,
    is_closed: question.is_closed,
    closed: question.is_closed,
    option_count: options.length,
    allow_multiple: question.allow_multiple,
    requires_order: question.order_indexes.length > 0,
    // Соответствие: правые части нужны до проверки — это условие задания.
    // У-519b: набор типов-соответствий берём из канона (matchRightsOf).
    match_rights: matchRightsOf(question),
    has_answer: Boolean(String(question.answer || "").trim()),
    // Режим проверки открытого ответа: `short` — автозачёт по нормализации,
    // `extended` — самопроверка. Это форма эталона, а не сам эталон.
    answer_kind: question.is_closed ? null : classifyOpenAnswer(question.answer),
  };
  if (completed) {
    out.answer = question.answer || null;
    out.answer_display = question.answer_display || null;
    out.correct_keys = question.correct_keys;
    out.answer_resolution = question.resolution;
  }
  // Официальное пояснение кафедры — всегда, когда есть (не раскрывает ключ).
  if (question.explanation) out.explanation = question.explanation;
  return out;
}
async function getPreparationSession(c, sessionId) {
  if (!uuid(sessionId)) return null;
  const rows = await c.rows("test_preparation_sessions", {
    select: "*", id: "eq." + sessionId, user_id: "eq." + c.identity.id, limit: "1",
  });
  return rows[0] || null;
}

/**
 * Полный проход по банку вопросов: count=all, а также синонимы count=0/count=full.
 * Возвращает "all" для полного прохода, число для выборки count=N и null, если
 * параметр не задан (тогда действует прежнее поведение режима).
 */
export function parseAttemptCount(value) {
  if (value == null) return null;
  const raw = String(value).trim().toLowerCase();
  if (!raw) return null;
  if (raw === "all" || raw === "full" || raw === "0" || raw === "*" || raw === "true") return "all";
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function isFullBankCount(value) {
  return parseAttemptCount(value) === "all";
}

/**
 * scope=bank — полный проход по всему опубликованному банку ПРЕДМЕТА теста,
 * а не по test_questions. Самый большой тест покрывает ~100 вопросов, поэтому
 * count=all без scope давал «срез теста», а не банк предмета.
 */
export function isBankScope(value) {
  return String(value ?? "").trim().toLowerCase() === "bank";
}

/**
 * Ключ сравнения ТЕКСТА вопроса для дедупликации полного банка: регистр, ё/е,
 * пробелы и пунктуация не делают вопрос новым. Применяется только в scope=bank
 * и только к строкам без рисунка.
 */
function bankTextKey(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^0-9a-zа-я]+/g, " ")
    .trim();
}

function bankMediaCount(row) {
  return Array.isArray(row?.media) ? row.media.length : 0;
}

function bankRowNewer(a, b) {
  const at = Date.parse(String(a?.created_at || ""));
  const bt = Date.parse(String(b?.created_at || ""));
  const av = Number.isFinite(at) ? at : Number.NEGATIVE_INFINITY;
  const bv = Number.isFinite(bt) ? bt : Number.NEGATIVE_INFINITY;
  if (av !== bv) return av > bv;
  return String(a?.id || "").localeCompare(String(b?.id || ""));
}

/**
 * Дедупликация полного банка предмета (scope=bank).
 *
 * Импорт методичек приносит один и тот же вопрос несколько раз: разные id,
 * одинаковый текст, отличаются числом подчёркиваний, регистром или точкой.
 * Выбрасываем такую копию, но ТОЛЬКО если у вопроса нет рисунка: в гистологии
 * десятки фото-вопросов имеют общий текст «Какой препарат изображён на
 * фотографии?» и различаются лишь картинкой — склейка по тексту выбросила бы
 * реальные задания.
 *
 * Приоритет остаётся у строки с media, затем у более новой (created_at, id).
 * Пустой текст не склеиваем: у него нет ключа сравнения.
 */
export function dedupeBankQuestions(rows) {
  const kept = [];
  const byText = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const key = bankTextKey(row?.text);
    if (!key) {
      kept.push(row);
      continue;
    }
    const media = bankMediaCount(row);
    const prev = byText.get(key);
    if (!prev) {
      byText.set(key, row);
      kept.push(row);
      continue;
    }
    const prevMedia = bankMediaCount(prev);
    // Два фото-вопроса с одинаковым текстом — разные картинки, оба нужны.
    if (media > 0 && prevMedia > 0) {
      kept.push(row);
      continue;
    }
    if (media > prevMedia) {
      const at = kept.indexOf(prev);
      if (at >= 0) kept[at] = row;
      byText.set(key, row);
      continue;
    }
    if (media < prevMedia) continue; // текстовый близнец фото-вопроса
    if (bankRowNewer(row, prev)) {
      const at = kept.indexOf(prev);
      if (at >= 0) kept[at] = row;
      byText.set(key, row);
    }
  }
  return kept;
}

function attemptTopicOrder(row) {
  const order = Number(row?.topic_order_index ?? row?.order_index);
  return Number.isFinite(order) ? order : Number.MAX_SAFE_INTEGER;
}
function attemptTopicTitle(row) {
  return String(row?.topic_title ?? row?.topic_name ?? "");
}
function attemptCreatedAt(row) {
  const at = Date.parse(String(row?.created_at || ""));
  return Number.isFinite(at) ? at : Number.MAX_SAFE_INTEGER;
}

/**
 * Детерминированный порядок попытки: тема по topics.order_index, затем по
 * названию темы, внутри темы — created_at и id. Один и тот же банк всегда даёт
 * один и тот же проход, поэтому «продолжить» не переставляет вопросы.
 */
export function compareAttemptQuestions(a, b) {
  const byTopicOrder = attemptTopicOrder(a) - attemptTopicOrder(b);
  if (byTopicOrder) return byTopicOrder;
  const byTopicTitle = attemptTopicTitle(a).localeCompare(attemptTopicTitle(b), "ru");
  if (byTopicTitle) return byTopicTitle;
  const byCreatedAt = attemptCreatedAt(a) - attemptCreatedAt(b);
  if (byCreatedAt) return byCreatedAt;
  return String(a?.id || "").localeCompare(String(b?.id || ""));
}

/** Убирает вопросы без id и повторные id, сохраняя исходный порядок. */
export function uniqueAttemptRows(rows) {
  const seen = new Set();
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = String(row?.id || "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ ...row, id });
  }
  return out;
}

/**
 * Чистый выбор вопросов попытки.
 * count === "all" — весь банк в детерминированном порядке (см. compareAttemptQuestions);
 * count = N — не больше N вопросов без дублей (по умолчанию случайная выборка,
 * options.shuffle === false сохраняет порядок банка, как в sequential);
 * count == null трактуется как "all".
 */
/**
 * У-795: перемешивание порядка вопросов для контрольного режима и экзамена.
 * Fisher–Yates на копии, чтобы не менять исходный массив; random можно
 * подменить в тестах.
 */
export function shuffleAttemptRows(rows, random = Math.random) {
  const shuffled = rows.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function selectAttemptQuestions(rows, count, options = {}) {
  const unique = uniqueAttemptRows(rows);
  if (count === "all" || count == null) return unique.slice().sort(compareAttemptQuestions);
  const limit = Math.max(0, Math.min(unique.length, Number.parseInt(String(count), 10) || 0));
  if (!limit) return [];
  if (options.shuffle === false) return unique.slice(0, limit);
  const random = typeof options.random === "function" ? options.random : Math.random;
  const shuffled = unique.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, limit);
}

/**
 * Группы вопросов по темам для клиента: [{topic_id, title, order_index, question_ids}].
 * Порядок групп — как в полном проходе (order_index, title), вопросы внутри группы —
 * от старого к новому. Клиент группирует без дополнительных запросов.
 */
export function groupAttemptQuestions(rows) {
  const groups = [];
  const byTopic = new Map();
  for (const row of uniqueAttemptRows(rows).slice().sort(compareAttemptQuestions)) {
    const topicId = row.topic_id ? String(row.topic_id) : "";
    const key = topicId || "__no_topic__";
    if (!byTopic.has(key)) {
      byTopic.set(key, groups.length);
      groups.push({
        topic_id: topicId || null,
        title: attemptTopicTitle(row) || "Без темы",
        order_index: Number.isFinite(Number(row.topic_order_index)) ? Number(row.topic_order_index) : null,
        question_ids: [],
      });
    }
    groups[byTopic.get(key)].question_ids.push(row.id);
  }
  return groups;
}

/**
 * Читает таблицу страницами: PostgREST отдаёт максимум 1000 строк за запрос
 * (db-max-rows), поэтому хвост большего банка надо дочитывать offset-ом.
 */
export async function fetchAllRowsPaged(fetchPage, pageSize = 1000, maxRows = 20000) {
  const size = Math.max(1, Math.min(1000, Number(pageSize) || 1000));
  const cap = Math.max(size, Number(maxRows) || 20000);
  const out = [];
  for (let offset = 0; offset < cap; offset += size) {
    const page = await fetchPage({ limit: size, offset });
    if (!Array.isArray(page) || !page.length) break;
    out.push(...page);
    if (page.length < size) break;
  }
  return out;
}

async function rowsAll(c, table, params = {}, options = {}) {
  return fetchAllRowsPaged(
    ({ limit, offset }) => c.rows(table, { ...params, limit: String(limit), offset: String(offset) }, options.service ? { service: true } : {}),
    options.pageSize,
    options.maxRows,
  );
}

// id:in.(...) — длинный список не влезает в URL, поэтому режем на чанки и
// каждую часть дочитываем страницами.
async function rowsByIds(c, table, ids, params = {}, options = {}) {
  const chunkSize = Math.max(1, Number(options.chunkSize) || 100);
  const out = [];
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize).map(String).filter(uuid);
    if (!chunk.length) continue;
    const part = await rowsAll(c, table, { ...params, id: "in.(" + chunk.join(",") + ")" }, options);
    out.push(...part);
  }
  return out;
}

/**
 * Id вопросов из набора, где последний ответ студента неверен (У-818).
 *
 * Строки приходят по убыванию `answered_at`, поэтому первая встреченная строка
 * по вопросу — самая свежая: повторный ответ с верным результатом снимает
 * вопрос с повтора, и это правильно.
 */
export function wrongQuestionIds(rows, allowedIds) {
  const allowed = new Set((allowedIds || []).map(String));
  const latest = new Map();
  for (const row of rows || []) {
    const id = String(row?.question_id || "");
    if (!id || latest.has(id)) continue;
    latest.set(id, row?.is_correct);
  }
  const wrong = new Set();
  for (const [id, isCorrect] of latest) {
    if (isCorrect === false && allowed.has(id)) wrong.add(id);
  }
  return wrong;
}

export async function startSupabasePreparation(request, env, testId, input = {}, fetcher = fetch) {
  const c = await client(request, env, fetcher);
  if (!c.ok) return c;
  if (!uuid(testId)) return fail(422, "VALIDATION_ERROR", "Некорректный id теста");
  const body = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const requestedMode = String(body.mode || "full");
  // B-109: режим нужен до выборки вопросов — от него зависит, попадут ли в
  // попытку позиции без эталона. `solve` — клиентское имя режима «Решение».
  const requestedExperience = ["prepare", "solve", "exam", "control"].includes(String(body.experience))
    ? String(body.experience)
    : "prepare";
  // count=all (он же count=0 / count=full / question_limit=all): полный проход по
  // всем опубликованным вопросам банка без случайной выборки и без обрезки до 30.
  const requestedCount = parseAttemptCount(body.count);
  // scope=bank — «весь банк предмета»: вопросы берутся по subject_id теста, а не
  // по его test_questions, поэтому полный проход не упирается в самый большой тест.
  const bankScope = isBankScope(body.scope);
  const fullBank = bankScope || requestedCount === "all" || isFullBankCount(body.question_limit) || requestedMode === "all";
  const mode = requestedMode === "sequential" ? "sequential" : (requestedMode === "count" || fullBank) ? "count" : "full";
  // count=N (в т.ч. в поле count, а не только question_limit) — прежняя выборка.
  const requestedLimit = requestedCount != null && requestedCount !== "all" ? requestedCount : body.question_limit;
  const questionLimit = fullBank ? null : mode === "count" ? Math.max(1, Math.min(200, Number.parseInt(String(requestedLimit ?? 10), 10) || 10)) : null;
  try {
    // Архивный тест не стартует подготовку, даже если публикация не снята
    // (teacher/tests.ts при архивации is_published не трогает) — pack-315.
    const tests = await c.rows("tests", { select: "id,title,subject_id,module_id,topic_id,is_published", id: "eq." + testId, is_published: "eq.true", archived_at: "is.null", limit: "1" });
    if (!tests[0]) return fail(404, "NOT_FOUND", "Тест не найден или не опубликован");
    const groupResult = await groupFor(c.rows, c.identity.id, String(body.group_id || ""));
    if (!groupResult.ok) return groupResult;
    const groupId = groupResult.group.group_id;
    // scope=bank: ВСЕ опубликованные вопросы предмета теста, без привязки к
    // test_questions (74 вопроса химии живут только в неопубликованных тестах).
    // Дедупликация текста — тоже только здесь: в обычном срезе склейка по тексту
    // выбросила бы фото-вопросы гистологии с одинаковой формулировкой.
    let ids = [];
    if (bankScope) {
      const subjectId = String(tests[0]?.subject_id || "");
      if (uuid(subjectId)) {
        const bankRows = await rowsAll(c, "questions", {
          select: "id,subject_id,module_id,topic_id,type,text,answer,options,explanation,created_at,media",
          subject_id: "eq." + subjectId,
          is_published: "eq.true",
          archived_at: "is.null",
          order: "created_at.asc,id.asc",
        }, { service: true });
        // Собирательный тест контрольной: body.topics = ["1.1","1.2", …] или id тем.
        // Ключ темы — начало названия ("1.1 · Классификация…"), поэтому ищем по
        // префиксу, а не по точному совпадению: названия тем в банке меняются.
        const requestedTopics = Array.isArray(body.topics)
          ? body.topics.map((value) => String(value || "").trim()).filter(Boolean)
          : [];
        let topicRows = bankRows;
        if (requestedTopics.length) {
          const moduleId = String(tests[0]?.module_id || "");
          const topics = await rowsAll(c, "topics", uuid(moduleId)
            ? { select: "id,title", module_id: "eq." + moduleId }
            : { select: "id,title" });
          const wanted = new Set(topics
            .filter((row) => requestedTopics.some((key) => String(row.id) === key
              || String(row.title || "").startsWith(key + " ")
              || String(row.title || "").startsWith(key + "\u00a0")
              || String(row.title || "").startsWith(key + "·")))
            .map((row) => String(row.id)));
          if (wanted.size) topicRows = bankRows.filter((row) => wanted.has(String(row.topic_id || "")));
        }
        ids = [...new Set(dedupeBankQuestions(topicRows).map((row) => String(row.id || "")).filter(uuid))];
      }
      // У теста нет subject_id — банк предмета не определить, работаем как раньше
      // (test_questions / тема / модуль), чтобы проход не падал.
    }
    if (!ids.length) {
      const links = await rowsAll(c, "test_questions", { select: "question_id,order_index", test_id: "eq." + testId, order: "order_index.asc,question_id.asc" });
      ids = [...new Set(links.map((row) => String(row.question_id || "")).filter(uuid))];
      // Банки из методичек часто созданы без строк в test_questions. Тогда берём
      // опубликованные вопросы темы теста, затем — его раздела, чтобы набор по
      // каждой теме реально запускался, а не отвечал «в тесте нет вопросов».
      if (!ids.length) {
        const test = tests[0];
        const scope = [
          { column: "topic_id", value: test?.topic_id },
          { column: "module_id", value: test?.module_id },
        ];
        for (const { column, value } of scope) {
          if (!uuid(value)) continue;
          const rows = await rowsAll(c, "questions", { select: "id", [column]: "eq." + String(value), is_published: "eq.true", archived_at: "is.null", order: "created_at.asc,id.asc" });
          ids = [...new Set(rows.map((row) => String(row.id || "")).filter(uuid))];
          if (ids.length) break;
        }
      }
    }
    // Прохождение по разделу/подразделу: позиции 1-based в порядке банка.
    // Режем ДО перемешивания, иначе «вопросы 1–20» станут случайными.
    // В scope=bank позиции считаются уже после сортировки по темам, поэтому
    // диапазон здесь не применяем.
    const rangeFrom = Number.parseInt(String(body.from ?? ""), 10);
    const rangeTo = Number.parseInt(String(body.to ?? ""), 10);
    if (!bankScope && Number.isFinite(rangeFrom) && Number.isFinite(rangeTo) && rangeFrom >= 1 && rangeTo >= rangeFrom) {
      // Позиции «вопросы from–to» считаем только по живому банку: архивные и
      // неопубликованные строки test_questions не должны занимать места в срезе,
      // иначе студент получает меньше вопросов, чем просил (pack-312).
      const liveRows = await rowsByIds(c, "questions", ids, { select: "id", is_published: "eq.true", archived_at: "is.null" });
      const liveSet = new Set(liveRows.map((row) => String(row.id || "")));
      ids = ids.filter((id) => liveSet.has(id)).slice(rangeFrom - 1, rangeTo);
    }
    if (!ids.length) return fail(422, "NO_QUESTIONS", "В тесте нет опубликованных вопросов");
    // У-818: «только мои ошибки» — набор ограничиваем вопросами, где мой
    // последний вердикт неверен. Источник тот же, что у bank-progress
    // (test_preparation_results): повторный ответ обновляет вердикт, поэтому
    // «моя ошибка» — это последний ответ, а не любая неудача в истории.
    if (String(body.only || "") === "wrong") {
      const verdictRows = await rowsAll(c, "test_preparation_results", {
        select: "question_id,is_correct,answered_at",
        test_id: "eq." + testId,
        user_id: "eq." + String(c.identity.id),
        answered_at: "not.is.null",
        order: "answered_at.desc",
        limit: "5000",
      });
      const wrong = wrongQuestionIds(verdictRows, ids);
      ids = ids.filter((id) => wrong.has(id));
      if (!ids.length) return fail(422, "NO_MISTAKES", "В этом банке у вас нет ошибок — повторять нечего");
    }
    // Вопросы читаем чанками по id: у большого банка in.(...) не влезает в URL,
    // а одна страница PostgREST ограничена 1000 строками (db-max-rows).
    const questions = await rowsByIds(c, "questions", ids, { select: "id,subject_id,module_id,topic_id,type,text,answer,options,explanation,created_at,answer_status", is_published: "eq.true", archived_at: "is.null", order: "created_at.asc,id.asc" }, { service: true });
    const questionById = new Map(questions.map((q) => [String(q.id), q]));
    if (!questionById.size) return fail(422, "NO_QUESTIONS", "В тесте нет доступных опубликованных вопросов");
    const moduleIds = [...new Set(questions.map((q) => String(q.module_id || "")).filter(uuid))];
    const topicIds = [...new Set(questions.map((q) => String(q.topic_id || "")).filter(uuid))];
    const [modules, topics] = await Promise.all([
      moduleIds.length ? rowsByIds(c, "modules", moduleIds, { select: "id,title", order: "title.asc" }) : [],
      topicIds.length ? rowsByIds(c, "topics", topicIds, { select: "id,title,order_index", order: "order_index.asc,title.asc" }) : [],
    ]);
    const moduleNames = new Map(modules.map((row) => [String(row.id), row.title]));
    const topicMeta = new Map(topics.map((row) => [String(row.id), row]));
    // Порядок попытки: count=all — детерминированно по темам (order_index, title,
    // затем created_at, id); count=N — прежняя случайная выборка без дублей;
    // sequential — порядок банка из test_questions.
    const candidates = ids.filter((id) => questionById.has(id)).map((id) => {
      const q = questionById.get(id);
      const meta = topicMeta.get(String(q.topic_id || ""));
      return {
        id,
        topic_id: q.topic_id ?? null,
        topic_title: meta?.title ?? null,
        topic_order_index: meta?.order_index ?? null,
        created_at: q.created_at ?? null,
      };
    });
    const selected = fullBank
      ? selectAttemptQuestions(candidates, "all")
      : mode === "sequential"
        ? selectAttemptQuestions(candidates, candidates.length, { shuffle: false })
        : selectAttemptQuestions(candidates, Math.min(candidates.length, questionLimit ?? candidates.length));
    // B-109 / pack-284: позиция без эталона (`missing` или `self_check`) не
    // оценивается, поэтому в контроле и экзамене она не попадает ни в снимок,
    // ни в groups, ни в total_questions.
    const strictMode = STRICT_EXPERIENCES.has(requestedExperience);
    const usable = strictMode ? selected.filter((row) => !noAnswerStatus(questionById.get(row.id))) : selected;
    if (!usable.length) {
      // SELF-CHECK-UI-MODE: в контроле/экзамене отсев вопросов без эталона
      // (`self_check`/`missing`) оставил пустую выборку — это тест из одних
      // самопроверок. Отвечаем кодом и текстом воркера (NO_GRADABLE_QUESTIONS),
      // а не «в тесте нет вопросов с эталоном»: студенту ясно, что делать.
      if (strictMode && selected.length > 0) {
        return fail(422, NO_GRADABLE_QUESTIONS, SELF_CHECK_ONLY_MESSAGE);
      }
      return fail(422, "NO_QUESTIONS", strictMode
        ? "В тесте нет вопросов с эталоном"
        : "В тесте нет доступных опубликованных вопросов");
    }
    // У-795: в контрольном режиме и на экзамене порядок вопросов случайный даже
    // при count=all — иначе подсказка из прошлой попытки или сосед по парте
    // воспроизводят ту же последовательность. Явный sequential — выбор порядка
    // банка самим студентом, его не ломаем. Варианты перемешиваются всегда
    // (shuffleQuestionOptions ниже, в снимке).
    const ordered = strictMode && mode !== "sequential" ? shuffleAttemptRows(usable) : usable;
    ids = ordered.map((row) => row.id);
    // Группировка по темам для клиента: без неё фронту пришлось бы тянуть topics.
    const groups = groupAttemptQuestions(ordered);
    const snapshot = ids.map((id) => {
      const q = questionById.get(id);
      // Снимок хранит уже нормализованные варианты: у них есть key/label/correct.
      // Благодаря этому старые сессии и новые одинаково понимают ответ «2», «В»
      // и читаемый эталон «Верный ответ: 2) …».
      // shuffleQuestionOptions перемешивает варианты в самом снимке: порядок
      // фиксирован на попытку (сервинг и грейдинг читают один и тот же снимок),
      // а у каждого нового запуска он свой — даже если составитель не перемешал.
      const normalized = shuffleQuestionOptions(normalizeQuestion({
        type: q.type ?? "open",
        text: q.text ?? "",
        answer: q.answer ?? null,
        options: parsePreparationJson(q.options, []),
        explanation: q.explanation ?? null,
      }, { extractTextOptions: true }));
      return {
        id,
        subject_id: q.subject_id ?? null,
        module_id: q.module_id ?? null,
        topic_id: q.topic_id ?? null,
        type: q.type ?? "open",
        text: normalized.text,
        answer: q.answer ?? null,
        options: normalized.options,
        is_closed: normalized.is_closed,
        answer_display: normalized.answer_display,
        explanation: normalized.explanation ?? null,
        answer_resolution: normalized.resolution,
        order_indexes: normalized.order_indexes,
        module_name: moduleNames.get(String(q.module_id || "")) ?? null,
        topic_name: topicMeta.get(String(q.topic_id || ""))?.title ?? null,
        topic_title: topicMeta.get(String(q.topic_id || ""))?.title ?? null,
        topic_order_index: topicMeta.get(String(q.topic_id || ""))?.order_index ?? null,
        created_at: q.created_at ?? null,
        // B-109 / pack-284: пометка едет в снимке — иначе режим решения не смог
        // бы отличить вопрос без эталона от обычного после сохранения сессии.
        // Свой статус сохраняем: `missing` остаётся `missing`, `self_check` —
        // `self_check`, остальные значения — как пришли из БД.
        answer_status: noAnswerStatus(q) || (q.answer_status ?? null),
      };
    });
    // Берём не только in_progress, но и abandoned: abandoned появлялась при старте
    // с другим режимом, и ответы студента в ней целы. Без этого прогресс «слетал»
    // при заходе по другой ссылке, с другого устройства или после перезагрузки.
    const existingRows = await c.rows("test_preparation_sessions", { select: "*", user_id: "eq." + c.identity.id,
      test_id: "eq." + testId, status: "in.(in_progress,abandoned)", order: "started_at.desc.nullslast", limit: "5" });
    const existing = existingRows[0];
    if (existing && existing.group_id && String(existing.group_id) !== groupId) return fail(409, "CONTEXT_CHANGED", "Сессия подготовки относится к другой учебной группе");
    // Продолжаем только сессию с реальным прогрессом. Если студент не ответил
    // ни на один вопрос, каждый запуск создаёт новый снимок — с другим
    // порядком вопросов и перемешанными вариантами (shuffleQuestionOptions).
    // Иначе повторный заход на тот же тест выглядел как «рандомизация не работает».
    //
    // Режим/режим-проверки НЕ сравниваем: студент возвращается по другой ссылке
    // (из хаба с mode=prepare вместо sequential), с другого устройства или после
    // перезагрузки — раньше это закрывало сессию и удаляло ответы. Возвращаем
    // сохранённые mode/experience, клиент переключается на них сам.
    let resumeRow = null;
    if (existingRows.length) {
      const idsList = existingRows.map((row) => String(row.id)).join(",");
      let results = [];
      try {
        results = await c.rows("test_preparation_results", { select: "session_id", session_id: "in.(" + idsList + ")", limit: "1000" });
      } catch { results = []; }
      const withProgress = new Set(results.map((row) => String(row.session_id || "")));
      resumeRow = existingRows.find((row) => Number(row.current_index) > 0 || withProgress.has(String(row.id))) || null;
    }
    // Полный проход не «продолжает» старую выборку: иначе студент, запросив
    // count=all, снова получал бы сохранённые 30 вопросов.
    if (resumeRow && fullBank) {
      const resumedIds = parsePreparationIds(resumeRow.question_ids);
      const sameLength = resumedIds.length === ids.length;
      // scope=bank: одинаковый размер ещё не значит тот же набор — тест и банк
      // предмета могут дать по 90 вопросов. Сверяем состав, иначе студент
      // получил бы сохранённую выборку теста вместо банка предмета.
      const current = new Set(ids);
      const sameSet = sameLength && resumedIds.every((id) => current.has(id));
      const sameQuestions = bankScope ? sameSet : sameLength;
      if (resumeRow.question_limit != null || !sameQuestions) resumeRow = null;
    }
    // B-023: режим возвращённой сессии не подменяем молча.
    // Если студент просит другой experience (подготовка → контроль), сервер
    // раньше отдавал 200 с чужой сессией, и клиент считал, что открыл контрольный
    // режим. Теперь явный 409: можно завершить старую сессию или повторить запрос
    // с switch_experience: true — тогда прогресс осознанно закрывается.
    // (requestedExperience посчитан выше: от него зависит выборка вопросов, B-109.)
    if (resumeRow && String(resumeRow.experience || "prepare") !== requestedExperience) {
      if (body.switch_experience === true) {
        try {
          await c.rows("test_preparation_sessions", { id: "eq." + String(resumeRow.id), user_id: "eq." + c.identity.id },
            { method: "PATCH", body: JSON.stringify({ status: "abandoned", last_saved_at: new Date().toISOString() }) });
        } catch {}
        resumeRow = null;
      } else if (body.resume_existing === true) {
        // Клиент явно согласился продолжить сохранённую сессию: отдаём её как есть
        // и говорим, какой в ней режим — интерфейс переключится сам.
        if (String(resumeRow.status) !== "in_progress") {
          try {
            await c.rows("test_preparation_sessions", { id: "eq." + String(resumeRow.id), user_id: "eq." + c.identity.id },
              { method: "PATCH", body: JSON.stringify({ status: "in_progress", last_saved_at: new Date().toISOString() }) });
          } catch {}
          resumeRow.status = "in_progress";
        }
        const safeAdopted = { ...resumeRow, question_ids: parsePreparationIds(resumeRow.question_ids) };
        delete safeAdopted.question_snapshot;
        return { ok: true, data: { session: safeAdopted, resumed: true, adopted_experience: String(resumeRow.experience || "prepare") } };
      } else {
        return fail(409, "SESSION_MODE_CONFLICT",
          `У вас есть незавершённая сессия в режиме «${String(resumeRow.experience || "prepare")}». `
          + "Завершите её или продолжите — либо начните заново, чтобы переключить режим.",
          { session_id: String(resumeRow.id), experience: String(resumeRow.experience || "prepare") });
      }
    }
    if (resumeRow) {
      // Возрождаем abandoned → in_progress (закрыв другой in_progress, если он есть):
      // иначе уникальный ключ (user_id, test_id, status) не даст продолжать.
      if (String(resumeRow.status) !== "in_progress") {
        for (const row of existingRows.filter((item) => String(item.status) === "in_progress")) {
          try {
            await c.rows("test_preparation_sessions", { id: "eq." + String(row.id), user_id: "eq." + c.identity.id },
              { method: "PATCH", body: JSON.stringify({ status: "abandoned", last_saved_at: new Date().toISOString() }) });
          } catch {}
        }
        try {
          await c.rows("test_preparation_sessions", { id: "eq." + String(resumeRow.id), user_id: "eq." + c.identity.id },
            { method: "PATCH", body: JSON.stringify({ status: "in_progress", last_saved_at: new Date().toISOString() }) });
        } catch {}
        resumeRow.status = "in_progress";
      }
      const safe = { ...resumeRow, question_ids: parsePreparationIds(resumeRow.question_ids) };
      delete safe.question_snapshot;
      return { ok: true, data: { session: safe, resumed: true } };
    }
    // Уникальный ключ (user_id, test_id, status) допускает лишь одну запись с каждым
    // статусом — старые in_progress/abandoned сессии этого теста удаляем вместе с их
    // результатами, иначе PATCH в abandoned и INSERT новой сессии падают с 23505.
    // Фильтр по id добавляем только когда есть что исключать: PostgREST не
    // принимает пустое значение и отвечает 400 вместо пустого списка.
    const staleParams = { select: "id", user_id: "eq." + c.identity.id,
      test_id: "eq." + testId, status: "in.(in_progress,abandoned)", limit: "100" };
    if (existing?.id) staleParams.id = "neq." + String(existing.id);
    const stale = await c.rows("test_preparation_sessions", staleParams);
    for (const row of stale) {
      try { await c.rows("test_preparation_results", { session_id: "eq." + String(row.id) }, { method: "DELETE" }); } catch {}
      try { await c.rows("test_preparation_sessions", { id: "eq." + String(row.id), user_id: "eq." + c.identity.id }, { method: "DELETE" }); } catch {}
    }
    if (existing?.id) await c.rows("test_preparation_sessions", { id: "eq." + String(existing.id), user_id: "eq." + c.identity.id }, {
      method: "PATCH", body: JSON.stringify({ status: "abandoned", last_saved_at: new Date().toISOString() }),
    });
    const now = new Date().toISOString();
    const created = await c.rows("test_preparation_sessions", { select: "*" }, { method: "POST", body: JSON.stringify({
      user_id: c.identity.id, test_id: testId, mode, question_limit: questionLimit, question_ids: ids,
      current_index: 0, status: "in_progress", started_at: now, last_saved_at: now, group_id: groupId, question_snapshot: snapshot,
      experience: requestedExperience,
    }) });
    if (!created[0]) return fail(503, "PREPARATION_ERROR", "Не удалось создать сессию подготовки");
    const safe = { ...created[0], question_ids: parsePreparationIds(created[0].question_ids) };
    delete safe.question_snapshot;
    return { ok: true, status: 201, data: { session: safe, question_ids: ids, groups, total_questions: ids.length } };
  } catch (error) {
    if (error?.status === 401) return fail(401, "UNAUTHORIZED", "Требуется войти в систему");
    if (error?.status === 403) return fail(403, "FORBIDDEN", "Недостаточно прав на этот тест");
    console.error("MEDBIOHIM_PREPARATION_START", JSON.stringify({
      code: error?.code || null, status: error?.status || null, table: error?.table || null, method: error?.method || null,
      message: String(error?.message || error).slice(0, 300),
    }));
    return fail(503, "PREPARATION_ERROR", "Подготовка к тесту временно недоступна");
  }
}

export async function getSupabasePreparation(request, env, sessionId, fetcher = fetch) {
  const c = await client(request, env, fetcher);
  if (!c.ok) return c;
  try {
    const session = await getPreparationSession(c, sessionId);
    if (!session) return fail(404, "NOT_FOUND", "Сессия подготовки не найдена");
    const testRows = await c.rows("tests", { select: "title", id: "eq." + String(session.test_id), limit: "1" });
    const ids = parsePreparationIds(session.question_ids);
    const snapshot = parsePreparationJson(session.question_snapshot, []);
    const byId = new Map((Array.isArray(snapshot) ? snapshot : []).filter((q) => q && q.id).map((q) => [String(q.id), q]));
    const answerRows = await rowsAll(c, "test_preparation_results", { select: "question_id,answer_text,grading_status,grading_source,grading_confidence,grading_feedback,grading_model,graded_at,is_correct,score,answered_at,answer_snapshot",
      session_id: "eq." + String(session.id), user_id: "eq." + c.identity.id, order: "answered_at.asc,question_id.asc" });
    const completed = String(session.status) === "completed";
    // B-005: до завершения попытки решение/экзамен/контроль не получают ни
    // вердикта, ни эталона — иначе ответ подбирается по is_correct. Тренировка
    // (`prepare`) работает как раньше и восстанавливает вердикт вместе с
    // ответом: без ключа клиент считал проверенный неверный ответ «без эталона».
    const verdictVisible = completed || verdictRevealed(session);
    const answers = answerRows.map((row) => {
      if (!verdictVisible) {
        // answer_snapshot — внутренняя копия вопроса с правильными вариантами;
        // клиенту для восстановления нужен только текст ответа.
        return {
          question_id: row.question_id,
          answer_text: row.answer_text ?? null,
          answered_at: row.answered_at ?? null,
        };
      }
      const snap = row.answer_snapshot && typeof row.answer_snapshot === "object" ? row.answer_snapshot : null;
      let answerDisplay = String(snap?.answer_display || "");
      let correctKeys = [];
      if (snap) {
        try {
          const normalized = normalizeQuestion(snap);
          answerDisplay = answerDisplay || String(normalized.answer_display || "");
          correctKeys = Array.isArray(normalized.correct_keys) ? normalized.correct_keys : [];
        } catch {}
      }
      return { ...row, answer_display: answerDisplay, correct_keys: correctKeys };
    });
    // Устный экзаменатор (страница /oral) сверяет ответ студента с эталоном
    // банка ДО ответа: по ?oral=1 отдаём answer_display своей сессии и в
    // незавершённом статусе (correct_keys по-прежнему не отдаём).
    let oral = false;
    try { oral = new URL(request.url).searchParams.get("oral") === "1"; } catch { oral = false; }
    // Группировка по темам без дополнительных запросов на клиенте: название и
    // порядок темы берём из topics (старые снимки хранят только topic_name).
    const snapshotRows = ids.map((id) => byId.get(id)).filter(Boolean);
    const topicIds = [...new Set(snapshotRows.map((q) => String(q.topic_id || "")).filter(uuid))];
    const topicRows = topicIds.length
      ? await rowsByIds(c, "topics", topicIds, { select: "id,title,order_index", order: "order_index.asc,title.asc" }, { chunkSize: 150 })
      : [];
    const topicMeta = new Map(topicRows.map((row) => [String(row.id), row]));
    const groupedRows = snapshotRows.map((q) => {
      const meta = topicMeta.get(String(q.topic_id || ""));
      return {
        id: String(q.id),
        topic_id: q.topic_id ?? null,
        topic_title: q.topic_title ?? q.topic_name ?? meta?.title ?? null,
        topic_order_index: q.topic_order_index ?? meta?.order_index ?? null,
        created_at: q.created_at ?? null,
      };
    });
    const groupedById = new Map(groupedRows.map((row) => [row.id, row]));
    const groups = groupAttemptQuestions(groupedRows);
    const questions = ids.map((id) => byId.get(id)).filter(Boolean).map((q) => {
      const pub = publicPreparationQuestion(q, completed);
      // B-109 / pack-284: вопрос без эталона не оценивается. В решении он
      // остаётся, но со своим статусом (`missing` — эталона нет, `self_check`
      // — самопроверка): интерфейс не обещает проверку такого ответа.
      const noAnswer = noAnswerStatus(q);
      if (noAnswer) pub.answer_status = noAnswer;
      const meta = groupedById.get(String(q.id));
      if (meta) {
        pub.topic_title = meta.topic_title;
        pub.topic_order_index = meta.topic_order_index;
      }
      // B-005: эталон устного тренажёра отдаём только в тренировке. `?oral=1` —
      // клиентский параметр: в контроле/экзамене/решении он открывал эталон до
      // сдачи (страница /oral всегда стартует сессию с experience=prepare).
      if (oral && !completed && verdictRevealed(session)) {
        const normalized = normalizeQuestion(q);
        pub.answer_display = normalized.answer_display || null;
      }
      return pub;
    });
    const safe = { ...session, question_ids: ids, test_title: testRows[0]?.title ?? null };
    delete safe.question_snapshot;
    return { ok: true, data: { session: safe, questions, answers, groups, total_questions: ids.length } };
  } catch (error) {
    if (error?.status === 401) return fail(401, "UNAUTHORIZED", "Требуется войти в систему");
    return fail(503, "PREPARATION_ERROR", "Подготовка к тесту временно недоступна");
  }
}

export async function saveSupabasePreparation(request, env, sessionId, input, fetcher = fetch, options = {}) {
  const c = await client(request, env, fetcher);
  if (!c.ok) return c;
  const body = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  try {
    const session = await getPreparationSession(c, sessionId);
    if (!session || String(session.status) !== "in_progress") return fail(404, "NOT_FOUND", "Активная сессия не найдена");
    const ids = parsePreparationIds(session.question_ids);
    const current = Math.max(0, Math.min(ids.length ? ids.length - 1 : 0, Number.parseInt(String(body.current_index ?? session.current_index ?? 0), 10) || 0));
    let grading = null;
    if (body.question_id != null) {
      const questionId = String(body.question_id);
      if (!uuid(questionId) || !ids.includes(questionId)) return fail(422, "QUESTION_NOT_IN_SESSION", "Вопрос не входит в эту сессию");
      const snapshot = parsePreparationJson(session.question_snapshot, []);
      const q = Array.isArray(snapshot) ? snapshot.find((item) => String(item?.id) === questionId) : null;
      if (!q) return fail(422, "QUESTION_NOT_IN_SESSION", "Вопрос не входит в эту сессию");
      const answerText = body.answer_text == null ? null : String(body.answer_text);
      let grade = gradePreparationAnswer(q, answerText);
      // Вторая ступень — ИИ, как в диагностикуме: правила сравнивают формулировки,
      // а смысл развёрнутого ответа проверяет модель. Подключается снаружи, чтобы
      // planner оставался без зависимости от Workers AI.
      const questionView = normalizeQuestion(q);
      const questionKind = questionView.is_closed ? "none" : classifyOpenAnswer(questionView.answer);
      if (
        typeof options.gradeOpen === "function" &&
        !questionView.is_closed &&
        // Развёрнутый ответ по умолчанию оценивает студент (самопроверка):
        // ИИ здесь подменял бы его выбор своим вердиктом.
        questionKind !== "extended" &&
        String(answerText || "").trim() &&
        grade.is_correct !== true
      ) {
        try {
          const ai = await options.gradeOpen({
            question: questionView.text,
            reference: questionView.answer,
            explanation: questionView.explanation,
            answer: String(answerText),
          });
          if (ai && typeof ai === "object") grade = { ...grade, ...ai };
        } catch {
          // ИИ недоступен — остаётся вердикт правил, ответ не считается ошибкой зря.
        }
      }
      // Самопроверка развёрнутого ответа: студент сравнил свой текст с
      // эталоном и нажал «Совпало по смыслу» / «Не совпало». Это его выбор, а
      // не автопроверка — источник и статус остаются self_check, чтобы разбор
      // и статистика не выдавали его за машинный вердикт.
      const selfVerdict = String(body.self_assessment || "").trim().toLowerCase();
      if (
        verdictRevealed(session) &&
        !questionView.is_closed &&
        questionKind === "extended" &&
        (selfVerdict === "matched" || selfVerdict === "not_matched") &&
        String(answerText || "").trim()
      ) {
        const matched = selfVerdict === "matched";
        grade = {
          ...grade,
          is_correct: matched,
          score: matched ? 100 : 0,
          grading_status: "manual",
          grading_source: "self_check",
          confidence: null,
          feedback: matched
            ? "Вы отметили, что ответ совпал по смыслу с эталоном (самопроверка)."
            : "Вы отметили, что ответ не совпал с эталоном (самопроверка).",
          self_assessment: selfVerdict,
          graded_at: new Date().toISOString(),
        };
      }
      const now = new Date().toISOString();
      const saved = await c.rows("test_preparation_results", { on_conflict: "session_id,question_id", select: "*" }, {
        method: "POST", headers: { prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify({ session_id: String(session.id), user_id: c.identity.id, test_id: String(session.test_id),
          question_id: questionId, answer_text: answerText, is_correct: grade.is_correct, score: grade.score,
          answer_snapshot: (() => {
            const normalized = normalizeQuestion(q);
            return {
              type: normalized.type,
              text: normalized.text,
              answer: normalized.answer || null,
              options: normalized.options,
              is_closed: normalized.is_closed,
              answer_display: normalized.answer_display,
              answer_resolution: normalized.resolution,
              order_indexes: normalized.order_indexes,
            };
          })(),
          grading_status: grade.grading_status, grading_source: grade.grading_source, grading_confidence: grade.confidence,
          grading_feedback: grade.feedback, grading_model: grade.model, graded_at: grade.graded_at, answered_at: now }),
      });
      if (!saved[0]) return fail(503, "SAVE_ERROR", "Не удалось сохранить ответ");
      // B-005: вердикт отдаём сразу только в тренировке. В решении/экзамене/
      // контроле промежуточное сохранение не должно содержать is_correct, score,
      // correct_keys, эталон и feedback — иначе тест проходится подбором.
      // Решает сервер по experience сессии; `body.reveal` клиенту не доверяем
      // (раньше reveal:true включал показ эталона в контрольном режиме).
      grading = verdictRevealed(session)
        ? { ...grade, question_id: questionId }
        : savedOnlyGrading(questionId);
    }
    const updated = await c.rows("test_preparation_sessions", { id: "eq." + String(session.id), user_id: "eq." + c.identity.id, select: "*" }, {
      method: "PATCH", body: JSON.stringify({ current_index: current, last_saved_at: new Date().toISOString() }),
    });
    const safe = updated[0] || { ...session, current_index: current };
    delete safe.question_snapshot;
    safe.question_ids = ids;
    return { ok: true, data: { session: safe, grading } };
  } catch (error) {
    if (error?.status === 401) return fail(401, "UNAUTHORIZED", "Требуется войти в систему");
    if (error?.status === 403) return fail(403, "FORBIDDEN", "Недостаточно прав для сохранения ответа");
    return fail(503, "SAVE_ERROR", "Не удалось сохранить ответ");
  }
}

export async function finishSupabasePreparation(request, env, sessionId, fetcher = fetch) {
  const c = await client(request, env, fetcher);
  if (!c.ok) return c;
  try {
    const session = await getPreparationSession(c, sessionId);
    if (!session || String(session.status) !== "in_progress") return fail(404, "INVALID_TRANSITION", "Сессию можно завершить только из состояния in_progress");
    const ids = parsePreparationIds(session.question_ids);
    const snapshot = parsePreparationJson(session.question_snapshot, []);
    const byId = new Map((Array.isArray(snapshot) ? snapshot : []).filter((q) => q && q.id).map((q) => [String(q.id), q]));
    const results = await rowsAll(c, "test_preparation_results", { select: "question_id,answer_text,is_correct,score,grading_status,grading_source,grading_confidence,grading_feedback,grading_model,graded_at",
      session_id: "eq." + String(session.id), user_id: "eq." + c.identity.id, order: "answered_at.asc,question_id.asc" });
    const byQuestion = new Map(results.map((r) => [String(r.question_id), r]));
    let correct = 0, unresolved = 0, selfAssessed = 0;
    const topics = new Map();
    // B-109 / pack-284: вопрос без эталона (`missing` / `self_check`) не
    // оценивается и не может стать `is_correct === true`. Если считать его в
    // total, занижались «Верно X из Y · Z%» и росло «Проверка не завершена»,
    // поэтому такие вопросы вне total, ведомости по темам, percent и answered.
    const gradableIds = ids.filter((id) => !noAnswerStatus(byId.get(id)));
    const gradableSet = new Set(gradableIds);
    for (const id of gradableIds) {
      const q = byId.get(id) || {}, row = byQuestion.get(id);
      if (row && row.is_correct === true) correct++;
      // Вердикт «совпало/не совпало» студент поставил сам — считаем отдельно,
      // чтобы итог не выглядел как автопроверка.
      if (row && String(row.grading_source || "") === "self_check" && row.is_correct != null) selfAssessed++;
      if (row && ["pending", "error"].includes(String(row.grading_status || ""))) unresolved++;
      const topicId = String(q.topic_id || "unknown");
      if (!topics.has(topicId)) topics.set(topicId, { topic_id: q.topic_id ?? null, topic_name: String(q.topic_name || "Без темы"), total: 0, correct: 0 });
      const topic = topics.get(topicId); topic.total++; if (row && row.is_correct === true) topic.correct++;
    }
    for (const topic of topics.values()) topic.percent = topic.total ? Math.round(topic.correct / topic.total * 10000) / 100 : 0;
    const total = gradableIds.length, answered = results.filter((r) => gradableSet.has(String(r.question_id))).length, now = new Date().toISOString();
    // Уникальный ключ (user_id, test_id, status): старая completed-сессия этого теста
    // не даст перевести текущую в completed (23505). Удаляем её вместе с результатами.
    try {
      const oldCompleted = await c.rows("test_preparation_sessions", { select: "id", user_id: "eq." + c.identity.id,
        test_id: "eq." + String(session.test_id), status: "eq.completed", id: "neq." + String(session.id), limit: "100" });
      for (const row of oldCompleted) {
        try { await c.rows("test_preparation_results", { session_id: "eq." + String(row.id) }, { method: "DELETE" }); } catch {}
        try { await c.rows("test_preparation_sessions", { id: "eq." + String(row.id), user_id: "eq." + c.identity.id }, { method: "DELETE" }); } catch {}
      }
    } catch {}
    // Полный PATCH может быть отклонён схемой (например, нет колонки completed_at):
    // пробуем полный вариант, затем минимальный, и только потом отдаём реальную ошибку.
    let updated = null, patchError = null;
    const patchFull = { status: "completed", completed_at: now, last_saved_at: now, current_index: total };
    try {
      const rows = await c.rows("test_preparation_sessions", { id: "eq." + String(session.id), user_id: "eq." + c.identity.id, select: "*" }, {
        method: "PATCH", body: JSON.stringify(patchFull),
      });
      updated = rows[0] || null;
    } catch (error) { patchError = error; }
    if (!updated) {
      try {
        const rows = await c.rows("test_preparation_sessions", { id: "eq." + String(session.id), user_id: "eq." + c.identity.id, select: "*" }, {
          method: "PATCH", body: JSON.stringify({ status: "completed", last_saved_at: now }),
        });
        updated = rows[0] || null;
        if (updated) patchError = null;
      } catch (error) { patchError = patchError || error; }
    }
    if (patchError) {
      console.error("MEDBIOHIM_PREPARATION_FINISH_PATCH", JSON.stringify({
        session_id: String(session.id), code: patchError?.code || null, status: patchError?.status || null, message: String(patchError?.message || patchError).slice(0, 300),
      }));
    }
    const safe = updated || { ...session, status: "completed", completed_at: now, current_index: total };
    safe.question_ids = ids; delete safe.question_snapshot;
    if (patchError && !updated) {
      // Не прячем причину: отдаём её пользователю и в логи.
      const status = [400, 401, 403, 404, 409, 422].includes(Number(patchError?.status)) ? Number(patchError.status) : 503;
      return fail(status, "FINISH_PATCH_FAILED", "Не удалось пометить сессию завершённой: " + String(patchError?.message || patchError).slice(0, 200), { stats: { total, answered, correct, wrong: Math.max(0, answered - correct - unresolved), unresolved: Math.min(answered, unresolved), self_assessed: selfAssessed, unanswered: Math.max(0, total - answered), percent: total ? Math.round(correct / total * 10000) / 100 : 0, topics: [...topics.values()] } });
    }
    return { ok: true, data: { session: safe,
      stats: { total, answered, correct, wrong: Math.max(0, answered - correct - unresolved), unresolved: Math.min(answered, unresolved), self_assessed: selfAssessed,
        unanswered: Math.max(0, total - answered), percent: total ? Math.round(correct / total * 10000) / 100 : 0, topics: [...topics.values()] },
      errors: results } };
  } catch (error) {
    if (error?.status === 401) return fail(401, "UNAUTHORIZED", "Требуется войти в систему");
    console.error("MEDBIOHIM_PREPARATION_FINISH", JSON.stringify({
      code: error?.code || null, status: error?.status || null, message: String(error?.message || error).slice(0, 300),
    }));
    return fail(503, "FINISH_ERROR", "Не удалось завершить подготовку: " + String(error?.message || error).slice(0, 160));
  }
}

/**
 * Семантическая проверка открытого ответа нейросетью — последняя инстанция
 * (решение владельца 2026-11-07: спорных ситуаций для учителя нет, AI
 * выносит финальный вердикт). Правила жёсткие: синонимы и опечатки допустимы,
 * фактически неверный ответ не засчитывается. Любая ошибка AI → вопрос
 * остаётся pending (не выдумываем вердикт).
 */
async function aiFinalGradeOpenAnswer(env, question, studentAnswer) {
  try {
    if (!env?.AI || typeof env.AI.run !== "function") return null;
    const model = String(env.CLOUDFLARE_AI_MODEL || "@cf/meta/llama-3.1-8b-instruct-fp8").trim();
    const messages = [
      { role: "system", content: "Ты — строгая система проверки учебных ответов. Сравни ответ студента с эталоном ПО СМЫСЛУ. Синонимы, другой порядок слов и мелкие опечатки допустимы. Фактически неверный, неполный или пустой ответ — incorrect. Ответь строго JSON: {\"correct\": true|false}. Без пояснений." },
      { role: "user", content: "Вопрос: " + String(question.text || "").slice(0, 2000) + "\nЭталон: " + String(question.answer || "").slice(0, 1000) + "\nОтвет студента: " + String(studentAnswer || "").slice(0, 2000) },
    ];
    const response = await Promise.race([
      env.AI.run(model, { messages, temperature: 0, max_tokens: 64, stream: false }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("ai-timeout")), 25000)),
    ]);
    const content = typeof response === "string" ? response : String(response?.response || "");
    const match = /"correct"\s*:\s*(true|false)/i.exec(content);
    if (!match) return null;
    return {
      is_correct: match[1].toLowerCase() === "true",
      grading_source: "ai",
      grading_model: model,
      confidence: 0.8,
      feedback: (match[1].toLowerCase() === "true"
        ? "Смысл ответа подтверждён нейросетью."
        : "Нейросеть не подтвердила смысл ответа по эталону."),
    };
  } catch {
    /* Любая ошибка AI → вопрос остаётся pending, вердикт не выдумываем. */
  }
  return null;
}

export async function retrySupabasePreparationGrading(request, env, sessionId, questionId = "", fetcher = fetch) {
  const c = await client(request, env, fetcher);
  if (!c.ok) return c;
  try {
    const session = await getPreparationSession(c, sessionId);
    if (!session) return fail(404, "NOT_FOUND", "Сессия подготовки не найдена");
    const ids = parsePreparationIds(session.question_ids);
    if (questionId && !ids.includes(questionId)) return fail(422, "QUESTION_NOT_IN_SESSION", "Вопрос не входит в эту сессию");
    const snapshot = parsePreparationJson(session.question_snapshot, []);
    const byId = new Map((Array.isArray(snapshot) ? snapshot : []).filter((q) => q && q.id).map((q) => [String(q.id), q]));
    const params = { select: "question_id,answer_text", session_id: "eq." + String(session.id), user_id: "eq." + c.identity.id, grading_status: "in.(pending,error)", limit: "1000" };
    if (questionId) params.question_id = "eq." + questionId;
    const pending = await c.rows("test_preparation_results", params);
    const items = [];
    for (const row of pending) {
      const q = byId.get(String(row.question_id));
      if (!q) continue;
      const grade = gradePreparationAnswer(q, row.answer_text);
      // Ожидание самопроверки — не сбой автопроверки: ИИ не должен решать за
      // студента. Строку не трогаем, вердикт появится после его выбора.
      if (grade.grading_source === "self_check" && grade.is_correct === null) continue;
      let finalGrade = grade;
      // Нейросеть — последняя инстанция: правила не смогли → AI финальный вердикт.
      if (grade.is_correct === null && !q.is_closed) {
        const aiVerdict = await aiFinalGradeOpenAnswer(env, q, row.answer_text);
        if (aiVerdict) {
          finalGrade = {
            ...grade,
            is_correct: aiVerdict.is_correct,
            score: aiVerdict.is_correct ? 100 : 0,
            grading_source: aiVerdict.grading_source,
            grading_status: "deterministic",
            confidence: aiVerdict.confidence,
            feedback: aiVerdict.feedback,
            model: aiVerdict.grading_model,
            graded_at: new Date().toISOString(),
          };
        }
      }
      const updated = await c.rows("test_preparation_results", {
        session_id: "eq." + String(session.id), user_id: "eq." + c.identity.id,
        question_id: "eq." + String(row.question_id), select: "*",
      }, { method: "PATCH", body: JSON.stringify({ is_correct: finalGrade.is_correct, score: finalGrade.score,
        grading_status: finalGrade.grading_status, grading_source: finalGrade.grading_source, grading_confidence: finalGrade.confidence,
        grading_feedback: finalGrade.feedback, grading_model: finalGrade.model, graded_at: finalGrade.graded_at }) });
      // B-005: повторная проверка тоже не раскрывает вердикт до завершения.
      if (updated[0]) {
        const visible = verdictRevealed(session) || String(session.status) === "completed";
        items.push(visible ? updated[0] : { question_id: String(row.question_id) });
      }
    }
    return { ok: true, data: { items, retried: items.length } };
  } catch (error) {
    if (error?.status === 401) return fail(401, "UNAUTHORIZED", "Требуется войти в систему");
    return fail(503, "GRADING_RETRY_ERROR", "Не удалось повторно проверить ответы");
  }
}

export async function reviewSupabasePreparation(request, env, sessionId, fetcher = fetch) {
  const c = await client(request, env, fetcher);
  if (!c.ok) return c;
  try {
    const session = await getPreparationSession(c, sessionId);
    if (!session || String(session.status) !== "completed") return fail(404, "NOT_FOUND", "Завершённая сессия подготовки не найдена");
    const rows = await c.rows("test_preparation_results", { select: "question_id,answer_text,is_correct,score,grading_status,grading_source,grading_feedback",
      session_id: "eq." + String(session.id), user_id: "eq." + c.identity.id, order: "answered_at.asc", limit: "1000" });
    const incorrect = rows.filter((row) => row.is_correct === false), unresolved = rows.filter((row) => ["pending", "error"].includes(String(row.grading_status || "")));
    // Самопроверка — отдельная категория: вердикт поставил студент, и итог не
    // должен читаться как «проверено системой».
    const selfChecked = rows.filter((row) => String(row.grading_source || "") === "self_check" && row.is_correct != null);
    // B-014: раньше в тексте для студента торчала внутренняя фраза «в Worker
    // пока не подключён». Разбор по правилам — это нормальный режим, а не
    // извинение: говорим, что проверено и что делать дальше.
    const review = { summary: `Разбор по сохранённым ответам: проверено ${rows.length}, ошибок ${incorrect.length}, ждут проверки ${unresolved.length}`
        + (selfChecked.length ? `, самопроверка ${selfChecked.length}` : "") + ".",
      summary_type: "rules",
      generated_by: "rule_engine", answered: rows.length, incorrect: incorrect.length, unresolved: unresolved.length,
      self_assessed: selfChecked.length,
      items: [...incorrect, ...unresolved].map((row) => ({ question_id: row.question_id, is_correct: row.is_correct,
        grading_status: row.grading_status, grading_source: row.grading_source || null,
        feedback: row.grading_feedback || (row.is_correct === false ? "Сверьте ответ с эталоном." : "Требуется ручная проверка.") })) };
    return { ok: true, data: { review, model: null } };
  } catch (error) {
    if (error?.status === 401) return fail(401, "UNAUTHORIZED", "Требуется войти в систему");
    return fail(503, "AI_REVIEW_ERROR", "Разбор подготовки временно недоступен");
  }
}
