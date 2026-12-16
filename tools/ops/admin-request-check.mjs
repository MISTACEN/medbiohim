#!/usr/bin/env node
/**
 * Пак 28 / У-455: «Отправить запрос администратору» — скрипт-проверка эндпоинта.
 *
 * Что делает:
 *   1) статически проверяет цепочку UI → API-клиент → воркер → БД:
 *      форма «Запрос администратору» в кабинете старосты, POST /staff/requests,
 *      валидацию вида запроса, проверку старосты/группы, запись в staff_requests
 *      и уведомление администратору со ссылкой на /admin/moderation;
 *   2) читает прод-БД ТОЛЬКО SELECT'ом: сколько заявок уже в staff_requests;
 *   3) живые read-only запросы к прод-воркеру: гость получает 401, админ
 *      (QA-сессия из .env.local) видит can_review и получает 422 на неизвестный
 *      вид запроса (валидация до insert — в БД ничего не пишется);
 *   4) честно пишет SKIP на отправку настоящей заявки: она вставляет строку в
 *      прод-БД и шлёт уведомление, а правила кампании запрещают запись в прод.
 *
 * Переменные: TEST_USER_EMAIL / TEST_USER_PASSWORD (или SMOKE_*), ADMIN_REQUEST_API_BASE,
 * CLOUDFLARE_API_ORIGIN — как в tools/ops/idor-two-student-check.mjs.
 * Пароли и токены не печатаются.
 *
 * Запуск:
 *   node tools/ops/admin-request-check.mjs
 *   node tools/ops/admin-request-check.mjs --strict   # код 1 при FAIL
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "../..",
);
const STRICT = process.argv.includes("--strict");

function loadEnv() {
  const file = path.join(ROOT, ".env.local");
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const index = line.indexOf("=");
    out[line.slice(0, index).trim()] = line
      .slice(index + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  return out;
}
const ENV = { ...loadEnv(), ...process.env };
const BASE = String(
  ENV.ADMIN_REQUEST_API_BASE || ENV.CLOUDFLARE_API_ORIGIN || "https://medbiohim-api.ryazansevegor.workers.dev/api/v1",
).replace(/\/+$/, "");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok === "skip" ? "○" : ok ? "✔" : "✖"} ${name} — ${detail}`);
}
function read(rel) {
  const file = path.join(ROOT, rel);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

console.log("== У-455. «Отправить запрос администратору»: статическая проверка ==\n");

const panels = read("src/components/group/GroupManagePanels.tsx");
check(
  "UI: форма «Запрос администратору» с двумя видами запроса",
  /Запрос администратору/.test(panels) &&
    /<option value="course_change">/.test(panels) &&
    /<option value="admission_year_change">/.test(panels),
  "GroupManagePanels.tsx: select «Запрос администратору» → course_change | admission_year_change",
);
check(
  "UI: кнопка «Отправить запрос» вызывает sendRequest",
  /Отправить запрос/.test(panels) && /gm\.sendRequest\(\)/.test(panels),
  "GroupManagePanels.tsx: <button>Отправить запрос</button> → gm.sendRequest()",
);

const hook = read("src/components/group/useGroupManage.ts");
check(
  "хук sendRequest собирает payload и показывает подтверждение",
  /staffCreateRequest\(/.test(hook) &&
    /group_id:\s*groupId/.test(hook) &&
    /course_number:\s*value/.test(hook) &&
    /admission_year:\s*value/.test(hook) &&
    /Запрос отправлен администратору\./.test(hook),
  "useGroupManage.ts: staffCreateRequest({ kind, group_id, payload, reason }) → «Запрос отправлен администратору.»",
);

const staffApi = read("src/lib/api/staff.ts");
check(
  "API-клиент: staffCreateRequest → POST endpoints.staff.requests()",
  /export async function staffCreateRequest/.test(staffApi) &&
    /endpoints\.staff\.requests\(\)/.test(staffApi) &&
    /method: "POST"/.test(staffApi),
  "src/lib/api/staff.ts: staffCreateRequest → POST /staff/requests",
);

const endpoints = read("src/lib/endpoints.ts");
check(
  "путь в реестре endpoints.staff.requests",
  /requests:\s*\(query\?: string\): string => withQuery\("\/staff\/requests", query\)/.test(endpoints),
  'endpoints.ts: staff.requests() = withQuery("/staff/requests", query)',
);

const routes = read("workers/api/src/routes/staff/02-requests.ts");
const staffIndex = read("workers/api/src/routes/staff.ts");
check(
  "воркер: POST /staff/requests под requireAuth и смонтирован в /staff",
  /staff\.post\("\/requests",\s*requireAuth/.test(routes) &&
    /registerRequestRoutes\(staff\)/.test(staffIndex),
  "02-requests.ts: staff.post(\"/requests\", requireAuth, …) + registerRequestRoutes",
);
check(
  "воркер: белый список видов запроса (4 типа)",
  /\["course_change",\s*"admission_year_change",\s*"material_publish",\s*"role_change"\]/.test(routes),
  "course_change | admission_year_change | material_publish | role_change; иначе 422 «Неизвестный тип запроса»",
);
check(
  "воркер: запрос по группе — только её староста (или админ)",
  /isStarostaOf\(c,\s*groupId\)/.test(routes) &&
    /Запрос по группе отправляет её староста/.test(routes),
  "403 FORBIDDEN, если group_id передан и пользователь не староста этой группы",
);
check(
  "воркер: role_change — только админ, material_publish — только модератор/админ",
  /kind === "role_change" && !roles\.includes\("admin"\)/.test(routes) &&
    /kind === "material_publish" && !roles\.some\(\(role\) => MANAGERS\.includes\(role\)\)/.test(routes),
  "403 на role_change без admin и на material_publish без MANAGERS",
);
check(
  "воркер: вставка в staff_requests и ответ 201",
  /dbFor\(c\)\.from\("staff_requests"\)\.insert\(\{/.test(routes) &&
    /return c\.json\(ok\(\{ request: data \}, rid\), 201\)/.test(routes),
  "INSERT staff_requests { kind, requester_id, group_id, payload, reason } → 201 { request }",
);
check(
  "воркер: уведомление администраторам со ссылкой на /admin/moderation",
  /await notifyManagers\(c,\s*"Новый запрос от старосты"/.test(routes) &&
    /"\/admin\/moderation"/.test(routes),
  'notifyManagers(c, "Новый запрос от старосты", …, "/admin/moderation")',
);
check(
  "воркер: GET /staff/requests — не-админ видит только свои, can_review только админу",
  /if \(!isAdmin\) query = query\.eq\("requester_id",\s*c\.get\("user"\)\.id\)/.test(routes) &&
    /can_review:\s*isAdmin/.test(routes),
  "GET /staff/requests?status=pending|approved|rejected, limit 100",
);
check(
  "воркер: PATCH /staff/requests/:id — только админ, проверка курса/года, 409 на повтор",
  /if \(!roles\.includes\("admin"\)\) return error\(c, rid, 403, "FORBIDDEN", "Запросы подтверждает администратор"\)/.test(routes) &&
    /request\.status !== "pending"/.test(routes) &&
    /course < 1 \|\| course > 12/.test(routes) &&
    /year < 1990 \|\| year > 2100/.test(routes),
  "PATCH: approve/reject, курс 1–12, год 1990–2100, 409 ALREADY_REVIEWED",
);

console.log("\n== Прод-БД (только SELECT) ==\n");
try {
  const { connectDb } = await import("./lib/db.mjs");
  const db = await connectDb();
  try {
    const total = await db.query("select count(*)::int as n from staff_requests");
    check("таблица staff_requests доступна", true, `строк всего: ${total.rows[0].n}`);
    const byKind = await db.query(
      "select kind, status, count(*)::int as n from staff_requests group by 1, 2 order by 1, 2",
    );
    const summary = byKind.rows.map((row) => `${row.kind}/${row.status}: ${row.n}`).join(", ");
    check(
      "виды и статусы заявок в прод-БД",
      true,
      summary || "строк нет — таблица пуста",
    );
    const last = await db.query(
      "select id, kind, status, created_at from staff_requests order by created_at desc limit 3",
    );
    if (last.rows.length) {
      console.log(
        "  последние: " +
          last.rows
            .map((row) => `${String(row.id).slice(0, 8)}… ${row.kind} ${row.status} ${row.created_at}`)
            .join(" | "),
      );
    }
  } finally {
    await db.end();
  }
} catch (error) {
  check("прод-БД (SELECT staff_requests)", "skip", `недоступна: ${String(error?.message || error).slice(0, 120)}`);
}

console.log("\n== Живые проверки (read-only) ==\n");

async function req(pathname, { method = "GET", token = "", body } = {}) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(BASE + pathname, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await response.json();
  } catch {
    /* не JSON */
  }
  return { status: response.status, json };
}

async function login(email, password) {
  if (!email || !password) return null;
  const r = await req("/auth/login", { method: "POST", body: { email, password } });
  if (r.status !== 200) {
    check("вход QA-сессии", false, `HTTP ${r.status} (${r.json?.error?.code ?? "нет кода"})`);
    return null;
  }
  const token = r.json?.data?.access_token || r.json?.data?.session?.access_token || "";
  const user = r.json?.data?.user || r.json?.data?.session?.user || {};
  if (!token) {
    check("вход QA-сессии", false, "200 без access_token");
    return null;
  }
  const me = await req("/auth/me", { token });
  const roles = me.json?.data?.user?.roles ?? me.json?.data?.roles ?? user.roles ?? [];
  const codes = Array.isArray(roles)
    ? roles.map((row) => (typeof row === "string" ? row : row?.code || row?.role || "")).filter(Boolean)
    : [];
  check("вход QA-сессии", true, `200, роли: ${codes.join(",") || "—"}`);
  return { token, id: String(user.id || ""), roles: codes };
}

const guestGet = await req("/staff/requests");
check("гость GET /staff/requests → 401", guestGet.status === 401, `HTTP ${guestGet.status}`);
const guestPost = await req("/staff/requests", { method: "POST", body: { kind: "course_change" } });
check("гость POST /staff/requests → 401", guestPost.status === 401, `HTTP ${guestPost.status}`);
const guestPatch = await req("/staff/requests/11111111-2222-4333-8444-555555555555", {
  method: "PATCH",
  body: { approve: true },
});
check("гость PATCH /staff/requests/:id → 401", guestPatch.status === 401, `HTTP ${guestPatch.status}`);

const session = await login(
  ENV.TEST_USER_EMAIL || ENV.SMOKE_EMAIL,
  ENV.TEST_USER_PASSWORD || ENV.SMOKE_PASSWORD,
);
if (!session) {
  check("живая проверка админом", "skip", "нет QA-сессии: задайте TEST_USER_EMAIL/PASSWORD и повторите");
} else {
  const cap = await req("/staff/capabilities", { token: session.token });
  check(
    "админ: /staff/capabilities → can.moderate",
    cap.status === 200 && cap.json?.data?.can?.moderate === true,
    `HTTP ${cap.status}, can.moderate=${cap.json?.data?.can?.moderate}`,
  );

  const list = await req("/staff/requests", { token: session.token });
  const items = list.json?.data?.items ?? [];
  check(
    "админ: GET /staff/requests → 200, can_review=true",
    list.status === 200 && list.json?.data?.can_review === true,
    `HTTP ${list.status}, can_review=${list.json?.data?.can_review}, строк ${items.length}`,
  );

  // Валидация до insert: неизвестный вид отсекается 422, строка в БД не создаётся.
  const before = items.length;
  const invalid = await req("/staff/requests", {
    method: "POST",
    token: session.token,
    body: { kind: "bogus_kind" },
  });
  const after = await req("/staff/requests", { token: session.token });
  const afterCount = (after.json?.data?.items ?? []).length;
  check(
    "POST с неизвестным kind → 422 VALIDATION_ERROR, строк не прибавилось",
    invalid.status === 422 && invalid.json?.error?.code === "VALIDATION_ERROR" && afterCount === before,
    `HTTP ${invalid.status} ${invalid.json?.error?.code || ""} «${invalid.json?.error?.message || ""}»; строк ${before}→${afterCount}`,
  );

  check(
    "отправка настоящей заявки (insert + уведомление)",
    "skip",
    "не выполнялась: POST с валидным kind пишет строку в прод-БД и шлёт уведомление; " +
      "по правилам кампании запись в прод запрещена — нужен стенд или согласие админа",
  );
}

const failed = results.filter((row) => row.ok === false);
const skipped = results.filter((row) => row.ok === "skip");
console.log(
  `\nИтог У-455: ✔ ${results.filter((row) => row.ok === true).length}, ✖ ${failed.length}, ○ ${skipped.length}` +
    (failed.length ? `; FAIL: ${failed.map((row) => row.name).join("; ")}` : ""),
);
process.exit(STRICT && failed.length ? 1 : 0);
