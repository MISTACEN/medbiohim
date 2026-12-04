/**
 * Источники индекса: лекции `public/content/lectures/<subject>/**.md` и
 * эталоны коллоквиума `docs/physiology-explanations/*.md`.
 *
 * Раздел предмета берётся из данных, а не угадывается:
 *  - у лекции — префикс `topic` из frontmatter («Физиология ЦНС · занятие 01»);
 *  - у эталона — файл (один файл = один раздел коллоквиума).
 *
 * Ссылки проверены по коду, а не по спеке:
 *  - лекция открывается маршрутом `/lectures/[id]` (src/app/lectures/[id]/page.tsx,
 *    src/lib/endpoints.ts: `/lectures/${enc(id)}`), id = `id` из frontmatter
 *    (те же id лежат в `src/data/physiology-colloquium-*.json` → `lectureIds`);
 *  - коллоквиум — `/subjects/physiology?tab=attestations&kind=colloquium&section=<id>`
 *    (src/components/subjects/attestations-hub/AttestationsHub.tsx: «обе оси живут
 *    в URL»; старый `?tab=colloquium&section=` — алиас, канон этот).
 * Якорей на конкретный абзац в приложении нет, поэтому `#3` в URL не выдумываем.
 */

import { normalizeText } from "./text.mjs";

export const LECTURES_DIR = "public/content/lectures";
export const EXPLANATIONS_DIR = "docs/physiology-explanations";

/** Раздел индекса: id (он же id шарда), заголовок, id раздела в приложении. */
export const SECTIONS = [
  { id: "vozbudimye", title: "Возбудимые системы", appSection: "vozbudimye" },
  { id: "cns", title: "ЦНС", appSection: "cns" },
  { id: "krov-endokrin", title: "Кровь и эндокринная система", appSection: "krov" },
  { id: "dyhanie", title: "Дыхание и выделение", appSection: "dyhanie" },
  { id: "serdce", title: "Сердце и сосуды", appSection: "serdce" },
  { id: "pishchevarenie", title: "Пищеварение и обмен веществ", appSection: "pishchevarenie" },
  { id: "sensornye", title: "Сенсорные системы и ВНД", appSection: "sensornye" },
  { id: "lectures", title: "Лекции без раздела", appSection: "" },
];

export const SECTION_BY_ID = new Map(SECTIONS.map((section) => [section.id, section]));

/** Префикс `topic` лекции → раздел. Порядок важен: длинные префиксы раньше. */
const TOPIC_PREFIXES = [
  ["Физиология сердечно-сосудистой системы", "serdce"],
  ["Физиология пищеварения", "pishchevarenie"],
  ["Физиология крови", "krov-endokrin"],
  ["Физиология дыхания", "dyhanie"],
  ["Физиология сенсорных систем", "sensornye"],
  ["Физиология возбудимых систем", "vozbudimye"],
  ["Физиология ЦНС", "cns"],
];

/** Файл эталона → раздел коллоквиума. */
const EXPLANATION_SECTIONS = {
  "cns-2026-11-28": "cns",
  "dyhanie-vydelenie-2026-11-28": "dyhanie",
  "krov-endokrin-2026-11-28": "krov-endokrin",
  "pishchevarenie-obmen-2026-11-28": "pishchevarenie",
  "sensornye-vnd-2026-11-28": "sensornye",
  "serdce-sosudistaya-2026-11-28": "serdce",
  "vozbudimye-sistemy-2026-11-28": "vozbudimye",
};

export function sectionForTopic(topic) {
  const value = String(topic || "").trim();
  for (const [prefix, id] of TOPIC_PREFIXES) {
    if (value.startsWith(prefix)) return id;
  }
  return "lectures";
}

export function lectureUrl(meta) {
  const id = String(meta.id || "").trim();
  return id ? `/lectures/${encodeURIComponent(id)}` : "/lectures";
}

export function colloquiumUrl(sectionId) {
  const section = SECTION_BY_ID.get(sectionId);
  if (!section?.appSection) return "/subjects/physiology?tab=attestations";
  return `/subjects/physiology?tab=attestations&kind=colloquium&section=${encodeURIComponent(section.appSection)}`;
}

const KIND_RULES = [
  [/^Контрольные вопросы/i, "kv", "Контрольные вопросы"],
  [/^Учебные задачи/i, "zad", "Учебные задачи"],
  [/^Ситуационные задачи/i, "sit", "Ситуационные задачи"],
  [/^Практические работы/i, "pract", "Практические работы"],
  [/^Эссе/i, "essay", "Эссе"],
  [/^Тестовые задания/i, "test", "Тестовые задания"],
];

function kindOf(heading, index) {
  for (const [pattern, id, label] of KIND_RULES) {
    if (pattern.test(heading)) return { id, label };
  }
  return { id: `k${index}`, label: heading.slice(0, 80) };
}

/**
 * Эталон коллоквиума → вопросы.
 *
 * Структура файла: `## Занятие N` → `### <раздел>` → нумерованные вопросы.
 * Контрольные вопросы нумерованы `1. `, тестовые — `**1.** `; варианты теста
 * (`   1) …`) — не новый вопрос, нумерация с точкой.
 *
 * id вопроса: `z<занятие>-<вид>-<номер>` — внутри файла номера повторяются
 * (своя нумерация у каждого занятия и вида), поэтому одного номера мало.
 */
export function parseColloquium(raw) {
  const lines = normalizeText(raw).split("\n");
  const items = [];
  let lessonIndex = 0;
  let lessonTitle = "";
  let kind = null;
  let kindSeq = 0;
  let kindCounts = new Map();
  let current = null;
  let funnel = { headings: 0, preambleLines: 0, preambleItems: 0 };

  const close = () => {
    if (!current) return;
    const text = current.lines.join("\n").trim();
    // Нумерованный список до первого `## Занятие` — это оглавление файла
    // («1. Занятие 1 … — вопросов 11»), а не вопрос.
    if (text && lessonIndex === 0) funnel.preambleItems += 1;
    else if (text) {
      const kindId = kind ? (kind.occurrence > 1 ? `${kind.id}${kind.occurrence}` : kind.id) : "k0";
      const qid = `z${lessonIndex}-${kindId}-${current.num}`;
      items.push({
        qid,
        num: current.num,
        lesson: lessonIndex,
        lessonTitle,
        kind: kind ? kind.id : "k0",
        kindLabel: kind ? kind.label : lessonTitle.slice(0, 60),
        text,
      });
    }
    current = null;
  };

  let inFence = false;
  for (const line of lines) {
    if (/^```/.test(line)) {
      inFence = !inFence;
      if (current) current.lines.push(line);
      continue;
    }
    if (!inFence && /^##\s+/.test(line)) {
      close();
      lessonIndex += 1;
      lessonTitle = line.replace(/^##\s+/, "").trim();
      kind = null;
      kindSeq = 0;
      kindCounts = new Map();
      funnel.headings += 1;
      continue;
    }
    if (!inFence && /^###\s+/.test(line)) {
      close();
      const heading = line.replace(/^###\s+/, "").trim();
      kindSeq += 1;
      const base = kindOf(heading, kindSeq);
      const occurrence = (kindCounts.get(base.id) ?? 0) + 1;
      kindCounts.set(base.id, occurrence);
      kind = { ...base, heading, occurrence };
      funnel.headings += 1;
      continue;
    }
    if (!inFence) {
      const start =
        /^\*\*(\d+)\.\*\*\s*(.*)$/.exec(line) || /^(\d+)\.\s+(\S.*)$/.exec(line);
      if (start) {
        close();
        current = { num: Number(start[1]), lines: [start[2]] };
        continue;
      }
    }
    if (current) current.lines.push(line);
    else if (line.trim()) funnel.preambleLines += 1;
  }
  close();

  return { items, funnel };
}

export function explanationSection(fileName) {
  const stem = String(fileName).replace(/\.md$/, "");
  return EXPLANATION_SECTIONS[stem] ?? null;
}
