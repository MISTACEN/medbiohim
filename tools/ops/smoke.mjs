// Smoke-тест после деплоя: пять запросов, которые должны отвечать ожидаемо.
// QA54-HEALTH-TIMEOUT: холодный старт Layero/воркера может занять >5 с на
// первом запросе (замер: health 5014 мс, повторы 0.8–1.4 с). Поэтому таймаут
// одной попытки по умолчанию 12 с, а оборванный по таймауту запрос один раз
// повторяется — smoke не должен падать из-за прогрева.
//
// Запуск: node tools/ops/smoke.mjs --base=https://medbiohim.vercel.app
//         SMOKE_BASE=https://… node tools/ops/smoke.mjs
// Код возврата 1 при любом провале — годится для CI и для «проверил после деплоя».
//
// Ожидания сверены с воркером (workers/api/src/index.ts):
//   /health                      — публичный, 200
//   /api/v1/subjects             — каталог, 200 без входа
//   /api/v1/tests                — требует вход, 401
//   /api/v1/auth/me              — требует вход, 401
//   /api/v1/srs/admin/images     — только админ/преподаватель, 401 или 403

const arg = (name, fallback) => {
  const flag = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(flag));
  if (found) return found.slice(flag.length);
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return fallback;
};

const base = arg("base", process.env.SMOKE_BASE || "http://localhost:3200").replace(/\/$/, "");
const timeoutMs = Number(arg("timeout", "12000"));
const RETRY_DELAY_MS = 250;

const checks = [
  { name: "health", path: "/api/v1/health", expect: [200], why: "воркер жив" },
  { name: "каталог без входа", path: "/api/v1/subjects", expect: [401], why: "каталог за сессией — гость получает 401, а не пустой список" },
  { name: "тесты без входа", path: "/api/v1/tests", expect: [401], why: "гейт пускает только своих" },
  { name: "профиль без входа", path: "/api/v1/auth/me", expect: [401], why: "сессия обязательна" },
  { name: "SRS-фото без входа", path: "/api/v1/srs/admin/images", expect: [401, 403], why: "админский маршрут закрыт" },
];

async function attempt(item) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const response = await fetch(`${base}${item.path}`, { signal: controller.signal, redirect: "manual" });
    const status = response.status;
    const ok = item.expect.includes(status);
    return { ...item, status, ok, ms: Date.now() - started };
  } catch (error) {
    return { ...item, status: "ERR", ok: false, ms: Date.now() - started, error: String(error).slice(0, 80) };
  } finally {
    clearTimeout(timer);
  }
}

async function check(item) {
  const first = await attempt(item);
  // Повторяем только оборванный по таймауту запрос (холодный старт), не 4xx.
  if (!first.ok && first.error && /abort/i.test(first.error)) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return { ...(await attempt(item)), retried: true };
  }
  return first;
}

const results = [];
for (const item of checks) results.push(await check(item));

const width = Math.max(...results.map((row) => row.name.length));
console.log(`smoke: ${base}`);
console.log(`${"проверка".padEnd(width)}  статус  ожидание  итог    мс`);
for (const row of results) {
  console.log(
    `${row.name.padEnd(width)}  ${String(row.status).padStart(6)}  ${row.expect.join("/").padStart(8)}  ${(row.ok ? "OK" : "FAIL").padStart(5)}  ${row.ms}`,
  );
}

const failed = results.filter((row) => !row.ok);
if (failed.length) {
  console.error(`\nпровалено ${failed.length} из ${results.length}:`);
  for (const row of failed) console.error(`  ${row.name} — ${row.why}${row.error ? ` (${row.error})` : ""}`);
  process.exit(1);
}
console.log("\nвсе пять проверок прошли");
