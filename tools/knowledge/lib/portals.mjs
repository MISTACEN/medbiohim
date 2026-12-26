/**
 * Портал: `seeds/content/portals/**` -> чанки.
 *
 * Это не markdown: там готовые банки вопросов (`questions`, `tests[].questions[]`),
 * билеты (`tickets`, `ticket-banks/*.json`), шпаргалка (`cheatHtml`) и архивные
 * конспекты (`items[].html`). Индексу нужен текст с ответом — это эталон для
 * тьютора: студент спрашивает «норма гемоглобина у женщин», а в индексе лежит
 * вопрос с верным вариантом.
 *
 * Правила:
 *  - один вопрос — один чанк (`Вопрос: … / Варианты / Ответ / Пояснение`),
 *    короткие вопросы не склеиваем: ответ должен находиться целиком;
 *  - вопрос длиннее лимита режется, продолжение получает `#2`;
 *  - шпаргалка и HTML-конспекты сначала превращаются в текст (lib/html.mjs),
 *    потом режутся как обычный текст;
 *  - ничего не дописываем: только поля файла.
 *
 * Предмет берём из данных (`subjectId`), а где его нет — из явной таблицы
 * файл -> предмет (легаси-порталы её не содержат). Раздел — из банка: у
 * физиологии тема вопроса совпадает с разделом страницы (`Кровь` ->
 * `krov-endokrin`), у остальных портал — отдельный раздел `portal`.
 *
 * Ссылки проверены по коду (`src/lib/portalContent.ts`, `SubjectPortalPanels.tsx`,
 * `LegacyMCTests`, `TicketGenerator`):
 *  - MC-банк — `/subjects/<slug>?tab=portal&mc=<bankId>` (LegacyMCTests читает `mc`);
 *  - sdf/ХОБА/паразитология/архивные лекции — `/subjects/<slug>?tab=portal`;
 *  - билеты — `/subjects/<slug>?tab=attestations&kind=exam` (ExamKindPanel -> TicketGenerator);
 *  - рецепты — `/subjects/latin?tab=latin` (LatinArea).
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { htmlToText } from "./html.mjs";
import { MAX_CHUNK, chunkText, splitLongBlock } from "./text.mjs";

export const PORTALS_DIR = "seeds/content/portals";

/** Файл портала -> предмет, когда в самом JSON предмета нет. */
const FILE_SUBJECTS = {
  "chem-sdf.json": "inorganic_chemistry",
  "hoba-extra.json": "inorganic_chemistry",
  "hoba-practical.json": "inorganic_chemistry",
  "hoba-tasks.json": "inorganic_chemistry",
  "hoba-theory.json": "inorganic_chemistry",
  "latin-recipes.json": "latin",
  "parasitology-tests.json": "biology",
  "lectures-bio.json": "biology",
  "lectures-chem.json": "chemistry",
  "lectures-chem-organic.json": "chemistry",
  "lectures-english.json": "english",
  "lectures-hist.json": "histology",
  "lectures-history.json": "history",
  "lectures-latin.json": "latin",
  // SUBJ-NORMALIZE этап 2 (26.12): контейнер math погашен, его контент ушёл в
  // математический_анализ. В индексе знаний ключ предмета — латиница (worker
  // /knowledge/:subject и id чанков допускают только [a-z0-9_-]), поэтому
  // транслитерируем slug предмета: математический_анализ → matematicheskiy_analiz.
  "lectures-math.json": "matematicheskiy_analiz",
  "lectures-phys.json": "physics",
  // SUBJ-NORMALIZE этап 2 (26.12): MC-банки физики/математики переехали в свои
  // дисциплины (SQL: subjects), в JSON остался старый subjectId — ведём по файлу.
  "mc-math-math-derivatives-basic.json": "matematicheskiy_analiz",
  "mc-math-math-vectors-basic.json": "matematicheskiy_analiz",
  "mc-physics-phys-mech.json": "mechanics_electricity",
  "mc-physics-phys-optics.json": "optics",
};

/** Билетный банк: имя файла = канонический slug предмета. */
const TICKET_SUBJECTS = {
  biology: "biology",
  histology: "histology",
  history: "history",
  inorganic_chemistry: "inorganic_chemistry",
  math: "matematicheskiy_analiz",
  organic_chemistry: "chemistry",
  physics: "physics",
  physiology: "physiology",
};

/** Служебные файлы: оглавление банков, а не знание. */
const SKIP_FILES = new Set(["mc-index.json", "ticket-banks/index.json"]);

/** Тема вопроса физиологии -> раздел страницы предмета (id шарда). */
const PHYSIOLOGY_TOPICS = [
  ["кров", "krov-endokrin"],
  ["сердеч", "serdce"],
  ["кровообращ", "serdce"],
  ["пищевар", "pishchevarenie"],
  ["дыхат", "dyhanie"],
  ["выдел", "dyhanie"],
  ["возбудим", "vozbudimye"],
  ["сенсор", "sensornye"],
  ["центральн", "cns"],
  ["цнс", "cns"],
];

const KINDS = {
  question: "portal-question",
  ticket: "portal-ticket",
  cheat: "portal-cheat",
  lecture: "portal-lecture",
  table: "portal-table",
  recipe: "portal-recipe",
};

const SECTION_TITLES = {
  portal: "Портал",
  lectures: "Лекции",
  materials: "Материалы",
};

export function portalSectionTitle(sectionId) {
  return SECTION_TITLES[sectionId] ?? sectionId;
}

/** Раздел физиологии по теме банка: «Кровь» -> krov-endokrin. */
export function physiologySectionForTopic(topic) {
  const value = String(topic ?? "").toLowerCase();
  if (!value) return "portal";
  for (const [needle, section] of PHYSIOLOGY_TOPICS) {
    if (value.includes(needle)) return section;
  }
  return "portal";
}

function clean(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Значение поля портала -> текст. Часть банков (ХОБА, sdf) хранит ответ
 * готовой HTML-вёрсткой (`<strong>`, `<br>`, списки) — теги в индексе не нужны.
 * Порог «похоже на тег» щадит математику: `P < 0,05` остаётся как есть.
 */
function plain(value) {
  const text = String(value ?? "");
  return /<[a-z/][^>]*>/i.test(text) ? htmlToText(text) : clean(text);
}

/** id без пробелов и `#`: он попадает в ключ чанка. */
function slugId(value) {
  return clean(value)
    .replace(/[\s#]+/g, "-")
    .replace(/[^\w.:/-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function subjectOf(rel, data) {
  const fileName = path.basename(rel);
  if (rel.startsWith("ticket-banks/")) {
    const stem = path.basename(fileName, ".json");
    return TICKET_SUBJECTS[stem] ?? stem;
  }
  if (FILE_SUBJECTS[fileName]) return FILE_SUBJECTS[fileName];
  const declared = clean(data?.subjectId);
  if (declared) return declared;
  return "portal";
}

function portalUrl(subject, { mc } = {}) {
  const base = `/subjects/${encodeURIComponent(subject)}?tab=portal`;
  return mc ? `${base}&mc=${encodeURIComponent(mc)}` : base;
}

/**
 * Предметы, у которых ссылка `&mc=` рабочая: вкладка «Портал» рисует
 * LegacyMCTests (`LEGACY_PORTALS[...].mcSubjectIds` + `LEGACY_TEST_FEEDS` в
 * `src/lib/portalContent.ts`). После этапа 2 (26.12) это химия и история;
 * у механики/оптики/математического анализа MC-банки ушли в сильный движок
 * (там `&mc=` не нужен), физика-контейнер легаси-ленту не показывает.
 */
const MC_PORTAL_SUBJECTS = new Set(["chemistry", "history"]);

/** Легаси-конспекты живут не в «Портале», а в своей вкладке (LatinArea/EnglishArea). */
const LECTURE_SET_TABS = {
  "lectures-latin.json": "latin",
  "lectures-english.json": "english",
  "latin-recipes.json": "latin",
};

function ticketUrl(subject) {
  return `/subjects/${encodeURIComponent(subject)}?tab=attestations&kind=exam`;
}

function latinUrl(subject, tab = "latin") {
  return `/subjects/${encodeURIComponent(subject)}?tab=${tab}`;
}

/** Вопрос + варианты + ответ + пояснение -> текст чанка. */
export function questionText(question) {
  const parts = [];
  const stem = plain(question.text ?? question.question ?? question.q ?? question.problem ?? "");
  if (stem) parts.push(`Вопрос: ${stem}`);
  const options = Array.isArray(question.options) ? question.options : [];
  if (options.length) {
    parts.push("Варианты:\n" + options.map((option, index) => `${index + 1}) ${plain(option)}`).join("\n"));
  }
  const answer =
    plain(question.answer) ||
    (typeof question.correct === "number" && options[question.correct] ? plain(options[question.correct]) : "");
  if (answer) parts.push(`Ответ: ${answer}`);
  const explanation = plain(question.explanation ?? question.note ?? "");
  if (explanation && explanation !== answer) parts.push(`Пояснение: ${explanation}`);
  const solution = plain(question.solution ?? "");
  if (solution) parts.push(`Решение: ${solution}`);
  return parts.join("\n");
}

function listJsonFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  const walk = (abs, prefix) => {
    for (const entry of readdirSync(abs, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        // `figures/` — картинки, текста нет.
        if (entry.name === "figures") continue;
        walk(path.join(abs, entry.name), rel);
      } else if (entry.name.endsWith(".json") && !SKIP_FILES.has(rel)) {
        out.push(rel);
      }
    }
  };
  walk(dir, "");
  return out;
}

/**
 * Портал -> чанки и описание источников.
 * `buckets`: Map<`subject\u0000section`, chunk[]>, как у лекций и эталонов.
 */
export function buildPortals({ repo }) {
  const buckets = new Map();
  const sources = [];
  const skipped = [];
  const counters = {
    files: 0,
    bytes: 0,
    questions: 0,
    tickets: 0,
    chars: 0,
    cheatChunks: 0,
    lectureChunks: 0,
    tableRows: 0,
    recipes: 0,
    emptyFiles: [],
  };
  const usedIds = new Set();

  const add = (subject, section, chunk) => {
    // `#` — разделитель «продолжение чанка», его сохраняем; пробелы и прочее
    // в id недопустимы (id попадает в ключ кэша и в поиск).
    let id = String(chunk.id).replace(/\s+/g, "-");
    if (usedIds.has(id)) {
      let suffix = 2;
      while (usedIds.has(`${id}-${suffix}`)) suffix += 1;
      id = `${id}-${suffix}`;
      counters.duplicateIds = (counters.duplicateIds ?? 0) + 1;
    }
    usedIds.add(id);
    counters.chars = (counters.chars ?? 0) + chunk.text.length;
    const key = `${subject}\u0000${section}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push({ ...chunk, id, subject, section });
  };

  const addText = (subject, section, baseId, text, source) => {
    const pieces = text.length <= MAX_CHUNK ? [text] : splitLongBlock(text, MAX_CHUNK);
    pieces.forEach((piece, index) => {
      add(subject, section, {
        id: index === 0 ? baseId : `${baseId}#${index + 1}`,
        source,
        text: piece,
      });
    });
    return pieces.length;
  };

  const indexDir = path.join(repo, PORTALS_DIR);
  const files = listJsonFiles(indexDir);

  for (const rel of files) {
    const abs = path.join(indexDir, rel);
    const raw = readFileSync(abs, "utf8").replace(/\r\n/g, "\n");
    counters.files += 1;
    // Байты считаем по нормализованному тексту: иначе индекс, собранный на
    // Windows (CRLF), не совпадает с пересборкой в CI (LF).
    counters.bytes += Buffer.byteLength(raw, "utf8");

    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      counters.emptyFiles.push(rel);
      continue;
    }
    if (!data || typeof data !== "object") {
      counters.emptyFiles.push(rel);
      continue;
    }

    const subject = subjectOf(rel, data);
    const stem = path.basename(rel, ".json");
    const fileRef = `${PORTALS_DIR}/${rel}`;
    const title = clean(data.title ?? data.subject ?? stem);
    const ticket = rel.startsWith("ticket-banks/");
    const isLectureSet = Array.isArray(data.items) && data.items.some((item) => item && typeof item.html === "string");
    const isSdf = Array.isArray(data.tests) && typeof data.cheatHtml === "string";
    const section = subject === "physiology" ? physiologySectionForTopic(data.topic) : isLectureSet ? "lectures" : "portal";
    const lectureTab = LECTURE_SET_TABS[path.basename(rel)];
    const url = ticket
      ? ticketUrl(subject)
      : lectureTab
        ? latinUrl(subject, lectureTab)
        : portalUrl(subject, {
            mc: typeof data.id === "string" && MC_PORTAL_SUBJECTS.has(subject) ? data.id : undefined,
          });

    const source = { kind: KINDS.question, title, file: fileRef, url };
    const sourceTicket = { ...source, kind: KINDS.ticket };
    const charsBefore = counters.chars ?? 0;
    let chunksBefore = 0;

    // 1. Верхнеуровневые вопросы MC-банка (portalId уходит в ?mc=).
    if (Array.isArray(data.questions) && data.questions.length) {
      const bankSection = subject === "physiology" ? physiologySectionForTopic(data.topic) : "portal";
      for (const question of data.questions) {
        // Вопросы для самопроверки (физхимия ТОГУ) идут без эталона. Контракт
        // «вопрос + ответ» к ним не применяется, поэтому отдельный kind: банк
        // попадает в поиск, но не притворяется заданием с готовым ответом.
        if (question.selfCheck === true) {
          const text = `Вопрос для самопроверки: ${plain(question.text ?? "")}`.trim();
          if (text.length > 30) {
            const qid = slugId(question.id ?? counters.questions + 1);
            addText(subject, bankSection, `qa:${subject}/${stem}:${qid}`, text, { ...source, kind: "portal-selfcheck" });
            counters.questions += 1;
            chunksBefore += 1;
          }
          continue;
        }
        const text = questionText(question);
        if (!text) continue;
        const qid = slugId(question.id ?? counters.questions + 1);
        addText(subject, bankSection, `qa:${subject}/${stem}:${qid}`, text, source);
        counters.questions += 1;
        chunksBefore += 1;
      }
    }

    // 2. Банки тестов: tests[].questions[], tests[].rows[] (таблицы), tests[].quiz[].
    if (Array.isArray(data.tests)) {
      for (const test of data.tests) {
        if (!test || typeof test !== "object") continue;
        const testId = slugId(test.id ?? "test");
        const testTitle = clean(test.title ?? testId);
        for (const question of Array.isArray(test.questions) ? test.questions : []) {
          const text = questionText(question);
          if (!text) continue;
          const qid = slugId(question.id ?? `${testId}-q${counters.questions + 1}`);
          addText(subject, section, `qa:${subject}/${stem}:${qid}`, text, { ...source, title: `${title} · ${testTitle}` });
          counters.questions += 1;
          chunksBefore += 1;
        }
        for (const question of Array.isArray(test.quiz) ? test.quiz : []) {
          const text = questionText(question);
          if (!text) continue;
          const qid = slugId(question.id ?? `${testId}-quiz${counters.questions + 1}`);
          addText(subject, section, `qa:${subject}/${stem}:${qid}`, text, { ...source, title: `${title} · ${testTitle}` });
          counters.questions += 1;
          chunksBefore += 1;
        }
        const columns = Array.isArray(test.columns) ? test.columns : [];
        const rows = Array.isArray(test.rows) ? test.rows : [];
        rows.forEach((row, index) => {
          if (!row || typeof row !== "object") return;
          const lines = columns.length
            ? columns.map((column) => `${clean(column.label ?? column.key)}: ${clean(row[column.key])}`).filter((line) => !line.endsWith(": "))
            : Object.entries(row).map(([key, value]) => `${key}: ${clean(value)}`);
          const text = lines.join("\n");
          if (!text) return;
          const baseId = `tab:${subject}/${stem}:${testId}-${index + 1}`;
          const header = testTitle ? `${testTitle}\n` : "";
          addText(subject, section, baseId, header + text, { ...source, kind: KINDS.table, title: `${title} · ${testTitle}` });
          counters.tableRows += 1;
          chunksBefore += 1;
        });
      }
    }

    // 3. Билеты sdf: tickets[].items[] { q, solution }.
    if (Array.isArray(data.tickets) && data.tickets.length) {
      for (const item of data.tickets) {
        if (!item || typeof item !== "object") continue;
        const itemId = slugId(item.id ?? counters.tickets + 1);
        const itemTitle = clean(item.title ?? "Билет");
        const parts = [];
        for (const entry of Array.isArray(item.items) ? item.items : []) {
          const question = plain(entry.q ?? entry.question ?? "");
          const solution = plain(entry.solution ?? entry.answer ?? "");
          if (question) parts.push(`Вопрос: ${question}`);
          if (solution) parts.push(`Ответ: ${solution}`);
        }
        const text = parts.join("\n");
        if (!text) continue;
        addText(subject, section, `tkt:${subject}/${stem}:${itemId}`, text, { ...sourceTicket, title: `${title} · ${itemTitle}` });
        counters.tickets += 1;
        chunksBefore += 1;
      }
    }

    // 4. Билетный банк кафедры: items[] { text, answer, options }.
    if (ticket && Array.isArray(data.items)) {
      for (const item of data.items) {
        if (!item || typeof item !== "object") continue;
        const text = questionText({ ...item, text: item.text ?? item.question });
        if (!text) continue;
        const itemId = slugId(item.id ?? counters.tickets + 1);
        const topicSuffix = clean(item.topic) ? ` · ${clean(item.topic)}` : "";
        addText(subject, "portal", `tkt:${subject}/${stem}:${itemId}`, text, { ...sourceTicket, title: `${title}${topicSuffix}` });
        counters.tickets += 1;
        chunksBefore += 1;
      }
    }

    // 5. Шпаргалка: cheatHtml -> текст -> чанки.
    if (typeof data.cheatHtml === "string" && data.cheatHtml.trim()) {
      const text = htmlToText(data.cheatHtml);
      if (text) {
        const cheatSource = { ...source, kind: KINDS.cheat, title: `${title} — шпаргалка` };
        const chunks = chunkText(text);
        chunks.forEach((chunk, index) => {
          add(subject, "portal", {
            id: `cheat:${subject}/${stem}#${index + 1}`,
            source: cheatSource,
            text: chunk.text,
          });
          counters.cheatChunks += 1;
          chunksBefore += 1;
        });
      }
    }

    // 6. items[]: HTML-конспекты (lectures-*.json) или вопросы ХОБА.
    if (Array.isArray(data.items)) {
      for (const item of data.items) {
        if (!item || typeof item !== "object") continue;
        if (typeof item.html === "string") {
          const text = htmlToText(item.html);
          if (!text) continue;
          const itemId = slugId(item.id ?? counters.lectureChunks + 1);
          const itemTitle = clean(item.title ?? itemId);
          const lectureSource = { ...source, kind: KINDS.lecture, title: `${title} · ${itemTitle}` };
          const chunks = chunkText(`# ${itemTitle}\n\n${text}`);
          chunks.forEach((chunk, index) => {
            add(subject, isLectureSet ? "lectures" : section, {
              id: `arc:${subject}/${stem}:${itemId}#${index + 1}`,
              source: lectureSource,
              text: chunk.text,
            });
            counters.lectureChunks += 1;
            chunksBefore += 1;
          });
          continue;
        }
        if (!ticket) {
          const text = questionText(item);
          if (!text) continue;
          const itemId = slugId(item.id ?? counters.questions + 1);
          const topicSuffix = clean(item.topic) ? ` · ${clean(item.topic)}` : "";
          addText(subject, section, `qa:${subject}/${stem}:${itemId}`, text, { ...source, title: `${title}${topicSuffix}` });
          counters.questions += 1;
          chunksBefore += 1;
        }
      }
    }

    // 7. Оценочные материалы и обзоры модулей (hoba-extra).
    if (data.criteria && typeof data.criteria.html === "string") {
      const text = htmlToText(data.criteria.html);
      if (text) {
        const criteriaTitle = clean(data.criteria.title ?? "Оценочные материалы");
        addText(subject, section, `qa:${subject}/${stem}:criteria`, `# ${criteriaTitle}\n\n${text}`, {
          ...source,
          title: `${title} · ${criteriaTitle}`,
        });
        chunksBefore += 1;
      }
    }
    if (Array.isArray(data.modules)) {
      for (const mod of data.modules) {
        if (!mod || typeof mod.html !== "string") continue;
        const text = htmlToText(mod.html);
        if (!text) continue;
        const moduleId = slugId(mod.module ?? counters.questions + 1);
        const moduleTitle = clean(mod.title ?? `Модуль ${moduleId}`);
        addText(subject, section, `qa:${subject}/${stem}:m${moduleId}`, `# ${moduleTitle}\n\n${text}`, {
          ...source,
          title: `${title} · ${moduleTitle}`,
        });
        chunksBefore += 1;
      }
    }

    // 8. Рецепты (латынь): один рецепт — один чанк.
    if (Array.isArray(data.recipes)) {
      const groups = new Map((Array.isArray(data.groups) ? data.groups : []).map((group) => [group.id, clean(group.label)]));
      for (const recipe of data.recipes) {
        if (!recipe || !Array.isArray(recipe.lines)) continue;
        const body = recipe.lines.map((line) => String(line ?? "")).join("\n").trim();
        if (!body) continue;
        const groupLabel = groups.get(recipe.group) ?? "";
        const heading = `Рецепт ${recipe.num}${groupLabel ? ` · ${groupLabel}` : ""}`;
        addText(subject, section, `rx:${subject}/${stem}:${slugId(recipe.num)}`, `${heading}\n${body}`, {
          ...source,
          kind: KINDS.recipe,
          title: `${title} · ${heading}`,
        });
        counters.recipes += 1;
        chunksBefore += 1;
      }
    }

    if (chunksBefore) {
      sources.push({
        subject,
        section,
        kind: KINDS.question,
        file: fileRef,
        title,
        url,
        chunks: chunksBefore,
        chars: (counters.chars ?? 0) - charsBefore,
      });
    } else {
      skipped.push(fileRef);
    }
  }

  return { buckets, sources, counters, skipped };
}
