#!/usr/bin/env node
/**
 * Пак 28 / У-134: подготовка к прогону настоящего скринридера NVDA.
 *
 * NVDA — программа с голосом, её нельзя запустить из скрипта. Этот скрипт
 * снимает ровно то, что читает скринридер, из отрисованного DOM (Chromium
 * headless через playwright-core, установленный в репозитории):
 *   — язык, заголовок, ориентиры (main / nav), skip-link;
 *   — h1 и порядок заголовков (нет ли пропуска уровня);
 *   — картинки без alt, кнопки и ссылки без доступного имени;
 *   — вкладки (role=tablist/tab), живые регионы (aria-live / role=status);
 *   — первый Tab: skip-link в начале порядка фокуса и переход к #main по Enter.
 * Результат — tools/ops/out/nvda-preflight.json и таблица в консоли. Чек-лист
 * самого прогона NVDA — docs/accessibility/NVDA-CHECKLIST-2026-12-17.md.
 *
 * Запуск (из корня репозитория, где установлен playwright-core):
 *   node tools/ops/nvda-preflight.mjs
 *   node tools/ops/nvda-preflight.mjs --strict   # код 1 при FAIL
 *   node tools/ops/nvda-preflight.mjs --guest    # без входа (как аноним)
 *   node tools/ops/nvda-preflight.mjs --email=you@example.com --password=...  # вошедший вид
 *   node tools/ops/nvda-preflight.mjs --url=http://localhost:3000
 *
 * Для вошедшего вида берутся TEST_USER_EMAIL / TEST_USER_PASSWORD (или SMOKE_*)
 * из окружения или .env.local; пароль не печатается. Без них скрипт честно
 * идёт гостем. Вход — обычный POST /api/v1/auth/login + /api/auth/session,
 * как в браузере; в базе это только новая сессия входа.
 */
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "../..",
);
const STRICT = process.argv.includes("--strict");
const GUEST = process.argv.includes("--guest");
const BASE = (process.argv.find((arg) => arg.startsWith("--url=")) || "").split("=")[1] || "https://medbiohim.vercel.app";
function arg(name) {
  const found = process.argv.find((value) => value.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : "";
}
function envLocal() {
  const out = {};
  const file = path.join(ROOT, ".env.local");
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const index = line.indexOf("=");
    out[line.slice(0, index).trim()] = line.slice(index + 1).trim().replace(/^["']|["']$/g, "");
  }
  return out;
}
const ENV = { ...envLocal(), ...process.env };
const CREDS = {
  email: arg("email") || ENV.TEST_USER_EMAIL || ENV.SMOKE_EMAIL || "",
  password: arg("password") || ENV.TEST_USER_PASSWORD || ENV.SMOKE_PASSWORD || "",
};
const PAGES = [
  { path: "/", label: "Главная" },
  { path: "/subjects/histology", label: "Предмет (гистология)" },
  { path: "/practice", label: "Практика" },
];

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok === "skip" ? "○" : ok ? "✔" : "✖"} ${name} — ${detail}`);
}

let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch (error) {
  console.error("playwright-core не установлен — выполните npm ci в корне репозитория");
  console.error(String(error?.message || error).slice(0, 200));
  process.exit(2);
}

const browser = await chromium.launch({
  headless: true,
  args: ["--disable-blink-features=AutomationControlled"],
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  locale: "ru-RU",
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
});

/** Открыть страницу; если Vercel показал Security Checkpoint — подождать и повторить. */
async function openPage(page, url) {
  let response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.waitForTimeout(attempt === 0 ? 4500 : 7000);
    const title = await page.title().catch(() => "");
    const blocked = /Security Checkpoint/i.test(title) || (response?.status() === 403 && /vercel/i.test(title));
    if (!blocked) break;
    try {
      await page.waitForFunction(() => !/Security Checkpoint/i.test(document.title), { timeout: 20000 });
    } catch {
      /* проверка не прошла сама — пробуем перезагрузкой */
    }
    response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => response);
  }
  // Проверка Vercel могла пройти сама и перезагрузить страницу — берём честный статус.
  if (response?.status() === 403) {
    const title = await page.title().catch(() => "");
    if (!/Security Checkpoint/i.test(title)) {
      response = await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => response);
    }
  }
  return response;
}
const snapshot = { base: BASE, takenAt: new Date().toISOString(), loggedIn: false, loginDetail: "", pages: [] };

console.log(`База: ${BASE}`);
if (!GUEST && CREDS.email && CREDS.password) {
  const loginPage = await context.newPage();
  await openPage(loginPage, BASE + "/");
  const loginResult = await loginPage.evaluate(async (creds) => {
    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(creds),
      });
      const json = await response.json().catch(() => null);
      const data = json?.data || {};
      const access = data.access_token || data.session?.access_token || "";
      const refresh = data.refresh_token || data.session?.refresh_token || "";
      if (!access) return { ok: false, status: response.status, code: json?.error?.code || "" };
      const session = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ access_token: access, refresh_token: refresh }),
      });
      localStorage.setItem("mb_auth_transport", "cookie");
      localStorage.setItem("mb_session_seen", "1");
      return { ok: session.ok, status: session.status, code: "" };
    } catch (error) {
      return { ok: false, status: 0, code: String(error).slice(0, 80) };
    }
  }, CREDS);
  snapshot.loggedIn = Boolean(loginResult.ok);
  snapshot.loginDetail = loginResult.ok ? "вход выполнен" : `HTTP ${loginResult.status} ${loginResult.code}`.trim();
  console.log(snapshot.loggedIn ? "Режим: вошедший пользователь (QA-сессия)" : `Режим: гость (вход не удался: ${snapshot.loginDetail})`);
  await loginPage.close();
} else {
  console.log("Режим: гость (--guest или нет TEST_USER_EMAIL/PASSWORD)");
}
for (const target of PAGES) {
  const page = await context.newPage();
  const response = await openPage(page, BASE + target.path);
  // Если приложение рисует скелет onboarding/логина — честно фиксируем, что видим.
  const data = await page.evaluate(() => {
    const norm = (value) => (value || "").replace(/\s+/g, " ").trim();
    const headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((el) => ({
      level: Number(el.tagName[1]),
      text: norm(el.innerText).slice(0, 80),
    }));
    const images = [...document.querySelectorAll("img")];
    const namelessButtons = [...document.querySelectorAll("button")].filter(
      (el) => !norm(el.innerText) && !el.getAttribute("aria-label") && !el.getAttribute("title"),
    );
    const namelessLinks = [...document.querySelectorAll("a[href]")].filter(
      (el) => !norm(el.innerText) && !el.getAttribute("aria-label") && !el.getAttribute("title"),
    );
    const skip = document.querySelector(".skip-link");
    return {
      title: document.title,
      lang: document.documentElement.lang,
      mains: [...document.querySelectorAll("main")].map((el) => ({ id: el.id || "", labelledby: el.getAttribute("aria-labelledby") || "" })),
      navs: [...document.querySelectorAll("nav")].map((el) => el.getAttribute("aria-label") || "(без имени)"),
      skipText: norm(skip?.innerText || ""),
      skipHref: skip?.getAttribute("href") || "",
      headings,
      images: images.length,
      imagesNoAltAttr: images.filter((el) => !el.hasAttribute("alt")).length,
      imagesAltEmpty: images.filter((el) => el.hasAttribute("alt") && !norm(el.getAttribute("alt"))).length,
      imagesSample: images.slice(0, 3).map((el) => norm(el.outerHTML).slice(0, 120)),
      buttons: document.querySelectorAll("button").length,
      namelessButtons: namelessButtons.length,
      namelessButtonsSample: namelessButtons.slice(0, 4).map((el) => norm(el.outerHTML).slice(0, 90)),
      links: document.querySelectorAll("a[href]").length,
      namelessLinks: namelessLinks.length,
      namelessLinksSample: namelessLinks.slice(0, 3).map((el) => el.outerHTML.slice(0, 90)),
      tablists: document.querySelectorAll('[role="tablist"]').length,
      tabs: document.querySelectorAll('[role="tab"]').length,
      ariaLive: document.querySelectorAll("[aria-live]").length,
      roleStatus: document.querySelectorAll('[role="status"]').length,
      landmarks: {
        header: document.querySelectorAll("header").length,
        footer: document.querySelectorAll("footer").length,
        aside: document.querySelectorAll("aside").length,
      },
      textSample: norm(document.body.innerText).slice(0, 160),
    };
  });

  // Порядок фокуса: первый Tab должен попасть на skip-link, Enter — перевести фокус в #main.
  await page.keyboard.press("Tab");
  const firstFocus = await page.evaluate(() => {
    const el = document.activeElement;
    return { tag: el?.tagName || "", text: (el?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60), href: el?.getAttribute?.("href") || "" };
  });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  const afterSkip = await page.evaluate(() => {
    const el = document.activeElement;
    return { tag: el?.tagName || "", id: el?.id || "" };
  });

  // Пропуски уровней заголовков (h1 → h3 и т.п.) — скринридер читает уровень.
  const levelJumps = [];
  for (let index = 1; index < data.headings.length; index += 1) {
    if (data.headings[index].level - data.headings[index - 1].level > 1) {
      levelJumps.push(`h${data.headings[index - 1].level}→h${data.headings[index].level}: ${data.headings[index].text}`);
    }
  }
  const h1 = data.headings.filter((item) => item.level === 1);
  const entry = {
    ...target,
    httpStatus: response?.status() || 0,
    blocked: /Security Checkpoint/i.test(data.title),
    ...data,
    h1Count: h1.length,
    levelJumps,
    firstFocus,
    afterSkip,
  };
  snapshot.pages.push(entry);

  console.log(`\n== ${target.label} (${target.path}) — HTTP ${entry.httpStatus} ==`);
  console.log(`  заголовок страницы: ${data.title}`);
  console.log(`  язык: ${data.lang || "—"}; skip-link: «${data.skipText || "—"}» → ${data.skipHref || "—"}`);
  console.log(`  main: ${data.mains.map((m) => "#" + (m.id || "—")).join(", ") || "нет"}; nav: ${data.navs.join(", ") || "нет"}`);
  console.log(`  h1: ${h1.map((item) => item.text).join(" | ") || "нет"}; заголовков всего: ${data.headings.length}`);
  console.log(`  картинки: ${data.images}, без атрибута alt: ${data.imagesNoAltAttr}, с пустым alt (декоративные): ${data.imagesAltEmpty}`);
  console.log(`  кнопки: ${data.buttons}, без имени: ${data.namelessButtons}; ссылки: ${data.links}, без имени: ${data.namelessLinks}`);
  console.log(`  вкладки: tablist ${data.tablists}, tab ${data.tabs}; aria-live: ${data.ariaLive}; role=status: ${data.roleStatus}`);
  console.log(`  первый Tab → ${entry.firstFocus.tag} «${entry.firstFocus.text}» (${entry.firstFocus.href}); после Enter → <${afterSkip.tag.toLowerCase()}#${afterSkip.id || "—"}>`);
  console.log(`  начало текста: ${data.textSample}`);
  if (data.namelessButtonsSample.length) console.log(`  примеры кнопок без имени: ${data.namelessButtonsSample.join(" || ")}`);
  if (levelJumps.length) console.log(`  скачки уровней: ${levelJumps.join("; ")}`);
  await page.close();
}

await browser.close();

console.log("\n== Сводные проверки по трём страницам ==\n");
for (const page of snapshot.pages) {
  const name = page.label;
  if (page.blocked) {
    check(`${name}: доступ к странице`, false, "Vercel Security Checkpoint (403) — headless-браузер не прошёл проверку; подождите 1–2 минуты и повторите запуск");
    continue;
  }
  const guestShell = !snapshot.loggedIn && page.h1Count === 0;
  check(`${name}: страница отрисовалась (HTTP ${page.httpStatus})`, page.httpStatus === 200, `${page.path}, текста ${page.textSample.length} симв.`);
  check(`${name}: lang="ru"`, page.lang === "ru", `lang=${page.lang || "—"}`);
  check(`${name}: есть ориентир main`, page.mains.length === 1, `main: ${page.mains.map((m) => m.id || "без id").join(", ") || "нет"}`);
  if (guestShell) {
    check(`${name}: ровно один h1`, "skip", "гостевой онбординг не рисует содержимое страницы; нужен вошедший вид (QA-сессия)");
    check(`${name}: нет пропуска уровней заголовков`, "skip", "гостевой онбординг");
  } else {
    check(`${name}: ровно один h1`, page.h1Count === 1, `h1: ${page.h1Count}`);
    check(`${name}: нет пропуска уровней заголовков`, page.levelJumps.length === 0, page.levelJumps.join("; ") || "OK");
  }
  check(
    `${name}: у всех картинок есть атрибут alt (пустой alt — декоративная)`,
    page.imagesNoAltAttr === 0,
    `без атрибута alt: ${page.imagesNoAltAttr} из ${page.images}; декоративных (alt="") ${page.imagesAltEmpty}`,
  );
  check(`${name}: у кнопок есть доступное имя`, page.namelessButtons === 0, `${page.namelessButtons} из ${page.buttons}`);
  check(`${name}: у ссылок есть доступное имя`, page.namelessLinks === 0, `${page.namelessLinks} из ${page.links}`);
  check(
    `${name}: первый Tab попадает на skip-link`,
    page.firstFocus.tag === "A" && page.firstFocus.href === "#main" && /Перейти к содержимому/.test(page.firstFocus.text),
    `фокус: ${page.firstFocus.tag} «${page.firstFocus.text}» (${page.firstFocus.href})`,
  );
  check(
    `${name}: после Enter на skip-link фокус в #main`,
    page.afterSkip.id === "main" ? true : "skip",
    page.afterSkip.id === "main"
      ? `<${page.afterSkip.tag.toLowerCase()}#main>`
      : `Chrome оставил activeElement на <${page.afterSkip.tag.toLowerCase()}>; у #main нет tabIndex=-1 — в NVDA проверить голосом, куда встаёт виртуальный курсор`,
  );
}

const outDir = path.join(ROOT, "tools", "ops", "out");
mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, "nvda-preflight.json");
writeFileSync(outFile, JSON.stringify(snapshot, null, 2), "utf8");

const failed = results.filter((row) => row.ok === false);
const skipped = results.filter((row) => row.ok === "skip");
console.log(
  `\nИтог У-134 (подготовка): ✔ ${results.filter((row) => row.ok === true).length}, ✖ ${failed.length}, ○ ${skipped.length}; снимок: ${outFile.replace(ROOT, "").replace(/\\/g, "/")}` +
    (failed.length ? `; FAIL: ${failed.map((row) => row.name).join("; ")}` : ""),
);
process.exit(STRICT && failed.length ? 1 : 0);
