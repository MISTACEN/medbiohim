import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/**
 * B-172: выбранная карточка красилась светлым литералом (bg-indigo-50), а текст
 * идёт от темы (`var(--text)` = #E5E7EB в тёмной) — контраст 1.18:1, название
 * формата не читается. Поверхности выбора обязаны брать --primary-soft.
 *
 * Гейт узкий намеренно: `bg-white` как «бумага» в мини-примерах допустим, а
 * сплошной запрет светлых фонов — отдельная задача (в тренажёрах таких мест 34).
 */
const ROOT = path.resolve(import.meta.dirname, "..");
const DIR = path.join(ROOT, "src/components/settings");
const BANNED = /(?:^|[\s"`])(?:hover:)?bg-indigo-(?:50|100)(?![\w-])/;

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(full)));
    else if (/\.tsx$/.test(e.name) && !e.name.includes(".test.")) out.push(full);
  }
  return out;
}

test("в настройках поверхности выбора идут от темы, а не от светлого литерала", async () => {
  const offenders = [];
  for (const file of await walk(DIR)) {
    const src = await readFile(file, "utf8");
    for (const [i, line] of src.split("\n").entries()) {
      if (!/className=/.test(line)) continue;
      if (BANNED.test(line)) offenders.push(`${path.relative(ROOT, file)}:${i + 1}`);
    }
  }
  assert.deepEqual(offenders, [], `светлый фон в интерактиве настроек:\n${offenders.join("\n")}`);
});

test("карточка формата тестов использует класс темы", async () => {
  const src = await readFile(path.join(ROOT, "src/components/settings/TestLayoutCard.tsx"), "utf8");
  assert.match(src, /layout-option/, "ожидался класс .layout-option");
  assert.doesNotMatch(src, /bg-indigo-50/, "литерал bg-indigo-50 вернёт B-172");
  const css = await readFile(path.join(ROOT, "src/app/globals.css"), "utf8");
  assert.match(css, /\.layout-option\[data-active="true"\]\s*\{[^}]*background:\s*var\(--primary-soft\)/,
    "активное состояние должно брать --primary-soft");
});

/* ── У-174: светлые подложки во всём UI — baseline с причинами ───────────
   Гейты выше узкие: этот файл смотрит только `src/components/settings` и
   только `bg-indigo-50/100`, `theme-contrast` — 14 файлов из THEMED_CONTROLS.
   Здесь — `src/app` и `src/components` целиком. Светлый палитровый фон
   (`bg-<цвет>-50/100/200`) — дефект тёмной темы («светлый остров» с текстом от
   темы), кроме двух случаев:
     1) класс перекрашивает слой тёмной темы в globals.css (`.dark :where(...)`
        или `html.dark ...`) — тогда это не литерал, а ремап;
     2) на той же строке есть `dark:bg-...` — литерал гасится вариантом `dark:`.
   Файлы, где такие литералы ещё остались, перечислены ниже с причиной и
   счётчиком-храповиком: счёт в файле расти не может, новый файл в список не
   попадёт (сначала перевод на токены: --status-*-bg/fg, --primary-soft,
   --surface/--surface-muted, --surface-accent). Причины — для координатора:
   это долг, а не разрешение. */

const UI_DIRS = ["src/app", "src/components"];

/** Светлые палитровые подложки (50/100/200), включая ховеры и прозрачность. */
const LIGHT_SURFACE =
  /\b(?:hover:|focus:|active:|group-hover:|dark:)?bg-(?:indigo|blue|sky|violet|green|emerald|amber|orange|yellow|red|rose|pink|fuchsia|purple|teal|cyan)-(?:50|100|200)(?:\/[0-9]+)?\b/g;

/** Та же строка несёт dark:-пару — литерал в тёмной теме не сработает. */
const DARK_BG_PAIR = /(?:^|[\s"'`:])dark:bg-/;

/** Инлайн-стиль (`style={{ ... }}`) и цветовой литерал внутри него. */
const INLINE_STYLE = /style=\{\{([\s\S]*?)\}\}/g;
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/g;

/** .ts/.tsx под src/app и src/components, кроме тестов и сторис. */
async function walkUi(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "__tests__" || e.name === "node_modules") continue;
      out.push(...(await walkUi(full)));
    } else if (/\.(tsx|ts)$/.test(e.name) && !e.name.includes(".test.") && !e.name.includes(".stories.")) {
      out.push(full);
    }
  }
  return out;
}

/** Классы, которые слой тёмной темы в globals.css перекрашивает своими токенами. */
async function darkRemapClasses() {
  const css = await readFile(path.join(ROOT, "src/app/globals.css"), "utf8");
  const out = new Set();
  for (const block of css.matchAll(/(?:\.dark|html\.dark)[^{]*\{/g)) {
    for (const cls of block[0].matchAll(/\.((?:[a-z-]+\\\/)?[a-zA-Z0-9\\:_\[\]\(\)\/.-]+)/g)) {
      out.add(cls[1].replace(/\\\//g, "/").replace(/\\:/g, ":"));
    }
  }
  return out;
}

/** Baseline-исключения: файл → причина и зафиксированный счёт (20.12.2026). */
const LIGHT_SURFACE_BASELINE = {
  "src/app/extension/page.tsx": { count: 2, reason: "тоны карточек расширения (sky-50/violet-50) → --surface-accent/--primary-soft" },
  "src/components/admin/panels/model.ts": { count: 1, reason: "бейдж категории заявки sky-50 → --status-info-bg/-fg" },
  "src/components/admin/PreparationSubmissions.tsx": { count: 1, reason: "плашка ошибки red-50 → --status-critical-bg/-fg" },
  "src/components/admin/tests-hub/TestImportReview.tsx": { count: 3, reason: "итог импорта green-50/red-50 и подсказка blue-50 → --status-ok/critical/info-*" },
  "src/components/admin/tests-hub/TestImportUpload.tsx": { count: 1, reason: "плашка ошибки загрузки red-50 → --status-critical-bg/-fg" },
  "src/components/admin/TrainerCardEditor.tsx": { count: 1, reason: "ошибка red-50 → --status-critical-bg/-fg" },
  "src/components/attestations/AttestationRunner.tsx": { count: 2, reason: "метка «тест» sky-50 → --status-info-bg / --primary-soft" },
  "src/components/cards/PacksPanel.tsx": { count: 2, reason: "две плашки ошибки red-50 → --status-critical-bg/-fg" },
  "src/components/cards/SrsReview.tsx": { count: 2, reason: "чип серии orange-100 → --status-warn-bg; ошибка red-50 → --status-critical-bg" },
  "src/components/labs/SimulationRunner.tsx": { count: 1, reason: "плашка ошибки red-50 → --status-critical-bg/-fg" },
  "src/components/library/UserFiles.tsx": { count: 1, reason: "плашка ошибки red-50 → --status-critical-bg/-fg" },
  "src/components/settings/AiModelSettings.tsx": { count: 1, reason: "плашка ошибки red-50 → --status-critical-bg/-fg" },
  "src/components/trainers/DiagnosticumStats.tsx": { count: 1, reason: "светлый блок orange-50 → --surface-muted / --status-warn-bg" },
  "src/components/trainers/MyPreparations.tsx": { count: 1, reason: "плашка ошибки red-50 → --status-critical-bg/-fg" },
  "src/components/trainers/SubjectTrainersHub.tsx": { count: 2, reason: "чип серии orange-100 → --status-warn-bg; ошибка red-50 → --status-critical-bg" },
  "src/components/trainers/TrainerStatsCard.tsx": { count: 1, reason: "светлый блок orange-50 → --surface-muted / --status-warn-bg" },
  "src/components/ui/LoadingBar.tsx": { count: 1, reason: "декоративная полоса загрузки indigo-100/70 без текста → var(--primary-soft)" },
  "src/components/university/DepartmentsCatalog.tsx": { count: 1, reason: "ховер карточки sky-50/40 → --primary-soft" },
  "src/components/university/ExamQuestionsIndex.tsx": { count: 3, reason: "подсветка sky-50/60, sky-100 и ховер sky-100 → --primary-soft / --surface-accent" },
  "src/components/university/format.ts": { count: 2, reason: "тоны факультетов violet-50/sky-50 → --surface-accent / --primary-soft" },
  "src/components/university/OzizCatalog.tsx": { count: 1, reason: "бейдж факультета sky-50 → --status-info-bg/-fg" },
  "src/components/university/UniversityHero.tsx": { count: 1, reason: "светлый блок violet-50/60 → --surface / --surface-accent" },
};

/** Baseline-исключения для цветовых литералов в инлайн-стилях (style={{…}}). */
const INLINE_COLOR_BASELINE = {
  "src/app/global-error.tsx": { count: 10, reason: "страница глобальной ошибки рендерится вместо layout: CSS-токены темы недоступны, стили инлайновые" },
  "src/app/login/page.tsx": { count: 3, reason: "светлый градиент обложки входа #f0f7f4/#f8fafc/#eef2ff — известный светлый остров тёмной темы, нужен градиент от --background" },
  "src/app/opengraph-image.tsx": { count: 3, reason: "OG-картинка для соцсетей (ImageResponse): вне браузера и вне темы" },
  "src/components/layout/MobileNav.tsx": { count: 1, reason: "rgba-тень нижнего меню — тёмная, годится в обеих темах" },
  "src/components/layout/TopBar.tsx": { count: 1, reason: "градиент аватара #1e40af→var(--primary-solid): тёмно-синий, читается в обеих темах" },
  "src/components/media/ImageLightbox.tsx": { count: 25, reason: "полноэкранный просмотрщик: намеренно тёмная подложка и оверлеи независимо от темы" },
  "src/components/schedule/ScheduleCard.tsx": { count: 1, reason: "rgba-тень карточки — тёмная, годится в обеих темах" },
  "src/components/settings/ThemesSection.tsx": { count: 2, reason: "превью темы: литерал — образец палитры, осмыслен" },
  "src/components/trainers/HistologyMaterials.tsx": { count: 1, reason: "тёмный оверлей просмотрщика rgba(15,23,42,.92)" },
  "src/components/trainers/TrainerImageViewer.tsx": { count: 2, reason: "тёмные оверлеи просмотрщика rgba(15,23,42,.92)" },
};

test("светлые литералы подложки в src/app и src/components — только по baseline (У-174)", async () => {
  const remapped = await darkRemapClasses();
  assert.ok(remapped.size >= 20, `слой перекраски тёмной темы в globals.css не разобран: классов ${remapped.size}`);

  const found = new Map();
  for (const scope of UI_DIRS) {
    for (const file of await walkUi(path.join(ROOT, scope))) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const hits = [];
      for (const [i, line] of (await readFile(file, "utf8")).split("\n").entries()) {
        if (DARK_BG_PAIR.test(line)) continue;
        for (const m of line.matchAll(LIGHT_SURFACE)) {
          const base = m[0].replace(/^(?:hover:|focus:|active:|group-hover:|dark:)/, "");
          if (remapped.has(base)) continue;
          hits.push(`${rel}:${i + 1} ${m[0]}`);
        }
      }
      if (hits.length) found.set(rel, hits);
    }
  }

  const failures = [];
  for (const [rel, hits] of found) {
    const budget = LIGHT_SURFACE_BASELINE[rel];
    if (!budget) failures.push(`новый светлый литерал (${hits.length}): ${hits.join("; ")}`);
    else if (hits.length > budget.count) failures.push(`${rel}: ${hits.length} при baseline ${budget.count} — ${hits.join("; ")}`);
  }
  for (const rel of Object.keys(LIGHT_SURFACE_BASELINE)) {
    if (!existsSync(path.join(ROOT, rel))) failures.push(`${rel}: файла больше нет — уберите из LIGHT_SURFACE_BASELINE`);
  }

  const total = [...found.values()].reduce((n, hits) => n + hits.length, 0);
  assert.deepEqual(
    failures,
    [],
    `светлые подложки вне baseline (в тёмной теме — светлый остров); переведите на токены темы (всего сейчас ${total}, baseline ${Object.values(LIGHT_SURFACE_BASELINE).reduce((n, b) => n + b.count, 0)}):\n${failures.join("\n")}`,
  );
});

test("цветовые литералы в инлайн-стилях src/app и src/components — только по baseline (У-174)", async () => {
  const found = new Map();
  for (const scope of UI_DIRS) {
    for (const file of await walkUi(path.join(ROOT, scope))) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const src = await readFile(file, "utf8");
      const hits = [];
      for (const block of src.matchAll(INLINE_STYLE)) {
        const firstLine = src.slice(0, block.index).split("\n").length;
        for (const lit of block[1].matchAll(COLOR_LITERAL)) {
          const line = firstLine + (block[1].slice(0, lit.index).match(/\n/g) || []).length;
          hits.push(`${rel}:${line} ${lit[0].replace(/\s*\($/, "(...)")}`);
        }
      }
      if (hits.length) found.set(rel, hits);
    }
  }

  const failures = [];
  for (const [rel, hits] of found) {
    const budget = INLINE_COLOR_BASELINE[rel];
    if (!budget) failures.push(`новый инлайн-литерал (${hits.length}): ${hits.join("; ")}`);
    else if (hits.length > budget.count) failures.push(`${rel}: ${hits.length} при baseline ${budget.count} — ${hits.join("; ")}`);
  }
  for (const rel of Object.keys(INLINE_COLOR_BASELINE)) {
    if (!existsSync(path.join(ROOT, rel))) failures.push(`${rel}: файла больше нет — уберите из INLINE_COLOR_BASELINE`);
  }

  assert.deepEqual(
    failures,
    [],
    `цветовые литералы в инлайн-стилях вне baseline (цвет — из токенов темы: var(--text), var(--card), --status-*):\n${failures.join("\n")}`,
  );
});
