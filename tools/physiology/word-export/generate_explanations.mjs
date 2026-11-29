// -*- coding: utf-8 -*-
// Word-версия «объясняющего ответа» по физиологии.
// Вход:  docs/physiology-explanations/<slug>-2026-11-28.md (см. build_explanations.py)
//        tools/physiology/explanations/figures/*.png — схемы
// Выход: docs/physiology-explanations/<slug>-2026-11-28-v2.docx
import fs from "node:fs";
import path from "node:path";
import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun,
  Header, Footer, PageNumber, NumberFormat, SectionType, AlignmentType,
  HeadingLevel, WidthType, BorderStyle, ShadingType, TableLayoutType,
  TableOfContents, LineRuleType, VerticalAlign,
} from "docx";

const REPO = path.resolve(import.meta.dirname, "..", "..", "..");
const EXPL_DIR = path.join(REPO, "tools", "physiology", "explanations");
const SRC = path.join(REPO, "docs", "physiology-explanations");
const DATE = "2026-11-28";

const SLUGS = [
  ["vozbudimye-sistemy", "Физиология возбудимых систем"],
  ["cns", "Физиология центральной нервной системы"],
  ["krov-endokrin", "Физиология крови. Гуморальная регуляция и эндокринная система"],
  ["serdce-sosudistaya", "Физиология сердечно-сосудистой системы"],
  ["dyhanie-vydelenie", "Физиология дыхания и выделения"],
  ["pishchevarenie-obmen", "Физиология пищеварения, обмена веществ и терморегуляции"],
  ["sensornye-vnd", "Физиология сенсорных систем и высшей нервной деятельности"],
];

const NB = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: NB, bottom: NB, left: NB, right: NB };
const allNoBorders = { top: NB, bottom: NB, left: NB, right: NB, insideHorizontal: NB, insideVertical: NB };
const FONT = { ascii: "Times New Roman", hAnsi: "Times New Roman", cs: "Times New Roman" };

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
  const charWidth = (pt) => pt * 13;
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
function calcR5MetaLayout(metaEntries, fontPt = 12) {
  const maxLabelLen = Math.max(...metaEntries.map(e => [...e.label].length));
  const tablePct = Math.min(75, Math.max(55, Math.ceil(((maxLabelLen + 2) * fontPt * 20 + 5000) / 11906 * 100)));
  const rawLabelPct = Math.ceil((maxLabelLen + 2) * fontPt * 20 / (tablePct / 100 * 11906) * 100);
  return { tablePct, labelPct: Math.max(25, Math.min(45, rawLabelPct)) };
}
function buildR5MetaTable(metaEntries) {
  const { tablePct, labelPct } = calcR5MetaLayout(metaEntries);
  const valuePct = 100 - labelPct;
  const bottomBorder = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
  return new Table({
    width: { size: tablePct, type: WidthType.PERCENTAGE },
    alignment: AlignmentType.CENTER,
    layout: TableLayoutType.FIXED,
    borders: allNoBorders,
    rows: metaEntries.map(entry => new TableRow({
      children: [
        new TableCell({
          width: { size: labelPct, type: WidthType.PERCENTAGE },
          borders: noBorders, margins: { top: 60, bottom: 60, left: 0, right: 0 },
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
    })),
  });
}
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
  const fixedH = (config.schoolName ? (22 * 23 + 400) : 0)
    + titleLines.length * (titlePt * 23 + 200)
    + (config.subtitle ? (15 * 23 + 600) : 0)
    + metaEntries.length * 520 + (config.footerRight ? (12 * 23 + 200) : 0) + 3 * 350;
  const remaining = Math.max(safeH - fixedH, 600);
  const topSpacing = Math.min(Math.floor(remaining * 0.28) + simMarginT, 4200);
  const midSpacing = Math.min(Math.floor((remaining - simMarginT) * 0.18), 2000);
  const bottomSpacing = Math.min(remaining - topSpacing + simMarginT - midSpacing, 5500);
  const children = [new Paragraph({ spacing: { before: topSpacing } })];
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

// ── inline: **жирный**, _курсив_, ⚠-префиксы ──
function inlineRuns(text, base = {}) {
  const runs = [];
  let rest = text;
  // жирные сегменты **...**
  const parts = rest.split("**");
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    runs.push(new TextRun({
      text: parts[i], bold: i % 2 === 1 ? true : base.bold,
      italics: base.italics, size: base.size ?? 24, font: FONT, color: base.color ?? "000000",
    }));
  }
  if (!runs.length) runs.push(new TextRun({ text: "", size: base.size ?? 24, font: FONT }));
  return runs;
}

function stripMd(s) { return s.replace(/\*\*/g, "").replace(/_/g, ""); }

// PNG размеры (ширина 460px, высота по аспекту читается из заголовка PNG)
function pngSize(buf) {
  if (buf[0] === 0xFF && buf[1] === 0xD8) return jpegSize(buf);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
function jpegSize(buf) {
  let i = 2;
  while (i < buf.length - 8) {
    if (buf[i] !== 0xFF) { i++; continue; }
    const marker = buf[i+1];
    if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
      return { width: buf.readUInt16BE(i+7), height: buf.readUInt16BE(i+5) };
    }
    i += 2 + buf.readUInt16BE(i+2);
  }
  return { width: 400, height: 300 };
}
function figureParagraph(figFile) {
  const p = path.join(EXPL_DIR, "figures", figFile);
  if (!fs.existsSync(p)) return null;
  const buf = fs.readFileSync(p);
  const { width, height } = pngSize(buf);
  let displayWidth = 460;
  let displayHeight = Math.round(displayWidth * height / width);
  if (displayHeight > 600) {
    displayHeight = 600;
    displayWidth = Math.round(600 * width / height);
  }
  if (displayWidth > 460) displayWidth = 460;
  if (displayHeight > 600) displayHeight = 600;
  if (!displayHeight || displayHeight < 10) displayHeight = 300;
  if (!width || width < 10) { return null; }
  return new Paragraph({
    alignment: AlignmentType.CENTER, spacing: { before: 60, after: 160 },
    children: [new ImageRun({ data: buf, transformation: { width: displayWidth, height: displayHeight }, type: "png" })],
  });
}

function buildBody(mdLines, slug) {
  const out = [];
  let counter = 0;
  for (const raw of mdLines) {
    const line = raw.replace(/\r$/, "");
    const t = line.trim();
    if (!t) continue;
    if (t.startsWith("# ")) continue; // титул уже на обложке
    if (t.startsWith("## ")) {
      out.push(new Paragraph({
        heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER,
        spacing: { before: 400, after: 200, line: 400, lineRule: LineRuleType.AT_LEAST },
        children: [new TextRun({ text: t.slice(3), bold: true, size: 32, font: FONT, color: "000000" })],
      }));
      counter = 0; continue;
    }
    if (t.startsWith("### ")) {
      out.push(new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 280, after: 140, line: 340, lineRule: LineRuleType.AT_LEAST },
        children: [new TextRun({ text: t.slice(4), bold: true, size: 28, font: FONT, color: "000000" })],
      }));
      counter = 0; continue;
    }
    const q = t.match(/^\*\*(\d+)\.\*\*\s*(.*)$/);
    if (q) {
      out.push(new Paragraph({
        keepNext: true, alignment: AlignmentType.JUSTIFIED,
        spacing: { before: counter === 0 ? 0 : 120, after: 40, line: 312 },
        indent: { left: 284, hanging: 284 },
        children: [new TextRun({ text: `${q[1]}. `, bold: true, size: 24, font: FONT, color: "000000" }),
                   ...inlineRuns(q[2])],
      }));
      counter += 1; continue;
    }
    if (/^\d+\)/.test(t)) {
      out.push(new Paragraph({
        keepNext: true, spacing: { after: 20, line: 312 }, indent: { left: 284 },
        children: inlineRuns(t.replace(/\s*;\s*$/, "")),
      }));
      continue;
    }
    if (t.startsWith("**Ответ:**")) {
      out.push(new Paragraph({
        keepNext: true, spacing: { after: 20, line: 312 }, indent: { left: 284 },
        children: [new TextRun({ text: "Ответ: ", bold: true, size: 24, font: FONT, color: "1F4E79" }),
                   new TextRun({ text: stripMd(t.slice(10)), bold: true, size: 24, font: FONT, color: "000000" })],
      }));
      continue;
    }
    const styledPrefixes = {
      "Разбор.": { color: "1F4E79", label: "Разбор. " },
      "Кратко.": { color: "2e7d32", label: "Кратко. " },
      "Ответ.": { color: "0d47a1", label: "Ответ. " },
      "Решение.": { color: "0d47a1", label: "Решение. " },
      "Протокол и вывод.": { color: "0d47a1", label: "Протокол и вывод. " },
    };
    let matchedPrefix = null;
    for (const [k, v] of Object.entries(styledPrefixes)) {
      if (t.startsWith("**" + k + "**")) { matchedPrefix = v; break; }
    }
    if (matchedPrefix) {
      const content = stripMd(t.slice(t.indexOf("**", 2) + 2));
      out.push(new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        spacing: matchedPrefix.label !== "Кратко. " ? { before: 40, after: 20, line: 312 } : { after: 20, line: 312 },
        indent: { left: 284 },
        children: [new TextRun({ text: matchedPrefix.label, bold: true, size: 24, font: FONT, color: matchedPrefix.color }),
                   ...inlineRuns(content)],
      }));
      continue;
    }
    if (t.startsWith("_⚠")) {
      const text = t.replace(/^_⚠\s*В методичке другой ответ:\s*/, "").replace(/_$/, "");
      out.push(new Paragraph({
        alignment: AlignmentType.JUSTIFIED, spacing: { after: 60, line: 312 },
        indent: { left: 284 },
        shading: { type: ShadingType.CLEAR, fill: "FFF3E0" },
        children: [new TextRun({ text: "⚠ В методичке другой ответ: ", bold: true, italics: true, size: 22, font: FONT, color: "C00000" }),
                   new TextRun({ text, italics: true, size: 22, font: FONT, color: "9E2A2A" })],
      }));
      continue;
    }
    const fig = t.match(/^!\[Схема\]\(figures\/([^)]+)\)$/);
    if (fig) {
      const p = figureParagraph(fig[1]);
      if (p) {
        out.push(p);
        out.push(new Paragraph({
          alignment: AlignmentType.CENTER, spacing: { after: 120 },
          children: [new TextRun({ text: "Рисунок. Схема к вопросу", italics: true, size: 20, font: FONT, color: "767676" })],
        }));
      }
      continue;
    }
    // прочие абзацы шапки/пояснений
    out.push(new Paragraph({
      alignment: AlignmentType.JUSTIFIED, spacing: { after: 160, line: 312 },
      children: inlineRuns(t),
    }));
  }
  return out;
}

function pngFooter(size = 18) {
  return new Footer({
    children: [new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ children: [PageNumber.CURRENT], size, font: FONT, color: "808080" })],
    })],
  });
}
function pngHeader(text) {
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
  const mdPath = path.join(SRC, `${slug}-${DATE}.md`);
  const md = fs.readFileSync(mdPath, "utf-8");
  const lines = md.split("\n");
  const title = (lines.find(l => l.startsWith("# ")) || `# ${humanTitle}`).slice(2).trim();
  const coverTitle = title.replace(" — объясняющий ответ к тестовым заданиям", "");

  // пояснения = абзацы до первого «## »
  const intro = [];
  let bodyStart = 0;
  for (let i = 1; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.startsWith("## ")) { bodyStart = i; break; }
    if (t && !t.startsWith("_Не хватает")) intro.push(t);
  }

  const qsCount = (md.match(/\*\*\d+\.\*\* /g) || []).length;
  const flags = (md.match(/В методичке другой ответ/g) || []).length;

  const cover = buildCoverR5({
    schoolName: "Дальневосточный государственный медицинский университет",
    title: coverTitle,
    subtitle: "Объясняющий ответ: подробный разбор, краткая суть и схемы к каждому тесту",
    metaLines: [
      "Составлено по: методичкам кафедры физиологии",
      `Тестовых заданий с разбором: ${qsCount}`,
      `Пометок о расхождении с ключом: ${flags}`,
      "Оцифровка: 2026-11-28",
    ],
    footerRight: "MEDBIOHIM — проект «от студентов для студентов»",
  });

  const front = [
    ...intro.map(t => new Paragraph({
      alignment: AlignmentType.JUSTIFIED, spacing: { after: 160, line: 312 },
      children: inlineRuns(t),
    })),
    new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { before: 480, after: 360, line: 400, lineRule: LineRuleType.AT_LEAST },
      pageBreakBefore: true,
      children: [new TextRun({ text: "Оглавление", bold: true, size: 32, font: FONT, color: "000000" })],
    }),
    new TableOfContents("Оглавление", { hyperlink: true, headingStyleRange: "1-2" }),
    new Paragraph({
      spacing: { before: 200 },
      children: [new TextRun({
        text: "Примечание: оглавление построено на полях Word. После правок щёлкните по нему правой кнопкой и выберите «Обновить поле».",
        italics: true, size: 18, font: FONT, color: "888888",
      })],
    }),
  ];

  const body = buildBody(lines.slice(bodyStart), slug);

  const doc = new Document({
    creator: "MEDBIOHIM",
    title: `${coverTitle} — объясняющий ответ`,
    styles: {
      default: {
        document: { run: { font: FONT, size: 24, color: "000000" }, paragraph: { spacing: { line: 312 } } },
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
      { properties: { page: { size: pgSize, margin: { top: 0, bottom: 0, left: 0, right: 0 } } }, children: cover },
      {
        properties: {
          type: SectionType.NEXT_PAGE,
          page: { size: pgSize, margin: pgMargin, pageNumbers: { start: 1, formatType: NumberFormat.UPPER_ROMAN } },
        },
        headers: { default: pngHeader(coverTitle) },
        footers: { default: pngFooter() },
        children: front,
      },
      {
        properties: {
          type: SectionType.NEXT_PAGE,
          page: { size: pgSize, margin: pgMargin, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } },
        },
        headers: { default: pngHeader(coverTitle) },
        footers: { default: pngFooter() },
        children: body,
      },
    ],
  });

  const buf = await Packer.toBuffer(doc);
  const outPath = path.join(SRC, `${slug}-${DATE}-v2.docx`);
  fs.writeFileSync(outPath, buf);
  console.log(`ok ${outPath} (${Math.round(buf.length / 1024)} KB, разборов ${qsCount})`);
}

for (const [slug, title] of SLUGS) await buildOne(slug, title);
console.log("done");
