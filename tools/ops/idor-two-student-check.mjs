#!/usr/bin/env node
/**
 * Пак 27 / У-639: проверка IDOR «чужой-чужой» второй студенческой сессией.
 *
 * Что делает:
 *   1) статически проверяет, что чужие ресурсы закрыты в коде воркера
 *      (сдачи ДЗ, разбор попытки, состав группы, оценка/возврат работы);
 *   2) если в окружении есть ДВЕ студенческие сессии — делает живые
 *      read-only запросы «B → ресурс A» и ждёт 403/404/пустой список;
 *   3) если второй сессии нет — честно пишет SKIP и не выдумывает результат.
 *
 * Переменные (все необязательные, читаются также из .env.local):
 *   IDOR_STUDENT_A_EMAIL / IDOR_STUDENT_A_PASSWORD   — студент A (или TEST_USER_*)
 *   IDOR_STUDENT_B_EMAIL / IDOR_STUDENT_B_PASSWORD   — студент B (или E2E_STUDENT_*)
 *   IDOR_API_BASE                                     — база воркера (или CLOUDFLARE_API_ORIGIN)
 *
 * Токены, пароли и cookie не печатаются. Только статусы и коды ответов.
 *
 * Запуск:
 *   node tools/ops/idor-two-student-check.mjs
 *   node tools/ops/idor-two-student-check.mjs --strict   # код 1 при FAIL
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
  ENV.IDOR_API_BASE || ENV.CLOUDFLARE_API_ORIGIN || "https://medbiohim-api.ryazansevegor.workers.dev/api/v1",
).replace(/\/+$/, "");

const results = [];
function check(name, ok, detail) {
  results.push({ kind: "static", name, ok, detail });
  console.log(`${ok === "skip" ? "○" : ok ? "✔" : "✖"} ${name} — ${detail}`);
}
function read(rel) {
  const file = path.join(ROOT, rel);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

console.log("== У-639. IDOR «чужой-чужой»: статическая проверка ==\n");

const submissions = read("workers/api/src/routes/homework/03-submissions.ts");
check(
  "сдачи ДЗ: студент видит только свои",
  /\.eq\("user_id",\s*user\.id\)/.test(submissions) &&
    /!isModeratorLike && !isTeacher\)\s*query = query\.eq\("user_id",\s*user\.id\)/.test(submissions),
  "GET /homeworks/:id/submissions добавляет user_id для не-staff",
);
check(
  "сдачи ДЗ: чужая группа → 403",
  /Задание недоступно в вашей учебной группе/.test(submissions),
  "проверка членства в group_memberships",
);

const review = read("workers/api/src/routes/tests/07-review.ts");
check(
  "разбор попытки: только своя попытка (404 на чужую)",
  /\.eq\("id",\s*id\)/.test(review) && /\.eq\("user_id",\s*user\.id\)/.test(review) &&
    /NOT_FOUND/.test(review),
  "GET /tests/attempts/:id/review фильтрует user_id в запросе",
);

const gradeRoutes = read("workers/api/src/routes/submissions.ts");
check(
  "оценка/возврат сдачи: роль + область проверки",
  /hasCapability\(roles,\s*"teacher\.submissions\.grade"\)/.test(gradeRoutes) &&
    /canReviewSubmission\(/.test(gradeRoutes) &&
    /Эта работа вне вашей области проверки/.test(gradeRoutes),
  "POST /submissions/:id/grade|return: capability + canReviewSubmission",
);

const groups = read("workers/api/src/routes/groups.ts");
const membersRoute = groups.slice(groups.indexOf('groups.get("/:id/members"'));
check(
  "состав группы: только администратор",
  membersRoute.length > 0 && /requireAdmin\(c\)/.test(membersRoute.slice(0, 900)),
  "GET /groups/:id/members → requireAdmin",
);
check(
  "изменение/создание группы: только администратор",
  (groups.match(/requireAdmin\(c\)/g) || []).length >= 4,
  `requireAdmin встречается ${(groups.match(/requireAdmin\(c\)/g) || []).length} раза`,
);

const attempts = read("workers/api/src/routes/tests/04-attempts.ts");
check(
  "ответы/финиш попытки: владение user_id",
  (attempts.match(/\.eq\("user_id",\s*c\.get\("user"\)\.id\)/g) || []).length >= 2 ||
    /userId:\s*c\.get\("user"\)\.id/.test(attempts),
  "POST /tests/attempts/:id/* передаёт user_id в RPC",
);

console.log("\n== Живые проверки (read-only) ==\n");

const RANDOM_ID = "11111111-2222-4333-8444-555555555555";
const headersJson = { "content-type": "application/json" };

async function req(pathname, { method = "GET", token = "", body } = {}) {
  const headers = { ...headersJson };
  if (token) headers.authorization = `Bearer ${token}`;
  if (body) headers["content-type"] = "application/json";
  const init = { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: "manual" };
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(BASE + pathname, init);
      let json = null;
      try {
        json = await response.json();
      } catch {
        /* не JSON */
      }
      return { status: response.status, json };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function login(email, password, label) {
  if (!email || !password) return null;
  const r = await req("/auth/login", { method: "POST", body: { email, password } });
  if (r.status !== 200) {
    check(`вход ${label}`, false, `HTTP ${r.status} (${r.json?.error?.code ?? "нет кода"})`);
    return null;
  }
  const token = r.json?.data?.access_token || r.json?.data?.session?.access_token || "";
  const user = r.json?.data?.user || r.json?.data?.session?.user || {};
  if (!token) {
    check(`вход ${label}`, false, "200 без access_token");
    return null;
  }
  // Роли — из /auth/me: в логине их может не быть.
  const me = await req("/auth/me", { token });
  const roles = me.json?.data?.user?.roles ?? me.json?.data?.roles ?? user.roles ?? [];
  const codes = Array.isArray(roles)
    ? roles.map((row) => (typeof row === "string" ? row : row?.code || row?.role || "")).filter(Boolean)
    : [];
  check(`вход ${label}`, true, `200, id ${String(user.id || "").slice(0, 8)}…, роли: ${codes.join(",") || "—"}`);
  return { token, id: String(user.id || me.json?.data?.user?.id || ""), roles: codes };
}

// 1. Гость без токена не должен видеть ничего.
let guestOk = true;
for (const pathname of [
  `/homeworks/${RANDOM_ID}/submissions`,
  `/tests/attempts/${RANDOM_ID}/review`,
  `/groups/${RANDOM_ID}/members`,
  `/tests/attempts/${RANDOM_ID}/answers`,
]) {
  const r = await req(pathname);
  if (r.status !== 401) guestOk = false;
  console.log(`  гость ${pathname} → ${r.status}`);
}
check("гость без токена получает 401 на всех IDOR-целях", guestOk, "4 из 4 endpoint");

// 2. Сессия A — из IDOR_STUDENT_A_* или TEST_USER_*.
const a = await login(
  ENV.IDOR_STUDENT_A_EMAIL || ENV.TEST_USER_EMAIL,
  ENV.IDOR_STUDENT_A_PASSWORD || ENV.TEST_USER_PASSWORD,
  "A",
);

let aAttemptId = "";
let aHomeworkId = "";
let aSubmissionId = "";
let aGroupId = "";

if (a) {
  const isStaff = a.roles.includes("admin") || a.roles.includes("moderator") || a.roles.includes("teacher");
  if (isStaff) {
    console.log(
      `  ⚠ сессия A имеет роль staff (${a.roles.join(",")}) — для «чужой-чужой» нужен чистый студент; ` +
        "админу чужие работы видны по политике, это не IDOR.",
    );
  }

  const ownAttempts = await req("/my/attempts", { token: a.token });
  const attemptRows = ownAttempts.json?.data?.items ?? ownAttempts.json?.data ?? [];
  if (Array.isArray(attemptRows) && attemptRows[0]?.id) {
    aAttemptId = String(attemptRows[0].id);
    const ownReview = await req(`/tests/attempts/${aAttemptId}/review`, { token: a.token });
    check("A читает разбор своей попытки", ownReview.status === 200 || ownReview.status === 409, `HTTP ${ownReview.status}`);
    const foreignReview = await req(`/tests/attempts/${RANDOM_ID}/review`, { token: a.token });
    check("A на чужой/несуществующий attempt_id → 404", foreignReview.status === 404, `HTTP ${foreignReview.status}`);
  } else {
    check("A: своя попытка для разбора", "skip", "в /my/attempts нет завершённых попыток");
  }

  const hw = await req("/homeworks", { token: a.token });
  const hwRows = hw.json?.data?.items ?? hw.json?.data ?? [];
  if (Array.isArray(hwRows) && hwRows[0]?.id) {
    aHomeworkId = String(hwRows[0].id);
    const subs = await req(`/homeworks/${aHomeworkId}/submissions`, { token: a.token });
    const subRows = subs.json?.data?.items ?? [];
    check("A получает список сдач своего задания", subs.status === 200, `HTTP ${subs.status}, строк ${subRows.length}`);
    if (!isStaff) {
      const foreign = subRows.filter((row) => row?.user_id && String(row.user_id) !== a.id);
      check("A не видит чужих сдач в списке", foreign.length === 0, `чужих строк: ${foreign.length}`);
    } else {
      console.log(`  ○ фильтр user_id для staff не применяется (роль ${a.roles.join(",")}): строк ${subRows.length}`);
    }
    if (subRows[0]?.id) aSubmissionId = String(subRows[0].id);
  }

  const groupsList = await req("/groups?mine=1", { token: a.token });
  const groupRows = groupsList.json?.data?.items ?? [];
  if (Array.isArray(groupRows) && groupRows[0]?.id) {
    aGroupId = String(groupRows[0].id);
    const members = await req(`/groups/${aGroupId}/members`, { token: a.token });
    if (isStaff) {
      console.log(`  ○ /groups/${aGroupId.slice(0, 8)}…/members → HTTP ${members.status} (staff разрешён по роли)`);
    } else {
      check("студент A не читает состав группы (403)", members.status === 403, `HTTP ${members.status}`);
    }
  }
}

// 3. Сессия B — второй студент.
const b = await login(
  ENV.IDOR_STUDENT_B_EMAIL || ENV.E2E_STUDENT_EMAIL || ENV.QA_STUDENT_EMAIL,
  ENV.IDOR_STUDENT_B_PASSWORD || ENV.E2E_STUDENT_PASSWORD || ENV.QA_STUDENT_PASSWORD,
  "B",
);

if (!b) {
  check(
    "IDOR «чужой-чужой» второй студенческой сессией",
    "skip",
    "нет второй сессии: задайте IDOR_STUDENT_B_EMAIL/PASSWORD (или E2E_STUDENT_EMAIL/PASSWORD) и повторите; " +
      "статическая защита проверена выше",
  );
} else if (!a) {
  check("IDOR «чужой-чужой»", false, "есть B, но нет A");
} else {
  const bIsStaff = b.roles.includes("admin") || b.roles.includes("moderator") || b.roles.includes("teacher");
  if (bIsStaff) {
    check("B — чистый студент", false, `у B роли ${b.roles.join(",")}; нужен студент без staff-ролей`);
  } else if (aHomeworkId) {
    const subs = await req(`/homeworks/${aHomeworkId}/submissions`, { token: b.token });
    if (subs.status === 403) {
      check("B → сдачи задания A: 403", true, "HTTP 403 (не в группе/чужое задание)");
    } else if (subs.status === 200) {
      const rows = subs.json?.data?.items ?? [];
      const leaked = rows.filter((row) => String(row?.user_id || "") !== b.id);
      check(
        "B → сдачи задания A: чужих строк нет",
        leaked.length === 0,
        `HTTP 200, строк ${rows.length}, чужих ${leaked.length}`,
      );
    } else {
      check("B → сдачи задания A", false, `HTTP ${subs.status}`);
    }
  } else {
    check("B → сдачи задания A", "skip", "у A нет задания для проверки");
  }

  if (aAttemptId) {
    const r = await req(`/tests/attempts/${aAttemptId}/review`, { token: b.token });
    check("B → разбор попытки A: 404", r.status === 404, `HTTP ${r.status}`);
  } else {
    check("B → разбор попытки A", "skip", "у A нет попытки");
  }

  if (aGroupId) {
    const r = await req(`/groups/${aGroupId}/members`, { token: b.token });
    check("B → состав группы A: 403", r.status === 403, `HTTP ${r.status}`);
  }

  if (aSubmissionId) {
    // POST-запрос намеренно не отправляем: живой прод не получает запись.
    // Права на grade/return проверены статически (canReviewSubmission + capability).
    console.log(`  ○ POST /submissions/${aSubmissionId.slice(0, 8)}…/grade не отправлялся (read-only прогон)`);
  }
}

const failed = results.filter((row) => row.ok === false);
const skipped = results.filter((row) => row.ok === "skip");
console.log(
  `\nИтог У-639: ✔ ${results.filter((row) => row.ok === true).length}, ✖ ${failed.length}, ○ ${skipped.length}` +
    (failed.length ? `; FAIL: ${failed.map((row) => row.name).join("; ")}` : ""),
);
process.exit(STRICT && failed.length ? 1 : 0);
