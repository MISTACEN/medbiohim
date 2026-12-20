#!/usr/bin/env node
/**
 * Codemod палитры (У-173).
 *
 * Обходит src/**\/*.tsx и src/**\/*.ts, находит сырые классы палитры Tailwind
 * (те же правила, что в eslint.config.mjs: medbiohim/no-raw-palette-class и
 * храповик test/design-contract.test.mjs), составляет маппинг «старое → новое»
 * с сохранением вариантов (hover:, dark:, group-hover:, !), и пишет JSON-отчёт
 * + сводку. По умолчанию --dry: файлы источника НЕ меняет.
 *
 * --apply запускать только осознанно и с ручной проверкой diff'а — запуск
 * --apply не выполняется автоматически (значение по умолчанию --dry).
 *
 * Запуск: node scripts/codemod-palette.mjs [--dry] [--apply] [--json <path>]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SRC = path.join(ROOT, "src");

/* Тот же шаблон, что RAW_PALETTE_CLASS в eslint.config.mjs / design-contract тесте,
   но с полным захватом вариантов и «!». */
const RAW_CLASS_RE = new RegExp(
  "(?<![\\w-])((?:[a-z][a-z-]*:)*)(!?)(?:bg|text|border(?:-[trblxy])?|from|via|to|ring(?:-offset)?|fill|stroke|decoration|outline|divide|placeholder|accent|caret)-(?:slate|indigo|blue|emerald|amber|rose|red|green|gray|grey|zinc|violet|purple|teal|orange|pink|sky|cyan|lime|yellow|fuchsia|neutral|stone)-(?:50|[1-9]00)(?:/[0-9]{1,3})?(?![\\w-])",
  "g",
);

/* PALETTE-DECISION (pack-248): R4-R8 — статусные пары, рамки primary, accent, чернильная кнопка.
   Применяются к токену без opacity-модификатора (см. suggest: alpha -> manual-review). */
const R4_RE = /^((?:[a-z][a-z-]*:)*)(!?)(text|bg)-(red|rose|green|emerald|amber|orange|yellow)-(50|[1-9]00)$/;
const R5_RE = /^((?:[a-z][a-z-]*:)*)(!?)(border(?:-(?:t|b|l|r|x|y))?)-(?:indigo|blue|sky)-(50|[1-9]00)$/;
const R6_RE = /^((?:[a-z][a-z-]*:)*)(!?)(border(?:-(?:t|b|l|r|x|y))?)-(?:red|rose)-(50|[1-9]00)$/;
const R7_RE = /^((?:[a-z][a-z-]*:)*)(!?)accent-(?:indigo|blue|sky)-[1-9]00$/;
const R8_RE = /^((?:[a-z][a-z-]*:)*)(!?)bg-(?:slate|gray|zinc|neutral|stone)-(?:700|800|900)$/;
/* R8a: чернильная кнопка — только когда в том же className есть отдельный text-white. */
const TEXT_WHITE_RE = /\btext-white\b(?!\/)/;

const HEX_RE = /(?<![\w-])#[0-9a-fA-F]{3,8}(?![\w-])/g;
const RGB_RE = /(?<![\w-])(?:rgba?|hsla?)\s*\(/g;

function walk(dir, acc = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return acc; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === "__tests__") continue;
      walk(full, acc);
    } else if (/\.(tsx|ts)$/.test(e.name) && !/\.test\./.test(e.name)) acc.push(full);
  }
  return acc;
}

/* ── Маппинг ──────────────────────────────────────────────────────────────
   Гибрид: neutral-семейство -> токены темы; статусы/акцент -> семантические
   токены. Всё остальное — «review» (нужен дизайн-ревью, автозамена не нужна). */
const neturalFamily = /^(slate|gray|grey|zinc|neutral|stone)$/;
const statusMap = {
  emerald: { text: "text-[var(--status-ok-fg)]", bg: "bg-[var(--status-ok-bg)]", ring: "ring-[var(--status-ok-border)]" },
  green: { text: "text-[var(--status-ok-fg)]", bg: "bg-[var(--status-ok-bg)]", ring: "ring-[var(--status-ok-border)]" },
  teal: { text: "text-[var(--status-ok-fg)]", bg: "bg-[var(--status-ok-bg)]", ring: "ring-[var(--status-ok-border)]" },
  amber: { text: "text-[var(--status-warn-fg)]", bg: "bg-[var(--status-warn-bg)]", ring: "ring-[var(--status-warn-border)]" },
  yellow: { text: "text-[var(--status-warn-fg)]", bg: "bg-[var(--status-warn-bg)]", ring: "ring-[var(--status-warn-border)]" },
  orange: { text: "text-[var(--status-warn-fg)]", bg: "bg-[var(--status-warn-bg)]", ring: "ring-[var(--status-warn-border)]" },
  rose: { text: "text-[var(--status-critical-fg)]", bg: "bg-[var(--status-critical-bg)]", ring: "ring-[var(--status-critical-border)]" },
  red: { text: "text-[var(--status-critical-fg)]", bg: "bg-[var(--status-critical-bg)]", ring: "ring-[var(--status-critical-border)]" },
  pink: { text: "text-[var(--status-critical-fg)]", bg: "bg-[var(--status-critical-bg)]", ring: "ring-[var(--status-critical-border)]" },
  blue: { text: "text-[var(--primary)]", bg: "bg-[var(--primary-soft)]", ring: "ring-[var(--primary)]" },
  indigo: { text: "text-[var(--primary)]", bg: "bg-[var(--primary-soft)]", ring: "ring-[var(--primary)]" },
  sky: { text: "text-[var(--primary)]", bg: "bg-[var(--primary-soft)]", ring: "ring-[var(--primary)]" },
  cyan: { text: "text-[var(--primary)]", bg: "bg-[var(--primary-soft)]", ring: "ring-[var(--primary)]" },
  lime: { text: "text-[var(--status-pending-fg)]", bg: "bg-[var(--status-pending-bg)]", ring: "ring-[var(--status-pending-border)]" },
  violet: { text: "text-[var(--accent)]", bg: "bg-[var(--primary-soft)]", ring: "ring-[var(--accent)]" },
  purple: { text: "text-[var(--accent)]", bg: "bg-[var(--primary-soft)]", ring: "ring-[var(--accent)]" },
  fuchsia: { text: "text-[var(--accent)]", bg: "bg-[var(--primary-soft)]", ring: "ring-[var(--accent)]" },
};

function shadeOf(classToken) {
  const m = classToken.match(/-(\d{2,3})(?:\/|$)/);
  return m ? Number(m[1]) : NaN;
}

function familyOf(classToken) {
  const parts = classToken.split(/[-/:]/);
  // token like "group-hover:text-slate-700" -> find family token in middle
  // after stripping variant chain (handled earlier, so token starts at utility)
  return parts.find((p) => /^(slate|indigo|blue|emerald|amber|rose|red|green|gray|grey|zinc|violet|purple|teal|orange|pink|sky|cyan|lime|yellow|fuchsia|neutral|stone)$/.test(p)) || null;
}

function utilityOf(classToken) {
  // first utility segment, e.g. "bg", "text", "border-t", "from", "to", "ring-offset", "fill", ...
  const seg = classToken.replace(/^(!?)(?:[a-z][a-z-]*:)*/, "").split("-")[0];
  return seg;
}

function suggest(token, ctx = "") {
  // token = e.g. "dark:!bg-slate-100/50"
  const variantAndBang = /^((?:[a-z][a-z-]*:)*)(!?)/.exec(token);
  const prefix = variantAndBang ? variantAndBang[1] : "";
  const bang = variantAndBang && variantAndBang[2] ? "!" : "";
  const rest = token.slice(variantAndBang ? variantAndBang[0].length : 0);
  const opacityPart = /\/(\d{1,3})$/.exec(rest);
  const base = opacityPart ? rest.slice(0, opacityPart.index) : rest;
  const alpha = opacityPart ? `/${opacityPart[1]}` : "";
  const utility = utilityOf(base);
  const family = familyOf(base);
  const shade = shadeOf(base);

  const isText = utility === "text";
  const isBg = utility === "bg";
  const isBorder = utility === "border";
  const isGradient = ["from", "via", "to"].includes(utility);
  const isRing = utility === "ring" || utility === "ring-offset";
  const isStatus = statusMap[family];
  const isNetural = neturalFamily.test(family);

  // Всё с opacity-модификатором — требует ручной проверки (var(--x)/opacity).
  if (alpha) {
    return { suggestion: null, status: "manual-review", reason: "opacity-модификатор: не авто-замена, см. комментарий к токенам" };
  }

  const isBrandBlue = family === "indigo" || family === "blue" || family === "sky";
  const hasHover = prefix.includes("hover:");

  // R2: сплошная бренд-заливка bg-{indigo,blue,sky}-{500,600,700} -> --primary-solid
  // (проверяется раньше R1/статусной ветки, иначе bg-indigo-600 уедет в --primary-soft).
  if (isBg && isBrandBlue && (shade === 500 || shade === 600 || shade === 700)) {
    return {
      suggestion: bang + (hasHover ? "bg-[var(--primary-solid-hover)]" : "bg-[var(--primary-solid)]"),
      status: "proposed",
      reason: hasHover ? "R2: сплошная бренд-заливка (hover) -> --primary-solid-hover" : "R2: сплошная бренд-заливка -> --primary-solid",
    };
  }

  // R3: сплошная статусная красно-заливка bg-{red,rose}-{500,600,700} -> --danger-solid(-hover).
  if (isBg && (family === "red" || family === "rose") && (shade === 500 || shade === 600 || shade === 700)) {
    return {
      suggestion: bang + (hasHover ? "bg-[var(--danger-solid-hover)]" : "bg-[var(--danger-solid)]"),
      status: "proposed",
      reason: hasHover ? "R3: сплошная danger-заливка (hover) -> --danger-solid-hover" : "R3: сплошная danger-заливка -> --danger-solid",
    };
  }

  // R4: статусные пары text|bg-{red,rose,green,emerald,amber,orange,yellow}-{50..900}.
  // Сплошные заливки 500-700 уже забрали R3 (red/rose) и R2 (бренд); рамки — R6.
  // orange && text -> --status-warn-fg: --warning на светлой карточке даёт 2.15:1 (D2).
  const r4 = R4_RE.exec(token);
  if (r4) {
    const fam = r4[4];
    const role = fam === "red" || fam === "rose" ? "critical" : fam === "green" || fam === "emerald" ? "ok" : "warn";
    const ut = r4[3];
    const tok = ut === "bg" ? `bg-[var(--status-${role}-bg)]` : `text-[var(--status-${role}-fg)]`;
    return { suggestion: `${r4[2]}${tok}`, status: "proposed", reason: `R4: статусный ${ut} -> --status-${role}-${ut === "bg" ? "bg" : "fg"}` };
  }

  // R5: рамки primary — focus: и сильные (>=400) -> --primary (3.32-5.17:1, WCAG 2.4.7),
  // мягкие (<=300) -> --primary-border (декоративная пара к --primary-soft).
  const r5 = R5_RE.exec(token);
  if (r5) {
    const pre = r5[1];
    const shade = Number(r5[4]);
    const strong = pre.includes("focus:") || shade >= 400;
    return {
      suggestion: `${r5[2]}${r5[3]}-[var(${strong ? "--primary" : "--primary-border"})]`,
      status: "proposed",
      reason: strong ? "R5: сильная/focus рамка бренда -> --primary" : "R5: мягкая рамка бренда -> --primary-border",
    };
  }

  // R6: статусные рамки — тонкая обводка (<=300) -> --status-critical-border,
  // толстая/насыщенная (>=400, напр. border-l-4) -> --status-critical-fg.
  const r6 = R6_RE.exec(token);
  if (r6) {
    const strong = Number(r6[4]) >= 400;
    return {
      suggestion: `${r6[2]}${r6[3]}-[var(${strong ? "--status-critical-fg" : "--status-critical-border"})]`,
      status: "proposed",
      reason: strong ? "R6: сильная статусная рамка -> --status-critical-fg" : "R6: тонкая статусная рамка -> --status-critical-border",
    };
  }

  // R7: нативный чекбокс/радио — accent-indigo-600 -> accent-[var(--primary)].
  const r7 = R7_RE.exec(token);
  if (r7) {
    return { suggestion: `${r7[2]}accent-[var(--primary)]`, status: "proposed", reason: "R7: accent бренда -> --primary" };
  }

  // R8a: «чернильная» вторичная сплошная кнопка bg-{slate,gray,zinc,neutral,stone}-{700,800,900}
  // — только без dark: в префиксе и когда в том же className есть отдельный text-white.
  // Без text-white (подложка под изображение/подпись) остаётся manual-review.
  const r8 = R8_RE.exec(token);
  if (r8 && !r8[1].includes("dark:") && TEXT_WHITE_RE.test(ctx)) {
    const shade = Number(/(?:700|800|900)$/.exec(token)[0]);
    const isHover = r8[1].includes("hover:");
    const tok = isHover && shade === 700 ? "var(--ink-solid-hover)" : "var(--ink-solid)";
    return {
      suggestion: `${r8[2]}bg-[${tok}]`,
      status: "proposed",
      reason: isHover && shade === 700 ? "R8a: чернильная кнопка (hover) -> --ink-solid-hover" : "R8a: чернильная кнопка -> --ink-solid",
    };
  }

  // R1: брендовый текст (все оттенки) -> --primary; мягкий брендовый фон (<=300) -> --primary-soft.
  if (isBrandBlue) {
    if (isText) {
      return { suggestion: bang + "text-[var(--primary)]", status: "proposed", reason: "R1: брендовый текст -> --primary" };
    }
    if (isBg && shade <= 300) {
      return { suggestion: bang + "bg-[var(--primary-soft)]", status: "proposed", reason: "R1: мягкий брендовый фон -> --primary-soft" };
    }
  }

  // Нейтральный текст: тёмные оттенки (>=700) -> --text, остальные -> --muted.
  if (isText && isNetural && shade >= 700) {
    return { suggestion: bang + "text-[var(--text)]", status: "proposed", reason: "neutral text, shade>=700 -> --text" };
  }
  if (isText && isNetural) {
    return { suggestion: bang + "text-[var(--muted)]", status: "proposed", reason: "neutral text, shade<700 -> --muted" };
  }

  // Нейтральный фон: светлые -> surface-muted
  if (isBg && isNetural && shade <= 300) {
    return { suggestion: bang + "bg-[var(--surface-muted)]", status: "proposed", reason: "neutral bg, light shade -> --surface-muted" };
  }
  if (isBg && isNetural) {
    return { suggestion: bang + "bg-[var(--card)]", status: "manual-review", reason: "neutral bg, dark shade: не уверен в семантике (карточка/сайдбар)" };
  }

  // Нейтральный border: -> --border (сохраняем сторону t/b/l/r/x/y)
  if (isBorder && isNetural) {
    const side = /^border(-[trblxy])/.exec(base);
    const sideSuffix = side ? side[1] : "";
    return { suggestion: bang + `border${sideSuffix}-[var(--border)]`, status: "proposed", reason: "neutral border -> --border" };
  }

  // Статусные тона
  if (isStatus && (isText || isBg)) {
    const sty = isText ? "text" : "bg";
    const suggestionKey = sty === "text" ? "text" : "bg";
    return {
      suggestion: bang + statusMap[family][suggestionKey],
      status: "manual-review",
      reason: "статусный оттенок: проверьте, что это именно статус, а не случайный цвет",
    };
  }

  // Градиенты (from/via/to) — не авто-замена, нужны токены hero-from/hero-to
  if (isGradient) {
    return { suggestion: null, status: "manual-review", reason: "градиент: заменить на токены --hero-from/--hero-to или готовый gradient-токен — вручную" };
  }

  // Всё остальное (ring/decoration/outline/divide/placeholder/accent/caret/fill/stroke/shadow/border-t/...) — вручную
  return { suggestion: null, status: "manual-review", reason: `утилита «${utility}» не покрыта безопасным маппингом` };
}

function buildMapping(token, ctx = "") {
  // сохраняем варианты; bang переносится в suggested class
  const variant = /^((?:[a-z][a-z-]*:)*)(!?)/.exec(token);
  const prefix = variant ? variant[1] : "";
  const res = suggest(token, ctx);
  if (!res.suggestion) return { token, suggestion: null, status: res.status, reason: res.reason };
  return { token, suggestion: prefix + res.suggestion, status: res.status, reason: res.reason };
}

/* ── Основной проход ─────────────────────────────────────────────────────── */
const args = process.argv.slice(2);
const applyMode = args.includes("--apply");
const jsonPathIdx = args.indexOf("--json");
const jsonPath = jsonPathIdx !== -1 ? args[jsonPathIdx + 1] : null;
const onlyIdx = args.indexOf("--only");
const onlyScopes = onlyIdx !== -1 && args[onlyIdx + 1] ? args[onlyIdx + 1].split(",").map((s) => s.trim()).filter(Boolean) : [];

const files = walk(SRC);
const perFile = [];
const classStats = new Map();
let totalMatches = 0;
let hexTotal = 0, rgbTotal = 0;

for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split("\n");
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  const fileHits = [];
  const seen = new Map(); // normalized token -> first index

  let m;
  const re = new RegExp(RAW_CLASS_RE.source, "g");
  while ((m = re.exec(text))) {
    const matched = m[0];
    const lineNo = text.slice(0, m.index).split("\n").length;
    const fileLine = lines[lineNo - 1] || "";
    const dynamic = fileLine.includes("${") || fileLine.includes("interpolate");
    const mapping = buildMapping(matched, fileLine);
    fileHits.push({ token: matched, line: lineNo, dynamic, ...mapping });
    totalMatches++;
    const key = matched;
    const stat = classStats.get(key) || { count: 0, sampleFile: rel, suggestion: mapping.suggestion, status: mapping.status, reason: mapping.reason };
    stat.count++;
    classStats.set(key, stat);
  }
  const hexMatches = text.match(HEX_RE) || [];
  const rgbMatches = text.match(RGB_RE) || [];
  hexTotal += hexMatches.length;
  rgbTotal += rgbMatches.length;
  if (fileHits.length || hexMatches.length || rgbMatches.length) {
    perFile.push({ file: rel, classHits: fileHits.length, hexHits: hexMatches.length, rgbHits: rgbMatches.length, hits: fileHits });
  }
}

perFile.sort((a, b) => b.classHits - a.classHits);
const top20 = [...classStats.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 20);
const dynamicHits = perFile.flatMap((f) => f.hits.filter((h) => h.dynamic));
const proposed = perFile.flatMap((f) => f.hits).filter((h) => h.status === "proposed");
const manualReview = perFile.flatMap((f) => f.hits).filter((h) => h.status === "manual-review");

const summary = {
  generatedAt: new Date().toISOString(),
  scope: "src/**/*.tsx/ts (excl. __tests__, *.test.*)",
  totalFilesScanned: files.length,
  filesWithHits: perFile.length,
  totalClassHits: totalMatches,
  totalHexHits: hexTotal,
  totalRgbHits: rgbTotal,
  uniqueClassNames: classStats.size,
  proposedCount: proposed.length,
  manualReviewCount: manualReview.length,
  dynamicLineHits: dynamicHits.length,
  top20: top20.map(([token, s]) => ({ token, count: s.count, sampleFile: s.sampleFile, suggestion: s.suggestion, status: s.status, reason: s.reason })),
  topFiles: perFile.slice(0, 15).map((f) => ({ file: f.file, classHits: f.classHits, hexHits: f.hexHits, rgbHits: f.rgbHits })),
};

console.log("=== codemod-palette (У-173) —", applyMode ? "--apply" : "--dry", "===");
console.log(`Файлов просканировано: ${summary.totalFilesScanned} | файлов с попаданиями: ${summary.filesWithHits}`);
console.log(`Классов-палитры: ${summary.totalClassHits} (уникальных имён: ${summary.uniqueClassNames}) | hex: ${summary.totalHexHits} | rgb/hsl: ${summary.totalRgbHits}`);
console.log(`Предлагается авто-замену: ${summary.proposedCount} | manual-review: ${summary.manualReviewCount} | динамических строк: ${summary.dynamicLineHits}`);
console.log("\nТоп-20 классов:");
for (const row of summary.top20) {
  const sug = row.suggestion ?? "(manual-review)";
  console.log(`  ${String(row.count).padStart(5)}  ${row.token.padEnd(48)} → ${sug}  [${row.status}]`);
}
console.log("\nТоп-15 файлов:");
for (const f of summary.topFiles) {
  console.log(`  ${String(f.classHits).padStart(5)} class  ${String(f.hexHits).padStart(4)} hex  ${String(f.rgbHits).padStart(3)} rgb   ${f.file}`);
}

const out = { meta: { ...summary, note: "По умолчанию --dry: файлы не изменены" }, files: perFile };
if (jsonPath) {
  fs.writeFileSync(jsonPath, JSON.stringify(out, null, 2));
  console.log(`\nJSON-отчёт записан: ${jsonPath}`);
}

if (applyMode) {
  // --apply: заменяем только proposed-хиты; строки с ${}/interpolate (dynamic) пропускаем;
  // --only <prefix,...> ограничивает область (rel-пути src/**).
  let filesChanged = 0;
  let appliedReplacements = 0;
  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, "/");
    if (onlyScopes.length && !onlyScopes.some((s) => rel.startsWith(s))) continue;
    const text = fs.readFileSync(file, "utf8");
    const lines = text.split("\n");
    let changed = false;
    const newLines = lines.map((line) => {
      if (line.includes("${") || line.includes("interpolate")) return line; // dynamic: не трогаем
      const re = new RegExp(RAW_CLASS_RE.source, "g");
      const next = line.replace(re, (matched) => {
        const mapping = buildMapping(matched, line);
        if (mapping.status !== "proposed" || !mapping.suggestion) return matched;
        appliedReplacements++;
        return mapping.suggestion;
      });
      if (next !== line) changed = true;
      return next;
    });
    if (changed) {
      fs.writeFileSync(file, newLines.join("\n"));
      filesChanged++;
    }
  }
  console.log(`\n--apply: заменено ${appliedReplacements} в ${filesChanged} файлах${onlyScopes.length ? `; область: ${onlyScopes.join(", ")}` : ""}`);
}
