// -*- coding: utf-8 -*-
// Конвертация digest-документов физиологии (docs/physiology-digests/*.md) в Word.
// Оформление: рецепт обложки R5 (Clean White, ACADEMIC), 3 секции
// (обложка без номера → пояснения+оглавление римскими → тело арабскими с 1),
// Times New Roman 12pt, интервал 1.3, заголовки Heading 1–2 для TOC.
import fs from "node:fs";
import path from "node:path";
import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  PageBreak, Header, Footer, PageNumber, NumberFormat, SectionType,
  AlignmentType, HeadingLevel, WidthType, BorderStyle, ShadingType,
  TableLayoutType, TableOfContents, LineRuleType, VerticalAlign,
} from "docx";

const REPO = path.resolve(import.meta.dirname, "..", "..", "..");
const SRC = path.join(REPO, "docs", "physiology-digests");
const SLUGS = [
  ["vozbudimye-sistemy", "Физиология возбудимых систем"],
  ["cns", "Физиология центральной нервной системы"],
  ["krov-endokrin", "Физиология крови и эндокринной системы"],
  ["serdce-sosudistaya", "Физиология сердечно-сосудистой системы"],
  ["dyhanie-vydelenie", "Физиология дыхания и выделения"],
  ["pishchevarenie-obmen", "Физиология пищеварения и обмена веществ"],
  ["sensornye-vnd", "Физиология сенсорных систем и ВНД"],
];

// ── Общие константы обложки (design-system: R5, ACADEMIC) ──
const NB = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: NB, bottom: NB, left: NB, right: NB };
const allNoBorders = { top: NB, bottom: NB, left: NB, right: NB, insideHorizontal: NB, insideVertical: NB };
const FONT = { ascii: "Times New Roman", hAnsi: "Times New Roman", cs: "Times New Roman" };

// ── calcTitleLayout / splitTitleLines (design-system; ширина кириллицы ≈ pt*13 twips) ──
function splitTitleLines(title, charsPerLine) {
  if (title.length <= charsPerLine) return [title];
  const breakAfter = new Set([...",.;:!?", ..."-_—–·/", ..." \t"]);
  const lines = [];
  let remaining = title;
  while (remaining.length > charsPerLine) {
    let breakAt = -1;
    for (let i = charsPerLine; i >= Math.floor(charsPerLine * 0.6); i--) {
      if (i < remaining.length && breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
    }
    if (breakAt === -1) breakAt = charsPerLine;
    lines.push(remaining.slice(0, breakAt).trim());
    remaining = remaining.slice(breakAt).trim();
  }
  if (remaining) lines.push(remaining);
  if (lines.length >= 2 && lines[lines.length - 1].length <= 2) {
    const last = lines.pop();
    lines[lines.length - 1] += " " + last;
  }
  return lines;
}
function calcTitleLayout(title, maxWidthTwips, preferredPt = 36, minPt = 24) {
  const charWidth = (pt) => pt * 13; // кириллица
  let titlePt = preferredPt, lines;
  while (titlePt >= minPt) {
    const cpl = Math.floor(maxWidthTwips / charWidth(titlePt));
    if (cpl < 2) { titlePt -= 2; continue; }
    lines = splitTitleLines(title, cpl);
    if (lines.length <= 3) break;
    titlePt -= 2;
  }
  if (!lines || lines.length > 3) {
    lines = splitTitleLines(title, Math.floor(maxWidthTwips / charWidth(minPt)));
    titlePt = minPt;
  }
  return { titlePt, titleLines: lines };
}

// ── R5 meta table (design-system buildR5MetaTable / calcR5MetaLayout) ──
function calcR5MetaLayout(metaEntries, fontPt = 12) {
  const maxLabelLen = Math.max(...metaEntries.map(e => [...e.label].length));
  const labelNeedTw = (maxLabelLen + 2) * fontPt * 20;
  const valueNeedTw = 5000;
  const totalNeedTw = labelNeedTw + valueNeedTw;
  const tablePct = Math.min(75, Math.max(55, Math.ceil(totalNeedTw / 11906 * 100)));
  const rawLabelPct = Math.ceil(labelNeedTw / (tablePct / 100 * 11906) * 100);
  return { tablePct, labelPct: Math.max(25, Math.min(45, rawLabelPct)) };
}
function buildR5MetaTable(metaEntries) {
  const { tablePct, labelPct } = calcR5MetaLayout(metaEntries);
  const valuePct = 100 - labelPct;
  const bottomBorder = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
  const rows = metaEntries.map(entry => new TableRow({
    children: [
      new TableCell({
        width: { size: labelPct, type: WidthType.PERCENTAGE },
        borders: noBorders,
        margins: { top: 60, bottom: 60, left: 0, right: 0 },
        children: [new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { before: 60, after: 60, line: 400, lineRule: LineRuleType.AT_LEAST },
          children: [new TextRun({ text: entry.label + ":", size: 24, font: FONT })],
        })],
      }),
      new TableCell({
        width: { size: valuePct, type: WidthType.PERCENTAGE },
        borders: { top: NB, left: NB, right: NB, bottom: bottomBorder },
        margins: { top: 60, bottom: 60, left: 80, right: 0 },
        children: [new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { before: 60, after: 60, line: 400, lineRule: LineRuleType.AT_LEAST },
          children: [new TextRun({ text: entry.value, size: 24, font: FONT })],
        })],
      }),
    ],
  }));
  return new Table({
    width: { size: tablePct, type: WidthType.PERCENTAGE },
    alignment: AlignmentType.CENTER,
    layout: TableLayoutType.FIXED,
    borders: allNoBorders,
    rows,
  });
}

// ── Обложка R5 (design-system buildCoverR5) ──
function buildCoverR5(config) {
  const PAGE_H = 16838, SAFETY = 1200;
  const safeH = PAGE_H - SAFETY;
  const simMarginLR = 1701, simMarginT = 1200;
  const contentW = 11906 - simMarginLR * 2;
  const { titlePt, titleLines } = calcTitleLayout(config.title, contentW, 36, 24);
  const titleSize = titlePt * 2;
  const metaEntries = (config.metaLines || []).map(line => {
    const idx = line.indexOf(":");
    if (idx === -1) return { label: line, value: "" };
    return { label: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() };
  });
  const schoolNameH = config.schoolName ? (22 * 23 + 400) : 0;
  const titleTotalH = titleLines.length * (titlePt * 23 + 200);
  const subtitleH = config.subtitle ? (15 * 23 + 600) : 0;
  const metaTableH = metaEntries.length * 520;
  const footerH = config.footerRight ? (12 * 23 + 200) : 0;
  const spacerParas = 3 * 350;
  const fixedH = schoolNameH + titleTotalH + subtitleH + metaTableH + footerH + spacerParas;
  const remaining = Math.max(safeH - fixedH, 600);
  const topSpacing = Math.min(Math.floor(remaining * 0.28) + simMarginT, 4200);
  const midSpacing = Math.min(Math.floor((remaining - simMarginT) * 0.18), 2000);
  const bottomSpacing = Math.min(remaining - topSpacing + simMarginT - midSpacing, 5500);

  const children = [];
  children.push(new Paragraph({ spacing: { before: topSpacing } }));
  if (config.schoolName) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { after: 400, line: 22 * 23, lineRule: LineRuleType.AT_LEAST },
      children: [new TextRun({ text: config.schoolName, size: 44, characterSpacing: 40, font: FONT })],
    }));
  }
  for (let i = 0; i < titleLines.length; i++) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: i < titleLines.length - 1 ? 120 : 300, line: Math.ceil(titlePt * 23), lineRule: LineRuleType.AT_LEAST },
      children: [new TextRun({ text: titleLines[i], size: titleSize, bold: true, font: FONT })],
    }));
  }
  if (config.subtitle) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { after: 200, line: 15 * 23, lineRule: LineRuleType.AT_LEAST },
      children: [new TextRun({ text: config.subtitle, size: 30, font: FONT, color: "404040" })],
    }));
  }
  children.push(new Paragraph({ spacing: { before: midSpacing } }));
  if (metaEntries.length > 0) children.push(buildR5MetaTable(metaEntries));
  children.push(new Paragraph({ spacing: { before: bottomSpacing } }));
  if (config.footerRight) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: config.footerRight, size: 24, color: "404040", font: FONT })],
    }));
  }
  return [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: allNoBorders,
    rows: [new TableRow({
      height: { value: PAGE_H, rule: "exact" },
      children: [new TableCell({
        shading: { type: ShadingType.CLEAR, fill: "FFFFFF" },
        borders: noBorders, verticalAlign: VerticalAlign.TOP,
        margins: { left: simMarginLR, right: simMarginLR },
        children,
      })],
    })],
  })];
}

// ── Разбор digest-файла ──
// Возвращает { title, headerParas: [{label, text}], lessons: [...], banks: [...], meta }
// Парсер работает по точным формам, которые строит build_manual_digests.py.
function parseDigest(md) {
  const lines = md.split("\n");
  const doc = { title: "", intro: [], tocIntro: false, body: [], meta: {} };
  let curBlock = null; // { kind: 'section'|'bank', title, items: [] }
  let inToc = false;
  const body = doc.body;

  const flushBlock = () => {
    if (curBlock && curBlock.items.length) body.push(curBlock);
    curBlock = null;
  };

  for (const raw of lines) {
    const line = raw.replace(/\r$/, "");
    if (line.startsWith("# ") && !doc.title) { doc.title = line.slice(2).trim(); continue; }
    if (line.startsWith("## Оглавление")) { inToc = true; continue; }
    if (line.startsWith("## ")) { inToc = false; flushBlock(); body.push({ kind: "h1", title: line.slice(3).trim() }); continue; }
    if (line.startsWith("### ")) { flushBlock(); body.push({ kind: "h2", title: line.slice(4).trim() }); continue; }
    if (inToc) continue; // md-оглавление не переносим — в Word живое поле TOC
    if (!line.trim()) continue;

    const t = line.trim();
    // Строка «**N.** текст вопроса»
    const q = t.match(/^\*\*(\d+)\.\*\*\s*(.*)$/);
    if (q) {
      flushBlock();
      if (!curBlock) curBlock = { kind: "section", title: null, items: [] };
      curBlock.items.push({ kind: "question", number: q[1], text: q[2], lines: [] });
      continue;
    }
    // Строка «   1) вариант; 2) ...» или «   **Ответ:** X» или «   _Примечание: ..._.»
    if (curBlock && curBlock.items.length) {
      const item = curBlock.items[curBlock.items.length - 1];
      if (/^\s{2,}\d+\)/.test(line)) { item.lines.push({ kind: "options", text: t.replace(/\s*;\s*$/, "") }); continue; }
      const ans = t.match(/^\*\*Ответ:\*\*\s*(.*)$/);
      if (ans) { item.lines.push({ kind: "answer", text: ans[1] }); continue; }
      const note = t.match(/^_Примечание:\s*(.+?)\._$/);
      if (note) { item.lines.push({ kind: "note", text: note[1] }); continue; }
      item.lines.push({ kind: "plain", text: t });
      continue;
    }
    // Абзацы шапки — до первого «## »; прочие не-вопросные строки — обычные абзацы тела
    if (body.length === 0) doc.intro.push(t);
    else body.push({ kind: "para", text: t });
  }
  flushBlock();
  return doc;
}

// Inline-разметка: **жирный** и хвост «_(в методичке; на сайт ещё не перенесено)_».
function inlineRuns(text, base = {}) {
  const runs = [];
  const tailRe = /\s*_\(в методичке; на сайт ещё не перенесено\)_\s*$/;
  const tail = text.match(tailRe);
  if (tail) text = text.replace(tailRe, "");
  for (const chunk of text.split(/\*\*/)) {
    if (!chunk) continue;
    runs.push(new TextRun({ text: chunk, bold: base.bold, italics: base.italics, size: base.size ?? 24, font: FONT, color: base.color ?? "000000" }));
  }
  if (tail) {
    runs.push(new TextRun({ text: " (в методичке; на сайт ещё не перенесено)", italics: true, size: 20, font: FONT, color: "767676" }));
  }
  return runs.length ? runs : [new TextRun({ text: "", size: base.size ?? 24, font: FONT })];
}

// ── Компоновка тела ──
function bodyChildren(parsed, digestTitle) {
  const out = [];
  const h1 = (text) => new Paragraph({
    heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER,
    spacing: { before: 400, after: 200, line: 400, lineRule: LineRuleType.AT_LEAST },
    children: [new TextRun({ text, bold: true, size: 32, font: FONT, color: "000000" })],
  });
  const h2 = (text) => new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 140, line: 340, lineRule: LineRuleType.AT_LEAST },
    children: [new TextRun({ text, bold: true, size: 28, font: FONT, color: "000000" })],
  });
  let counter = 0;

  for (const block of parsed.body) {
    if (block.kind === "h1") { out.push(h1(block.title)); counter = 0; continue; }
    if (block.kind === "h2") { out.push(h2(block.title)); counter = 0; continue; }
    if (block.kind === "para") {
      out.push(new Paragraph({
        alignment: AlignmentType.JUSTIFIED, spacing: { after: 120, line: 312 },
        children: inlineRuns(block.text, { italics: true, color: "595959", size: 22 }),
      }));
      continue;
    }
    for (const item of block.items) {
      // вопрос: номер жирным, текст обычным, без отрыва от вариантов
      out.push(new Paragraph({
        keepNext: true, alignment: AlignmentType.JUSTIFIED,
        spacing: { before: counter === 0 ? 0 : 120, after: 40, line: 312 },
        indent: { left: 284, hanging: 284 },
        children: [
          new TextRun({ text: `${item.number}. `, bold: true, size: 24, font: FONT, color: "000000" }),
          ...inlineRuns(item.text, { bold: false }),
        ],
      }));
      counter += 1;
      for (const sub of item.lines) {
        if (sub.kind === "options") {
          out.push(new Paragraph({
            keepNext: true, alignment: AlignmentType.LEFT,
            spacing: { after: 20, line: 312 }, indent: { left: 284 },
            children: inlineRuns(sub.text),
          }));
        } else if (sub.kind === "answer") {
          out.push(new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { after: sub.kind === "answer" && item.lines[item.lines.indexOf(sub)] === item.lines[item.lines.length - 1] ? 160 : 20, line: 312 },
            indent: { left: 284 },
            children: [new TextRun({ text: "Ответ: ", bold: true, size: 24, font: FONT, color: "1F4E79" }),
                       new TextRun({ text: sub.text, bold: true, size: 24, font: FONT, color: "000000" })],
          }));
        } else if (sub.kind === "note") {
          out.push(new Paragraph({
            alignment: AlignmentType.LEFT, spacing: { after: 160, line: 312 },
            indent: { left: 284 },
            children: [new TextRun({ text: `Примечание: ${sub.text}.`, italics: true, size: 20, font: FONT, color: "767676" })],
          }));
        } else {
          out.push(new Paragraph({
            alignment: AlignmentType.LEFT, spacing: { after: 20, line: 312 },
            indent: { left: 284 }, children: inlineRuns(sub.text),
          }));
        }
      }
    }
  }
  return out;
}

// ── Шапка/пояснения (front matter) ──
function frontMatterChildren(parsed, digestTitle) {
  const out = [];
  out.push(new Paragraph({
    alignment: AlignmentType.CENTER, spacing: { before: 200, after: 300, line: 400, lineRule: LineRuleType.AT_LEAST },
    children: [new TextRun({ text: "Пояснения к документу", bold: true, size: 32, font: FONT, color: "000000" })],
  }));
  for (const p of parsed.intro) {
    out.push(new Paragraph({
      alignment: AlignmentType.JUSTIFIED, spacing: { after: 160, line: 312 },
      children: inlineRuns(p),
    }));
  }
  return out;
}

// ── Метаданные обложки из текста дигеста ──
function extractMeta(md, parsed) {
  const lessons = parsed.body.filter(b => b.kind === "h1" && !/^Тестовые задания/.test(b.title)).length;
  let tests = 0;
  for (const b of parsed.body) {
    if (b.kind !== "section") continue;
    for (const it of b.items) if (it.lines.some(l => l.kind === "answer")) tests += 1;
  }
  const semester = (md.match(/семестр\s+(\d+)/) || [])[1] || "—";
  const hours = (md.match(/,\s*(\d+)\s+ч\)/) || [])[1] || "—";
  const date = (md.match(/Оцифровано\s+([\d-]+)/) || [])[1] || "2026-11-28";
  return { lessons, tests, semester, hours, date };
}

// ── Сборка документа ──
function pageFooter(size = 18) {
  return new Footer({
    children: [new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ children: [PageNumber.CURRENT], size, font: FONT, color: "808080" })],
    })],
  });
}
function pageHeader(text) {
  return new Header({
    children: [new Paragraph({
      alignment: AlignmentType.CENTER,
      border: { bottom: { style: BorderStyle.SINGLE, size: 2, color: "C9C9C9", space: 4 } },
      children: [new TextRun({ text, size: 16, font: FONT, color: "8A8A8A" })],
    })],
  });
}

const pgSize = { width: 11906, height: 16838 };
const pgMargin = { top: 1440, bottom: 1440, left: 1701, right: 1417 };

async function buildOne(slug, humanTitle) {
  const mdPath = path.join(SRC, `${slug}-2026-11-28.md`);
  const md = fs.readFileSync(mdPath, "utf-8");
  const parsed = parseDigest(md);
  const meta = extractMeta(md, parsed);

  // Заголовок обложки: «Физиология X» без хвоста «. Методичка: ... (эталон)»
  const coverTitle = parsed.title.replace(/\. Методичка:.*$/, "");
  const cover = buildCoverR5({
    schoolName: "Дальневосточный государственный медицинский университет",
    title: coverTitle,
    subtitle: "Контрольные вопросы, ситуационные задачи и тестовые задания с эталонами ответов",
    metaLines: [
      `Составлено по: методичке кафедры физиологии`,
      `Семестр: ${meta.semester} (${meta.hours} ч)`,
      `Занятий: ${meta.lessons}`,
      `Тестовых заданий: ${meta.tests}`,
      `Оцифровка: ${meta.date}`,
    ],
    footerRight: "MEDBIOHIM — проект «от студентов для студентов»",
  });

  const front = [
    ...frontMatterChildren(parsed, coverTitle),
    // Заголовок «Оглавление» — без HeadingLevel, чтобы TOC не индексировал сам себя
    new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { before: 480, after: 360, line: 400, lineRule: LineRuleType.AT_LEAST },
      pageBreakBefore: true,
      children: [new TextRun({ text: "Оглавление", bold: true, size: 32, font: FONT, color: "000000" })],
    }),
    new TableOfContents("Оглавление", { hyperlink: true, headingStyleRange: "1-2" }),
    new Paragraph({
      spacing: { before: 200 },
      children: [new TextRun({
        text: "Примечание: оглавление построено на полях Word. После правок щёлкните по нему правой кнопкой и выберите «Обновить поле», чтобы обновить номера страниц.",
        italics: true, size: 18, font: FONT, color: "888888",
      })],
    }),
  ];

  const body = bodyChildren(parsed, coverTitle);

  const doc = new Document({
    creator: "MEDBIOHIM",
    title: coverTitle,
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 24, color: "000000" },
          paragraph: { spacing: { line: 312 } },
        },
        heading1: {
          run: { font: FONT, size: 32, bold: true, color: "000000" },
          paragraph: { spacing: { before: 400, after: 200, line: 400, lineRule: LineRuleType.AT_LEAST }, outlineLevel: 0 },
        },
        heading2: {
          run: { font: FONT, size: 28, bold: true, color: "000000" },
          paragraph: { spacing: { before: 280, after: 140, line: 340, lineRule: LineRuleType.AT_LEAST }, outlineLevel: 1 },
        },
      },
    },
    sections: [
      { // Секция 1: обложка — без колонтитулов и номеров
        properties: { page: { size: pgSize, margin: { top: 0, bottom: 0, left: 0, right: 0 } } },
        children: cover,
      },
      { // Секция 2: пояснения + оглавление — римские номера
        properties: {
          type: SectionType.NEXT_PAGE,
          page: { size: pgSize, margin: pgMargin, pageNumbers: { start: 1, formatType: NumberFormat.UPPER_ROMAN } },
        },
        headers: { default: pageHeader(coverTitle) },
        footers: { default: pageFooter() },
        children: front,
      },
      { // Секция 3: тело — арабские с 1
        properties: {
          type: SectionType.NEXT_PAGE,
          page: { size: pgSize, margin: pgMargin, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } },
        },
        headers: { default: pageHeader(coverTitle) },
        footers: { default: pageFooter() },
        children: body,
      },
    ],
  });

  const buf = await Packer.toBuffer(doc);
  const outPath = path.join(SRC, `${slug}-2026-11-28.docx`);
  fs.writeFileSync(outPath, buf);
  console.log(`ok ${outPath} (${Math.round(buf.length / 1024)} KB)`);
}

for (const [slug, title] of SLUGS) {
  await buildOne(slug, title);
}
console.log("done");
