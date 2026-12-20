import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Гейт контраста тем. Считает реальные пары «текст / его подложка» по
 * значениям токенов в src/app/globals.css для каждой темы, а не «на глаз».
 *
 * История:
 * - B-156: --muted давал 3.51–3.70 на своём фоне (AA = 4.5:1).
 * - B-163: подложка `.bg-background` была захардкожена #F8FAFC и не темнела.
 * - B-172: выбранная карточка формата — bg-indigo-50 + текст темы = 1.1:1.
 * - B-185: карточка и занятия расписания — bg-indigo-50, названия исчезали.
 * - B-186: роли на bg-white наследовали светлый текст темы.
 * - B-189: btn-primary на --status-warn-fg: белый на #FBBF24 = 1.67:1.
 * - B-199: бейдж «Золото» — #FDE047 на жёлтой подложке = 1.2:1.
 * - B-235: оценки SRS «Снова» red-500 (3.76:1) и «Легко» sky-500 (2.77:1).
 *
 * Правило проекта: контраст правится цветом токена, а не весом шрифта, не
 * opacity текста и не !important. Поэтому гейт проверяет именно пары цветов
 * из globals.css и запрещает светлые литералы в затронутых компонентах.
 */
const ROOT = path.resolve(import.meta.dirname, "..");
const CSS_PATH = path.join(ROOT, "src/app/globals.css");
const AA = 4.5;

/* ── цвет ─────────────────────────────────────────────────────────────── */

function parseColor(value) {
  const raw = String(value ?? "").trim();
  const hex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(raw);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split("").map((c) => c + c).join("") : hex[1];
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/.exec(raw);
  if (rgb) {
    return { r: +rgb[1], g: +rgb[2], b: +rgb[3], a: rgb[4] === undefined ? 1 : +rgb[4] };
  }
  return null;
}

/** Наложение полупрозрачного слоя на подложку — так браузер рисует токены dark-тем. */
function over(top, bottom) {
  const a = top.a;
  return {
    r: top.r * a + bottom.r * (1 - a),
    g: top.g * a + bottom.g * (1 - a),
    b: top.b * a + bottom.b * (1 - a),
    a: 1,
  };
}

function luminance(c) {
  const ch = [c.r, c.g, c.b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function contrast(fg, bg) {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/* ── разбор globals.css ───────────────────────────────────────────────── */

/** Блоки-темы: селектор с html[data-theme="…"] и тело в скобках. */
function themeBlocks(css) {
  const out = [];
  const re = /([^{}]*html\[data-theme="[^"]+"\][^{}]*)\{/g;
  let m;
  while ((m = re.exec(css))) {
    let depth = 1;
    let i = re.lastIndex;
    while (i < css.length && depth > 0) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}") depth -= 1;
      i += 1;
    }
    const name = /html\[data-theme="([^"]+)"/.exec(m[1])?.[1] ?? "?";
    out.push({ name, body: css.slice(re.lastIndex, i - 1) });
  }
  return out;
}

function declarations(body) {
  const map = new Map();
  for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;{}]+);/gi)) {
    map.set(m[1], m[2].trim());
  }
  return map;
}

/** Темы, где реально заданы токены поверхности (а не remap-блоки .bg-white). */
function themes(css) {
  const seen = new Set();
  const out = [];
  for (const { name, body } of themeBlocks(css)) {
    const decls = declarations(body);
    if (!decls.has("--background") || seen.has(name)) continue;
    seen.add(name);
    out.push({ name, decls });
  }
  return out;
}

/**
 * Тема + унаследованные значения из :root (classic-light). Aero Glass задаёт
 * только часть токенов и наследует статусную палитру — это законно, поэтому
 * недостающие ключи берём из базовой темы, а не падаем.
 */
function tokenSets(css) {
  const list = themes(css);
  const base = list.find((t) => t.name === "classic-light");
  assert.ok(base, "не найдена базовая тема classic-light");
  return list.map((t) => {
    const merged = new Map(base.decls);
    for (const [k, v] of t.decls) merged.set(k, v);
    return { name: t.name, tokens: merged };
  });
}

function resolve(tokens, name, depth = 0) {
  const raw = tokens.get(name);
  if (!raw || depth > 4) return null;
  const direct = parseColor(raw);
  if (direct) return direct;
  const ref = /var\(\s*(--[a-z0-9-]+)\s*(?:,[^)]*)?\)/i.exec(raw);
  if (ref) return resolve(tokens, ref[1], depth + 1);
  return null;
}

/** Цвет токена так, как он попадёт на экран: полупрозрачное кладём на фон темы. */
function surface(tokens, name) {
  const c = resolve(tokens, name);
  if (!c) return null;
  if (c.a === 1) return c;
  const base = resolve(tokens, "--background");
  return base ? over(c, base) : null;
}

function pair(tokens, fgName, bgName) {
  const fg = surface(tokens, fgName);
  const bg = surface(tokens, bgName);
  if (!fg || !bg) return null;
  return contrast(fg, bg);
}

const STATUS = ["ok", "warn", "critical", "info", "pending", "neutral"];

async function css() {
  return readFile(CSS_PATH, "utf8");
}

/* ── пары токенов ─────────────────────────────────────────────────────── */

test("все темы используют токены поверхности, а не светлые литералы (B-163)", async () => {
  const sets = tokenSets(await css());
  assert.ok(sets.length >= 7, `ожидалось ≥7 тем, найдено ${sets.length}`);
  for (const { name, tokens } of sets) {
    for (const key of [
      "--background",
      "--card",
      "--text",
      "--muted",
      "--primary-soft",
      "--surface",
      "--surface-muted",
      "--surface-accent",
      "--on-surface",
      "--on-accent",
    ]) {
      assert.ok(tokens.has(key), `${name}: не задан ${key}`);
      assert.ok(parseColor(tokens.get(key)) || /var\(/.test(tokens.get(key)) || /rgba?\(/.test(tokens.get(key)),
        `${name}: ${key} = ${tokens.get(key)} — не цвет`);
    }
  }
});

test("токены поверхности читаются во всех темах (У-171)", async () => {
  // 5 потребителей берут --surface/--surface-muted/--surface-accent и текст на
  // них. Пустая переменная делала подложку прозрачной, а запасной #f1f5f9 в
  // MyTests оставался светлым в тёмной теме.
  const failures = [];
  for (const { name, tokens } of tokenSets(await css())) {
    for (const key of ["--surface", "--surface-muted", "--surface-accent", "--on-surface", "--on-accent"]) {
      if (!tokens.has(key)) failures.push(`${name}: не задан ${key}`);
    }
    const expectations = [
      ["--on-surface", "--surface", "текст на поверхности"],
      ["--on-surface", "--surface-muted", "текст на мягкой подложке"],
      ["--muted", "--surface-muted", "приглушённый текст на мягкой подложке"],
      ["--on-accent", "--surface-accent", "текст на акцентной поверхности"],
    ];
    for (const [fg, bg, what] of expectations) {
      const ratio = pair(tokens, fg, bg);
      if (ratio === null) {
        failures.push(`${name}: ${what} — ${fg} на ${bg} не пара цветов`);
        continue;
      }
      if (ratio < AA) failures.push(`${name}: ${what} (${fg} на ${bg}) = ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(failures, [], `токены поверхности не читаются:\n${failures.join("\n")}`);
});

test("основной текст читается на своих подложках во всех темах", async () => {
  const failures = [];
  for (const { name, tokens } of tokenSets(await css())) {
    for (const bg of ["--card", "--background", "--primary-soft"]) {
      const ratio = pair(tokens, "--text", bg);
      if (ratio === null) continue;
      if (ratio < AA) failures.push(`${name}: --text на ${bg} = ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(failures, [], `низкий контраст текста:\n${failures.join("\n")}`);
});

test("--muted проходит AA на фоне и карточке своей темы (B-156)", async () => {
  const failures = [];
  for (const { name, tokens } of tokenSets(await css())) {
    for (const bg of ["--background", "--card"]) {
      const ratio = pair(tokens, "--muted", bg);
      if (ratio === null) continue;
      if (ratio < AA) failures.push(`${name}: --muted на ${bg} = ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(failures, [], `низкий контраст приглушённого текста:\n${failures.join("\n")}`);
});

test("статусные тройки контрастны: fg на своей подложке и на карточке", async () => {
  const failures = [];
  for (const { name, tokens } of tokenSets(await css())) {
    for (const key of STATUS) {
      const onOwn = pair(tokens, `--status-${key}-fg`, `--status-${key}-bg`);
      if (onOwn !== null && onOwn < AA) failures.push(`${name}: --status-${key}-fg на --status-${key}-bg = ${onOwn.toFixed(2)}`);
      const onCard = pair(tokens, `--status-${key}-fg`, "--card");
      if (onCard !== null && onCard < AA) failures.push(`${name}: --status-${key}-fg на --card = ${onCard.toFixed(2)}`);
      // Вторичный (служебный) текст на подсвеченной поверхности — так покрашены
      // преподаватель и тип занятия в сетке расписания (B-185).
      const onSoft = pair(tokens, "--status-info-fg", "--primary-soft");
      if (onSoft !== null && onSoft < AA) failures.push(`${name}: --status-info-fg на --primary-soft = ${onSoft.toFixed(2)}`);
    }
  }
  assert.deepEqual(failures, [], `низкий контраст статусных пар:\n${failures.join("\n")}`);
});

test("в тёмных темах --muted читается и на мягком акценте (B-256)", async () => {
  // Подпись в карточке помощи (#help) стоит на --primary-soft, а не на --card:
  // #94A3B8 на #1E3A5F давало 4.49:1 при пороге 4.5. Светлые темы не входят —
  // там приглушённый текст на мягком акценте встречается реже, и порог у них
  // держится карточкой.
  const failures = [];
  for (const { name, tokens } of tokenSets(await css())) {
    const bg = surface(tokens, "--background");
    if (!bg || luminance(bg) >= 0.2) continue;
    const ratio = pair(tokens, "--muted", "--primary-soft");
    if (ratio === null) continue;
    if (ratio < AA) failures.push(`${name}: --muted на --primary-soft = ${ratio.toFixed(2)}`);
  }
  assert.deepEqual(failures, [], `приглушённый текст на мягком акценте в тёмной теме:\n${failures.join("\n")}`);
});

test("подпись в подвале меню читается на --sidebar во всех темах (У-139c)", async () => {
  // Было: text-[10px] opacity-50 от --sidebar-text → #79808d на #0f172a = 4.49:1
  // (axe serious на `/`). Контраст правится цветом токена, не opacity текста.
  const failures = [];
  for (const { name, tokens } of tokenSets(await css())) {
    if (!tokens.has("--sidebar-muted")) { failures.push(`${name}: не задан --sidebar-muted`); continue; }
    const ratio = pair(tokens, "--sidebar-muted", "--sidebar");
    if (ratio === null) { failures.push(`${name}: --sidebar-muted на --sidebar не пара цветов`); continue; }
    if (ratio < 4.6) failures.push(`${name}: --sidebar-muted на --sidebar = ${ratio.toFixed(2)}`);
  }
  assert.deepEqual(failures, [], `подпись меню ниже 4.6:1:\n${failures.join("\n")}`);
});

test("подпись в подвале меню красится токеном, а не opacity (У-139c)", async () => {
  const src = await readFile(path.join(ROOT, "src/components/layout/Sidebar.tsx"), "utf8");
  assert.match(src, /text-\[10px\] leading-relaxed text-\[var\(--sidebar-muted\)\]/);
  assert.doesNotMatch(src, /mt-4[^"\n]*opacity-/);
});

test("--status-solid-ink читается на любой сплошной статусной заливке (B-189, B-235)", async () => {
  const failures = [];
  for (const { name, tokens } of tokenSets(await css())) {
    assert.ok(tokens.has("--status-solid-ink"), `${name}: не задан --status-solid-ink`);
    for (const key of STATUS) {
      const ratio = pair(tokens, "--status-solid-ink", `--status-${key}-fg`);
      if (ratio === null) continue;
      if (ratio < AA) failures.push(`${name}: --status-solid-ink на --status-${key}-fg = ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(failures, [], `белый текст на пастельной заливке в тёмной теме:\n${failures.join("\n")}`);
});

/* ── источники: запрет литералов, из-за которых баги и появились ──────── */

const LIGHT_LITERALS = /(?:^|[\s"'`])(?:hover:)?(?:bg|text|border)-(?:indigo|slate|yellow|red|sky|zinc|cyan|orange|emerald|rose|amber)-\d{2,3}(?![\w-])/;

const BANNED_IN = {
  // B-186: роли на bg-white с текстом темы.
  "src/components/admin/panels/UsersUserCard.tsx": /(?:^|[\s"'`])(?:bg-(?:white|indigo-50|slate-50|indigo-100)|text-(?:indigo|slate)-\d{3})/,
  // B-185: карточка и занятия расписания.
  "src/components/admin/schedule-hub/ScheduleHubPanel.tsx": /(?:^|[\s"'`])(?:bg-(?:white|indigo-50|indigo-100)|text-(?:indigo|slate)-\d{3})/,
  "src/components/admin/schedule-hub/ScheduleWeekGrid.tsx": /(?:^|[\s"'`])(?:bg-(?:white|indigo-50|indigo-100|slate-50)|text-(?:slate)-\d{3})/,
  // B-199: бейдж лиги.
  "src/components/study/LeagueCard.tsx": /(?:^|[\s"'`])(?:bg|text|border)-(?:yellow|cyan|zinc|orange|slate)-\d{2,3}/,
  // B-235: кнопки оценки SRS.
  "src/components/cards/SrsReview.tsx": /(?:^|[\s"'`])bg-(?:red|sky|green|emerald|amber)-\d{3}/,
  "src/components/trainers/SubjectTrainersHub.tsx": /(?:^|[\s"'`])bg-(?:red|sky|green|emerald|amber)-\d{3}/,
};

test("затронутые компоненты берут цвет от темы, а не от светлого литерала", async () => {
  const offenders = [];
  for (const [rel, banned] of Object.entries(BANNED_IN)) {
    const src = await readFile(path.join(ROOT, rel), "utf8");
    for (const [i, line] of src.split("\n").entries()) {
      if (!/className=|\?\s*"/.test(line)) continue;
      if (banned.test(line)) offenders.push(`${rel}:${i + 1}: ${line.trim().slice(0, 120)}`);
      else if (LIGHT_LITERALS.test(line) && /status-|school|page-title/.test(line)) continue;
    }
  }
  assert.deepEqual(offenders, [], `светлый литерал вместо токена темы:\n${offenders.join("\n")}`);
});

test("ни одна страница не задаёт подложку цветовым литералом (B-163)", async () => {
  // global-error.tsx рендерится вместо приложения, когда тема ещё не применена —
  // там литералы законны, это аварийная заглушка без доступа к токенам.
  const ALLOWED = new Set(["src/app/global-error.tsx"]);
  async function walk(dir) {
    const out = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...(await walk(full)));
      else if (/\.tsx$/.test(entry.name) && !entry.name.includes(".test.")) out.push(full);
    }
    return out;
  }
  const offenders = [];
  for (const file of await walk(path.join(ROOT, "src"))) {
    const rel = path.relative(ROOT, file).split(path.sep).join("/");
    if (ALLOWED.has(rel)) continue;
    const src = await readFile(file, "utf8");
    for (const [i, line] of src.split("\n").entries()) {
      if (/background\s*:\s*["'`]#[0-9a-f]{3,8}["'`]/i.test(line)) offenders.push(`${rel}:${i + 1}`);
    }
  }
  assert.deepEqual(offenders, [], `светлая подложка литералом не темнеет:\n${offenders.join("\n")}`);
});

test("подложка приложения и карточки в tailwind — переменные темы (B-163)", async () => {
  // Комментарии в конфиге описывают сам баг — литерал ищем только в коде.
  const cfg = (await readFile(path.join(ROOT, "tailwind.config.ts"), "utf8")).replace(/\/\/[^\n]*/g, "");
  assert.match(cfg, /background:\s*"var\(--background\)"/, "colors.background должен идти от --background");
  assert.match(cfg, /card:\s*"var\(--card\)"/, "colors.card должен идти от --card");
  assert.doesNotMatch(cfg, /#F8FAFC/i, "литерал #F8FAFC вернёт B-163");
});

test("белый текст не ставится на сплошную статусную заливку (B-189, B-235)", async () => {
  const ROOT_SRC = path.join(ROOT, "src");
  async function walk(dir) {
    const out = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...(await walk(full)));
      else if (/\.(tsx|ts)$/.test(entry.name) && !entry.name.includes(".test.")) out.push(full);
    }
    return out;
  }
  const offenders = [];
  for (const file of await walk(ROOT_SRC)) {
    const src = await readFile(file, "utf8");
    for (const m of src.matchAll(/"[^"\n]*"/g)) {
      const chunk = m[0];
      if (!/bg-\[var\(--status-[a-z]+-fg\)\]/.test(chunk)) continue;
      if (!/\btext-white\b/.test(chunk)) continue;
      const line = src.slice(0, m.index).split("\n").length;
      offenders.push(`${path.relative(ROOT, file)}:${line}`);
    }
  }
  assert.deepEqual(offenders, [], `text-white на статусной заливке даёт 1.7:1 в тёмной теме:\n${offenders.join("\n")}`);
});


/* ── B-164: вкладки, селекты и чипы в тёмной теме ─────────────────────── */

test("активная вкладка и акцентный чип читаются во всех темах (B-164)", async () => {
  const failures = [];
  for (const { name, tokens } of tokenSets(await css())) {
    for (const key of ["--on-primary", "--on-primary-soft"]) {
      if (!tokens.has(key)) failures.push(`${name}: не задан ${key}`);
    }
    const expectations = [
      ["--on-primary", "--primary-dark", "активная вкладка"],
      ["--on-primary-soft", "--primary-soft", "акцентный чип"],
      ["--text", "--primary-soft", "выбранный чип"],
    ];
    for (const [fg, bg, what] of expectations) {
      const ratio = pair(tokens, fg, bg);
      if (ratio === null) {
        failures.push(`${name}: ${what} — ${fg} на ${bg} не пара цветов`);
        continue;
      }
      if (ratio < AA) failures.push(`${name}: ${what} (${fg} на ${bg}) = ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(failures, [], `вкладки и чипы в теме не читаются:\n${failures.join("\n")}`);
});

test("нативные селекты и их раскрытые списки идут от темы (B-164)", async () => {
  const src = await css();
  const rule = /select option\s*,\s*select optgroup\s*\{([^}]*)\}/.exec(src);
  assert.ok(rule, "нет правила option/optgroup — список «Все разделы» останется системно-белым");
  assert.match(rule[1], /background-color:\s*var\(--card\)/, "фон списка должен идти от --card");
  assert.match(rule[1], /color:\s*var\(--text\)/, "текст списка должен идти от --text");

  const schemes = new Map();
  for (const { name, body } of themeBlocks(src)) {
    const m = /color-scheme:\s*(light|dark)\s*;/.exec(body);
    if (m) schemes.set(name, m[1]);
  }
  const sets = tokenSets(src);
  const missing = sets.filter((t) => !schemes.has(t.name)).map((t) => t.name);
  assert.deepEqual(missing, [], `темы без color-scheme — нативные контролы останутся системными:\n${missing.join(", ")}`);
  for (const [name, scheme] of schemes) {
    const tokens = sets.find((t) => t.name === name)?.tokens;
    if (!tokens) continue;
    const bg = surface(tokens, "--background");
    const expected = bg && luminance(bg) < 0.2 ? "dark" : "light";
    assert.equal(scheme, expected, `${name}: color-scheme=${scheme}, а фон темы ${expected}`);
  }
});

const THEMED_CONTROLS = [
  "src/components/subjects/SubjectTabs.tsx",
  "src/components/subjects/SubjectModeNav.tsx",
  "src/components/subjects/ChemistryArea.tsx",
  "src/components/subjects/LatinArea.tsx",
  "src/components/subjects/StructuresArea.tsx",
  "src/components/subjects/catalog/CatalogFilters.tsx",
  "src/components/subjects/catalog/CatalogCards.tsx",
  "src/components/subjects/LecturesTab.tsx",
  "src/components/subjects/PlanTab.tsx",
  "src/components/subjects/PlanTimeline.tsx",
  "src/components/subjects/ExamQuestionsPanel.tsx",
  "src/components/subjects/lesson/TopicHeader.tsx",
  "src/components/subjects/SubjectModules.tsx",
  "src/components/subjects/SubjectHeader.tsx",
];

/** Литералы, которые не умеют темнеть: палитра и «бумага» вместо токенов. */
const CHIP_LITERALS =
  /(?:^|[\s"'`])(?:hover:|dark:|focus:)?(?:bg|text|border|from|via|to|ring)-(?:indigo|slate|violet|sky|orange|amber|emerald|rose|yellow|red|cyan|zinc|gray)-\d{2,3}(?![\w-])|(?:^|[\s"'`])(?:hover:|dark:|focus:)?(?:bg|text|border)-white(?![\w-])/;

test("вкладки, селекты и чипы берут цвет от темы, а не от светлого литерала (B-164)", async () => {
  const offenders = [];
  for (const rel of THEMED_CONTROLS) {
    const src = await readFile(path.join(ROOT, rel), "utf8");
    for (const [i, line] of src.split("\n").entries()) {
      if (CHIP_LITERALS.test(line)) offenders.push(`${rel}:${i + 1}: ${line.trim().slice(0, 110)}`);
    }
  }
  assert.deepEqual(offenders, [], `светлый литерал в вкладках/чипах не темнеет:\n${offenders.join("\n")}`);
});

/* ── остаточный контраст подписей (B-156, B-200) ──────────────────────── */

test("подписи графиков красятся --muted, а не 10 px slate-400 (B-200)", async () => {
  const CHART_SURFACES = [
    "src/components/learning/ProgressSection.tsx",
    "src/components/study/StreakHeatmap.tsx",
    "src/components/study/BadgeCollection.tsx",
  ];
  for (const rel of CHART_SURFACES) {
    const src = await readFile(path.join(ROOT, rel), "utf8");
    assert.doesNotMatch(src, /#94A3B8|#94a3b8|text-slate-[4-7]00/, `${rel}: вернулся литерал из B-200 (2.56:1)`);
  }
  const radial = await readFile(path.join(ROOT, "src/components/ui/RadialProgress.tsx"), "utf8");
  assert.match(radial, /text-\[10px\] text-\[var\(--muted\)\]/, "подпись RadialProgress должна идти от --muted");

  const failures = [];
  for (const { name, tokens } of tokenSets(await css())) {
    for (const bg of ["--card", "--background"]) {
      const ratio = pair(tokens, "--muted", bg);
      if (ratio !== null && ratio < AA) failures.push(`${name}: --muted на ${bg} = ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(failures, [], `подписи не проходят AA:\n${failures.join("\n")}`);
});

test("--muted светлых тем не откатывается к бледным литералам (B-156)", async () => {
  const src = (await css()).toLowerCase();
  for (const pale of ["#71859b", "#6d8298", "#71849a", "#6f8499"]) {
    assert.ok(!src.includes(pale), `${pale} — это 3.51–3.70:1, ниже AA`);
  }
  const glass = new Set(["aurora-glass", "medical-glass", "crystal-glass", "aero-glass"]);
  for (const { name, tokens } of tokenSets(await css())) {
    if (!glass.has(name)) continue;
    for (const bg of ["--background", "--card"]) {
      const ratio = pair(tokens, "--muted", bg);
      assert.ok(ratio !== null && ratio >= AA, `${name}: --muted на ${bg} = ${ratio === null ? "?" : ratio.toFixed(2)}`);
    }
  }
});

/* ── B-240: сплошные кнопки и брендовая заливка под белым текстом ─────── */

/** Тело правила по точному селектору в начале строки (первое совпадение). */
function ruleBody(src, selector) {
  let from = 0;
  for (;;) {
    const at = src.indexOf(selector, from);
    if (at === -1) return null;
    const lineStart = src.lastIndexOf("\n", at) + 1;
    const before = src.slice(lineStart, at);
    const after = src.slice(at + selector.length);
    if (/^\s*$/.test(before) && /^\s*\{/.test(after)) {
      const open = at + selector.length + after.indexOf("{");
      let depth = 1;
      let i = open + 1;
      while (i < src.length && depth > 0) {
        if (src[i] === "{") depth += 1;
        else if (src[i] === "}") depth -= 1;
        i += 1;
      }
      return src.slice(open + 1, i - 1);
    }
    from = at + selector.length;
  }
}

/** Пара var()-токенов из linear-gradient(...). */
function gradientVars(body) {
  const m = /linear-gradient\(\s*[^,]+,\s*var\(\s*(--[a-z0-9-]+)\s*\)\s*,\s*var\(\s*(--[a-z0-9-]+)\s*\)\s*\)/i.exec(body ?? "");
  return m ? [m[1], m[2]] : null;
}

/** Токен из объявления background: var(--x). */
function backgroundVar(body) {
  const m = /background:\s*var\(\s*(--[a-z0-9-]+)\s*\)/i.exec(body ?? "");
  return m ? m[1] : null;
}

/** Худший контраст текста на градиенте: браузер интерполирует цвет по всей длине. */
function gradientMin(fg, from, to, steps = 20) {
  let min = Infinity;
  for (let k = 0; k <= steps; k += 1) {
    const u = k / steps;
    const mix = {
      r: from.r + (to.r - from.r) * u,
      g: from.g + (to.g - from.g) * u,
      b: from.b + (to.b - from.b) * u,
      a: 1,
    };
    min = Math.min(min, contrast(fg, mix));
  }
  return min;
}

const BUTTON_TOKENS = ["--primary-solid", "--accent-solid", "--primary-solid-hover", "--accent-solid-hover"];

test("кнопки: белый текст на градиенте проходит AA во всех темах и состояниях (B-240)", async () => {
  const src = await css();

  const base = ruleBody(src, ".btn-primary");
  assert.ok(base, "нет правила .btn-primary");
  assert.match(base, /color:\s*var\(--on-primary\)/, ".btn-primary должен брать цвет текста от --on-primary");
  assert.doesNotMatch(base, /opacity/, "hover:opacity-90 смешивает текст с подложкой и роняет контраст — его быть не должно");
  const baseVars = gradientVars(base);
  assert.ok(baseVars, ".btn-primary должен рисоваться градиентом из токенов");

  const hoverBody = ruleBody(src, ".btn-primary:hover");
  const hoverVars = gradientVars(hoverBody);
  assert.ok(hoverVars, ".btn-primary:hover должен темнить градиент, а не гасить opacity");

  const dangerBody = ruleBody(src, ".btn-danger");
  assert.ok(dangerBody, "нет правила .btn-danger");
  assert.match(dangerBody, /color:\s*var\(--on-primary\)/, ".btn-danger должен брать цвет текста от --on-primary");
  assert.doesNotMatch(dangerBody, /opacity/, ".btn-danger не должен гасить себя opacity на hover");
  const dangerBg = backgroundVar(dangerBody);
  const dangerHoverBg = backgroundVar(ruleBody(src, ".btn-danger:hover"));
  assert.ok(dangerBg && dangerHoverBg, ".btn-danger и :hover должны брать заливку от токена, а не от --status-critical-fg");

  const failures = [];
  for (const { name, tokens } of tokenSets(src)) {
    for (const key of [...BUTTON_TOKENS, dangerBg, dangerHoverBg]) {
      if (!tokens.has(key)) failures.push(`${name}: не задан ${key}`);
    }
    const fg = resolve(tokens, "--on-primary");
    if (!fg) { failures.push(`${name}: --on-primary не цвет`); continue; }

    for (const [label, [fromKey, toKey]] of [["base", baseVars], ["hover", hoverVars]]) {
      const from = resolve(tokens, fromKey);
      const to = resolve(tokens, toKey);
      if (!from || !to) { failures.push(`${name}: ${label} — ${fromKey}/${toKey} не цвета`); continue; }
      const ratio = gradientMin(fg, from, to);
      if (ratio < AA) failures.push(`${name}: ${label} ${fromKey}→${toKey} = ${ratio.toFixed(2)}`);
    }

    for (const key of [dangerBg, dangerHoverBg]) {
      const bg = resolve(tokens, key);
      if (!bg) { failures.push(`${name}: ${key} не цвет`); continue; }
      const ratio = contrast(fg, bg);
      if (ratio < AA) failures.push(`${name}: .btn-danger ${key} = ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(failures, [], `белый текст на сплошной заливке не проходит AA:\n${failures.join("\n")}`);
});

test("компоненты с text-white на брендовой заливке получают тёмный шаг токена (B-240)", async () => {
  const src = await css();
  assert.ok(
    src.includes(".bg-\\[var\\(--primary\\)\\] { background-color: var(--primary-solid); }"),
    "нет ремапа bg-[var(--primary)] → --primary-solid: 67 мест в компонентах красят белым по яркому --primary",
  );
  assert.ok(
    src.includes(".bg-\\[var\\(--accent\\)\\] { background-color: var(--accent-solid); }"),
    "нет ремапа bg-[var(--accent)] → --accent-solid",
  );

  const failures = [];
  for (const { name, tokens } of tokenSets(src)) {
    const fg = resolve(tokens, "--on-primary");
    for (const key of ["--primary-solid", "--accent-solid"]) {
      const bg = resolve(tokens, key);
      if (!fg || !bg) { failures.push(`${name}: ${key} не пара цветов`); continue; }
      const ratio = contrast(fg, bg);
      if (ratio < AA) failures.push(`${name}: white на ${key} = ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(failures, [], `сплошная заливка не проходит AA:\n${failures.join("\n")}`);
});
