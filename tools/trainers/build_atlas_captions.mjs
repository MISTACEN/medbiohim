#!/usr/bin/env node
/**
 * build_atlas_captions.mjs — каталог легенд препаратов из атласов (OCR) + карта «карточка → легенда».
 *
 * Источники (НЕ коммитятся, лежат в .tmp/atlas-full/, .tmp в .gitignore):
 *   .tmp/atlas-full/lines/<atlas>_pNNN.json — построчный OCR страниц PDF
 *       {atlas, page, w, h, medh, lines: string[], flags: string[]}
 *       producer: .tmp/atlas-full/ocr_tsv.py (pymupdf 300 dpi + tesseract 5.4 rus --psm 3 tsv)
 *                 .tmp/atlas-full/emit_lines.py (склейка слов в строки, разрез склеенных колонок)
 *   .tmp/atlas-full/cards.json — снимок published preparation-карточек trainer_feed_cards
 *       [{id, name, mode_set, is_published, imageUrl}] (только чтение; скрипт в БД не пишет)
 *
 * Выход:
 *   .tmp/atlas-full/out/catalog.json          — все распознанные легенды
 *   .tmp/atlas-full/out/card-legend-map.json  — карточка → атлас/страница/рисунок/легенда + статус
 *   .tmp/atlas-full/out/summary.json          — цифры для отчёта
 *   .tmp/atlas-full/out/needs-review.md       — что нельзя публиковать и почему
 *
 * Правила сопоставления (строгие, см. MATCH_RULES в отчёте):
 *   exact_title  — нормализованное название рисунка совпадает с названием карточки и рисунок единственный;
 *   manual       — ручная сверка из CURATED (evidence: что именно сверено);
 *   needs_review — кандидаты есть, но автоматически/однозначно не решается (НЕ публиковать);
 *   no_legend    — подходящего рисунка в двух атласах нет.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
const LINES_DIR = arg('--lines-dir', path.join(ROOT, '.tmp/atlas-full/lines'));
const CARDS_PATH = arg('--cards', path.join(ROOT, '.tmp/atlas-full/cards.json'));
const OUT_DIR = arg('--out-dir', path.join(ROOT, '.tmp/atlas-full/out'));

const ATLAS_TITLES = {
  kuznetsov: 'Атлас по гистологии (Кузнецов С.Л.)',
  yushkantseva: 'Краткий атлас (Юшканцева, Быков)',
};
// Кузнецов: книжная страница = страница PDF + 3 (проверено по колонтитулам на 342 страницах).
const BOOK_PAGE_DELTA = { kuznetsov: 3, yushkantseva: 0 };

/* ------------------------------------------------------------------ utils */

function gitHead() {
  try { return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim(); } catch { return null; }
}

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const DIGIT_FIX = { 'О': '0', 'о': '0', 'O': '0', 'З': '3', 'з': '3', 'б': '6', 'I': '1', 'l': '1', '|': '1', '!': '1' };

const normMarker = (m) => m.split('').map((c) => DIGIT_FIX[c] ?? c).join('').replace(/[^\d.А-Я]/g, '').replace(/^\.|\.$/g, '');

function fixNum(s) {
  return s.split('').map((c) => DIGIT_FIX[c] ?? c).join('').replace(/[^\d]/g, '');
}

/** Механическая нормализация OCR: переносы слов по слогам, «|»→«I» в начале пункта, «З»→«3» в номере.
 *  Всё остальное остаётся дословно; применённые замены перечислены в normalizations. */
function normalizeText(s, normalizations) {
  const before = s;
  s = s.replace(/\u00ad/g, '');
  // перенос по слогам: «осно- ва» → «основа» (дефис на конце строки склеивается в пробел layout-шагом)
  s = s.replace(/([а-яёa-z])-[ ]+([а-яёa-z])/gi, (m, a, b) => {
    normalizations.add('dehyphenate');
    return a + b;
  });
  s = s.replace(/\s+/g, ' ').trim();
  if (s !== before.trim()) normalizations.add('whitespace');
  return s;
}

/* ------------------------------------------------------------------ parser */

const FIG_RE = /^(?:Рис|Риг|Puc|рис|Ил)([\s.,:=оO0)~\[\]-]*)([0-9ОоOЗзбIl|!]{1,4})/;
const FIG_BARE_RE = /^(?:Рис|Риг|Puc|рис)[\s.,:=оO)~-]*$/;
const FIG_ANY_RE = /(?:Рис|Риг|Puc|рис)[\s.,:]*([0-9ОоOЗзбIl|!]{1,3})\s*[.)]?/g;
const RUNNING_HEAD_RE = /^(?:Тема\s+\d+\.|Раздел\s+\d+\.|\d{1,3}\s+Раздел\s+\d+\.|\d{1,3}\s+Тема\s+\d+\.)/;
const ALONE_NUM_RE = /^\d{1,3}$/;
// Пункты 1-го уровня («1 —»). Подпункты («1.2 —») остаются внутри текста родительского пункта — так в источнике.
const MARK_RE = /(?<![\d.])((?:\d|[|!Il]){1,2}[А-Я]?(?:\.\d{1,2}){0,2})\s*[—–-]+\s*(?!\d)/g;
const ISO_MARK_RE = /^([1-9]|1\d|2\d|БА|[1lI])\s*[—–-]\s+/;

// Служебные строки, которые не входят в название рисунка.
const TITLE_STOP = [
  /^Окраска\b/i, /^Окрашение\b/i, /^\(\s*по\b/i, /^по\s+[А-ЯA-Z]/,
  /^Электронн[а-яё]*\s+микрофотографи/i, /^Импрегнация\b/i, /^Другие структуры\b/i,
  /^Схема\b/, /^Рисунки?\s+с\s+препарата/i, /^Тотальный препарат/i,
  /^Поперечный срез/i, /^Продольный срез/i, /^Срез\b/i, /^Вид\b/i,
  /^[абвд]\)\s/i, /^[аб]\)\s/i, /^[а-в]\)\s*(Малое|Большое|Среднее)/i,
  /^(Малое|Большое|Среднее)\s+увеличен/i, /^Увеличен/i, /^[—–-]\s*\S/,
  /^\d{1,2}(?:\.\d{1,2})*\s*[—–-]\s/,
];
// Мягкие дескрипторы: обрезают title_core, но остаются в title_full.
const CORE_STOP = [
  /^Тотальный препарат/i, /^Поперечный срез/i, /^Продольный срез/i, /^Срез\b/i,
  /^Вид\b/i, /^Схема\b/, /^Рисунки?\s+с\s+препарата/i, /^Импрегнация\b/i,
  /^\(/, /^а-б\./i, /^а\)/i, /^б\)/i,
];

function isStop(line, stops) { return stops.some((re) => re.test(line)); }

/** Убрать хвостовой номер пункта, прилипший к названию («… орган 1»). */
function cleanTitle(s) {
  let t = s.replace(/\s+/g, ' ').trim().replace(/[;,.\-—–]+$/, '');
  if (t.split(' ').length > 2) t = t.replace(/\s+(?:[|!Il]\d?|\d{1,2})$/, '').trim();
  return t.replace(/[;,.\-—–]+$/, '').trim();
}

/** Годится ли строка в название: буквы преобладают, нет мусорных символов схем/артефактов OCR. */
function plausibleTitle(s) {
  const letters = (s.match(/[а-яёa-z]/gi) || []).length;
  if (letters < 4 || /[=$%^<>|~©®]/.test(s)) return false;
  return letters / s.length > 0.55;
}

// Внутри строки название рисунка часто срастается с подписью: «Яичник млекопитающего 1 — ядро ооцита…».
const INLINE_CUTS = [
  /\s\(по\s/i, /\s(?:Окраска|Окрашение)\b/i, /\s(?:Рисунок|Рисунки)\b/i,
  /\s(?:Электронная микрофотография|Электронные микрофотографии)\b/i,
  /\s(?:Импрегнация|На снимке|Тотальный препарат|Поперечный срез|Продольный срез)\b/i,
  /\s(?<![\d.])\d{1,2}\s*[—–]\s/,
  /\s[|!Il]\s*[—–]\s/,
];
function inlineTitleCut(line) {
  let best = -1;
  for (const re of INLINE_CUTS) {
    const m = line.match(re);
    if (m && m.index > 0 && (best < 0 || m.index < best)) best = m.index;
  }
  return best;
}

function extractRunningHead(lines) {
  const head = lines.find((l) => RUNNING_HEAD_RE.test(l));
  return head || null;
}

function bookPageFromHead(head, atlas, pdfPage) {
  const delta = BOOK_PAGE_DELTA[atlas];
  if (head) {
    const m = head.match(/(\d{1,3})\s*$/) || head.match(/^(\d{1,3})\s/);
    if (m) return Number(m[1]);
  }
  return delta ? pdfPage + delta : null;
}

/** Починка битых заголовков OCR: «Рис. =. 78.» → «Рис. 78.», «206. мусор» + «Рис. Название» → «Рис. 206. Название». */
function repairHeaders(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const next = (lines[i + 1] || '').trim();
    // «206. вл. в в ...» + «Рис. Строение ...» (номер оторван от заголовка)
    const mNum = line.match(/^(\d{1,3})\.\s*(.*)$/);
    if (mNum && FIG_BARE_RE.test(next)) {
      out.push('Рис. ' + mNum[1] + '. ' + next.replace(FIG_BARE_RE, '').trim());
      i += 1;
      continue;
    }
    out.push(line);
  }
  return out;
}

/** Разбор одной страницы: заголовки «Рис. N» + название + окраска + увеличение + пункты. */
function parsePage(page) {
  const lines = repairHeaders(page.lines.slice());
  const head = extractRunningHead(lines);
  const bookPage = bookPageFromHead(head, page.atlas, page.page);
  let guard = 0;

  function parseBlock(startIdx, figNo, seedTitle) {
    const fig = {
      atlas: page.atlas,
      pdf_page: page.page,
      book_page: bookPage,
      fig_no: figNo,
      title: '',
      title_core: '',
      stain: '',
      magnification: '',
      items: [],
      sections: [],
      flags: [],
      raw_lines: [],
      line_index_start: startIdx,
    };
    let i = startIdx + 1;
    let seed = seedTitle || '';
    const seedCut = inlineTitleCut(seed);
    let seedStopsTitle = false;
    if (seedCut > 0) { seed = seed.slice(0, seedCut).trim(); seedStopsTitle = true; }
    let titleParts = seed ? [seed] : [];
    let coreParts = [];
    let inTitle = !!seedTitle;
    if (!seed || seedStopsTitle || isStop(seed, CORE_STOP)) inTitle = false;
    if (seed && !seedStopsTitle) coreParts = [seed];
    let section = { magnification: '', items: [] };
    fig.sections.push(section);
    for (; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (RUNNING_HEAD_RE.test(line) || ALONE_NUM_RE.test(line)) { inTitle = false; continue; }
      // новый рисунок на этой же странице — конец текущего блока
      if (i > startIdx && FIG_RE.test(line)) break;

      if (inTitle) {
        if (/^Окраска|^Окрашение/i.test(line)) {
          const m = line.match(/^Окраска[^.;]*?(?=\s\d{1,2}\s*[—–]|$)/i);
          fig.stain = m ? m[0].trim() : line.trim();
          inTitle = false;
          // окраска часто разорвана на две строки: «Окраска: железный» / «гематоксилин»
          const nextLine = (lines[i + 1] || '').trim();
          if (!/[.;]$/.test(fig.stain) && nextLine && nextLine.length < 40
              && /^[а-яё]/.test(nextLine) && !/\d\s*[—–]/.test(nextLine)
              && !/увеличен/i.test(nextLine) && !/^[абвд]\)/.test(nextLine) && !isStop(nextLine, TITLE_STOP)) {
            fig.stain = (fig.stain + ' ' + nextLine).trim();
            i++;
          }
          // остаток строки после окраски может содержать пункты
          const rest = m ? line.slice(m[0].length).trim() : '';
          if (rest) lines.splice(i + 1, 0, rest);
          continue;
        }
        if (/увеличен/i.test(line) || /^[абв]\)\s/.test(line)) {
          fig.magnification = (fig.magnification ? fig.magnification + '; ' : '') + line.trim();
          section = { magnification: line.trim(), items: [] };
          fig.sections.push(section);
          continue;
        }
        if (isStop(line, TITLE_STOP)) { inTitle = false; i--; continue; }
        const cut = inlineTitleCut(line);
        if (cut > 0) {
          const head = line.slice(0, cut).trim();
          if (head) { titleParts.push(head); coreParts.push(head); }
          inTitle = false;
          continue;
        }
        titleParts.push(line);
        if (!isStop(line, CORE_STOP)) coreParts.push(line);
        else inTitle = false;
        continue;
      }

      // тело: пункты
      const mStain = line.match(/^Окраска[^.;]{3,90}/i);
      if (mStain && !fig.stain) { fig.stain = mStain[0].trim(); continue; }
      if (/увеличен/i.test(line) && line.length < 60) {
        fig.magnification = (fig.magnification ? fig.magnification + '; ' : '') + line.trim();
        section = { magnification: line.trim(), items: [] };
        fig.sections.push(section);
      }
    }
    fig.title = cleanTitle(titleParts.join(' '));
    fig.title_core = (coreParts.join(' ') || fig.title).replace(/\s+/g, ' ').trim();
    fig.raw_lines = lines.slice(startIdx, i);
    fig._end = i;
    return fig;
  }

  const figures = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (RUNNING_HEAD_RE.test(line) || ALONE_NUM_RE.test(line)) continue;
    // строка может содержать два заголовка: «Рис. 34. X Рис. 35. Y»
    const heads = [...line.matchAll(FIG_ANY_RE)].filter((m) => m.index === 0 || /[.;:]\s*$|^\s/.test(line.slice(0, m.index)));
    // «Рис. Название без номера» — номер потерян OCR: сохраняем блок с fig_no=null
    if (!FIG_RE.test(line) && (FIG_BARE_RE.test(line) || /^(?:Рис|Риг|Puc|рис)\s+[А-Яа-яЁёA-Z]/.test(line))) {
      const rest = line.replace(FIG_BARE_RE, '').replace(/^(?:Рис|Риг|Puc|рис)\s*[.,:]?\s*/, '').trim();
      const fig = parseBlock(i, null, rest);
      fig.flags.push('no_fig_number');
      figures.push(fig);
      i = fig._end - 1;
      continue;
    }
    if (FIG_RE.test(line)) {
      const headMatch = line.match(FIG_RE);
      let figNo = Number(fixNum(headMatch[2]));
      const headNoise = headMatch[1].replace(/[\s.,:]/g, '');
      if (!Number.isFinite(figNo) || figNo <= 0) continue;
      if (figNo > 999) figNo = Number(String(figNo).slice(0, 3)); // «1514» = «151.» + мусор
      if (heads.length > 1) {
        // разрезаем строку на два заголовка и разбираем каждый отдельно
        const cut = line.slice(heads[1].index).trim();
        lines[i] = line.slice(0, heads[1].index).trim();
        lines.splice(i + 1, 0, cut);
        guard++;
        if (guard > 50) break;
        i--;
        continue;
      }
      const rest = line.slice(headMatch[0].length).replace(/^[\s.,:—-]+/, '');
      const fig = parseBlock(i, figNo, rest);
      if (headNoise) fig.flags.push('fig_number_ocr_uncertain');
      figures.push(fig);
      i = fig._end - 1;
    }
  }
  return { figures, bookPage, head };
}

/** Пункты легенды: режем тело рисунка по маркерам «N — ». */
function extractItems(fig, normalizations) {
  const bodyLines = fig.raw_lines.slice(1);
  let body = bodyLines.join('\n');
  // убрать служебные строки из тела
  body = body
    .split('\n')
    .filter((l) => !RUNNING_HEAD_RE.test(l) && !ALONE_NUM_RE.test(l))
    .join('\n');
  // найти все маркеры и нарезать
  const items = [];
  const matches = [...body.matchAll(MARK_RE)];
  if (!matches.length) { fig.flags.push('no_items'); return; }
  if (matches[0].index > 120) fig.flags.push('text_before_items');
  for (let k = 0; k < matches.length; k++) {
    let marker = normMarker(matches[k][1]);
    let start = matches[k].index + matches[k][0].length;
    // «2А — 2Б — надхрящница»: маркеры идут подряд без текста между ними
    while (k + 1 < matches.length && matches[k + 1].index <= start + 2) {
      k++;
      marker += '—' + normMarker(matches[k][1]);
      start = matches[k].index + matches[k][0].length;
    }
    const end = k + 1 < matches.length ? matches[k + 1].index : body.length;
    let text = body.slice(start, end).replace(/\n/g, ' ');
    text = normalizeText(text, normalizations);
    if (!text) continue;
    items.push({ marker, level: marker.split('.').length, text });
  }
  const seen = new Map();
  for (const it of items) seen.set(it.marker, (seen.get(it.marker) || 0) + 1);
  if ([...seen.values()].some((n) => n > 1)) fig.flags.push('duplicate_markers');
  fig.items = items;
  for (const sec of fig.sections) sec.items = items;
}

/* ------------------------------------------------------------------ сборка */

function loadPages() {
  const files = fs.readdirSync(LINES_DIR).filter((f) => f.endsWith('.json')).sort();
  return files.map((f) => JSON.parse(fs.readFileSync(path.join(LINES_DIR, f), 'utf8')));
}

function buildCatalog(pages) {
  const normalizations = new Set();
  const catalog = [];
  const byPage = new Map();
  for (const page of pages) {
    const { figures, bookPage, head } = parsePage(page);
    byPage.set(`${page.atlas}:${page.page}`, { figures, bookPage, head, page });
    for (const fig of figures) {
      extractItems(fig, normalizations);
      fig.id = `${fig.atlas}:${String(fig.pdf_page).padStart(3, '0')}:fig${fig.fig_no ?? 'x'}`;
      fig.atlas_title = ATLAS_TITLES[fig.atlas];
      fig.title_full = fig.title;
      fig.book_page = fig.book_page ?? bookPage;
      if (!fig.title) fig.flags.push('no_title');
      if (!fig.stain) fig.flags.push('no_stain');
      delete fig._end;
      catalog.push(fig);
    }
  }
  return { catalog, byPage, normalizations };
}

/** Продолжения: страница начинается пунктами без «Рис.» → приклеиваем к предыдущему рисунку. */
function stitchContinuations(catalog, byPage, pages, normalizations) {
  const conts = [];
  for (let p = 0; p < pages.length; p++) {
    const page = pages[p];
    const parsed = byPage.get(`${page.atlas}:${page.page}`);
    if (parsed.figures.length) continue;
    const lines = page.lines.filter((l) => !RUNNING_HEAD_RE.test(l) && !ALONE_NUM_RE.test(l));
    if (!lines.length) continue;
    const isMarkerStart = ISO_MARK_RE.test(lines[0]);
    const isMagStart = /^[а-вд]\)\s/.test(lines[0]);
    if (!isMarkerStart && !isMagStart) continue;
    // предыдущая страница того же атласа
    const prev = catalog.filter((f) => f.atlas === page.atlas && f.pdf_page === page.page - 1);
    if (!prev.length) continue;
    const target = prev[prev.length - 1];
    if (!target) continue;
    // приклеиваем как продолжение; если нумерация не «последний+1» — помечаем
    let numberingOk = true;
    if (isMarkerStart && target.items.length) {
      const firstMark = Number(fixNum(lines[0].match(ISO_MARK_RE)[1]));
      const lastTarget = Number(target.items[target.items.length - 1].marker.split('.')[0]);
      numberingOk = Number.isFinite(firstMark) && firstMark === lastTarget + 1;
    }
    const body = lines.join('\n');
    const matches = [...body.matchAll(MARK_RE)];
    const items = [];
    for (let k = 0; k < matches.length; k++) {
      const start = matches[k].index + matches[k][0].length;
      const end = k + 1 < matches.length ? matches[k + 1].index : body.length;
      const text = normalizeText(body.slice(start, end).replace(/\n/g, ' '), normalizations);
      if (text) items.push({ marker: matches[k][1], text });
    }
    if (!items.length) continue;
    target.continuation = target.continuation || [];
    target.continuation.push({
      pdf_page: page.page,
      book_page: parsed.bookPage,
      items,
      note: 'продолжение легенды без заголовка «Рис.» на следующей странице',
    });
    target.flags.push('continued_next_page');
    if (!numberingOk) target.flags.push('continuation_numbering_mismatch');
    conts.push({ fig: target.id, page: page.page, n: items.length });
  }
  return conts;
}


/* ------------------------------------------------------------ ручная сверка */

/**
 * CURATED: результат ручной сверки «название карточки → рисунок атласа».
 * kind:
 *   exact   — название рисунка (после нормализации) совпадает с названием карточки;
 *   manual  — рисунок опознан по названию/легенде при чтении OCR-текста страницы;
 *   synonym — то же образование под другим названием (аппендикс/червеобразный отросток и т.п.);
 *   needs_review — кандидат есть, но сверка не даёт уверенности (НЕ публиковать).
 * note — что именно сверено; печатается в карте и в отчёте.
 */
const CURATED = {
  'Анализаторы.Кортиев орган, б.ув': ['yushkantseva', 46, 123, 'manual', 'рисунок озаглавлен «спиральный (кортиев) орган»; б.ув. соответствует этому рисунку'],
  'Анализаторы.Кортиев орган, строение одного завитка улитки': ['yushkantseva', 46, 123, 'manual', 'тот же рисунок: улитковый канал = один завиток улитки'],
  'Аорта': ['kuznetsov', 149, 185, 'manual', 'рисунок озаглавлен «Артерия эластического типа. Аорта»'],
  'Аппендикс': ['kuznetsov', 191, 232, 'synonym', 'аппендикс = червеобразный отросток; рисунок «Червеобразный отросток. Поперечный срез»'],
  'Артерия мышечного типа': ['yushkantseva', 48, 131, 'exact', 'название рисунка совпадает с названием карточки'],
  'Астроцитарная глия': ['kuznetsov', 100, 134, 'manual', 'рисунок «Астроциты в сером веществе головного мозга»'],
  'Включения гликогена': ['yushkantseva', 6, 5, 'exact', 'название рисунка совпадает'],
  'Гиалиновый хрящ': ['yushkantseva', 29, 71, 'manual', 'рисунок «Гиалиновая хрящевая ткань (гиалиновый хрящ)»'],
  'Губа': ['kuznetsov', 218, 257, 'manual', 'рисунок «Сагиттальный срез губы ребенка»'],
  'Дентин и цемент': ['kuznetsov', 225, 265, 'needs_review', 'дентин/эмаль/цемент есть в легенде рис. 265, но рисунок называется «Декальцинированный однокоренной зуб в альвеоле»'],
  'Дно желудка': ['yushkantseva', 66, 179, 'manual', 'рисунок «Желудок. Дно (общий вид)», 20 пунктов'],
  'Жировые включения': ['kuznetsov', 15, 24, 'manual', 'рисунок «Жировые включения в клетках печени аксолотля»'],
  'Зубная пластинка': ['yushkantseva', 63, 173, 'manual', 'в легенде рис. 173 пункт 3 «зубная пластинка»'],
  'Клетка и ее пр. Симпласт': ['kuznetsov', 10, 14, 'manual', 'рисунок «Симпласт (мышечные волокна языка)»'],
  'Кожа пальца': ['kuznetsov', 30, 52, 'exact', 'название рисунка совпадает'],
  'Кожа с волосом': ['yushkantseva', 58, 159, 'manual', 'рисунок «Кожа волосистой части головы (тонкая кожа)»'],
  'Комплекс Гольджи': ['yushkantseva', 6, 4, 'exact', 'название рисунка совпадает'],
  'Кора мозжечка': ['yushkantseva', 40, 109, 'manual', 'рисунок «Мозжечок. Участок коры» (препарат)'],
  'Красный костный мозг': ['yushkantseva', 50, 136, 'manual', 'рисунок «Красный костный мозг (общий вид)»'],
  'Кроветворение.Лимфоузел, корковое вещество': ['yushkantseva', 52, 140, 'manual', 'рисунок «Лимфатический узел (общий вид)»; корковое вещество входит в легенду'],
  'Кроветворение.Лимфоузел, мозговое вещество': ['yushkantseva', 52, 140, 'manual', 'тот же рисунок; мозговое вещество входит в легенду'],
  'Кровь мазок': ['yushkantseva', 19, 47, 'manual', 'рисунок «Кровь человека (мазок)», 12 пунктов'],
  'Легкое': ['yushkantseva', 80, 212, 'manual', 'рисунок «Легкое. Респираторный отдел»'],
  'Матка': ['yushkantseva', 92, 243, 'manual', 'рисунок «Матка в различных фазах менструального цикла»'],
  'Мерцательный эпителий (трахея)': ['yushkantseva', 17, 36, 'manual', 'название рисунка содержит «реснитчатый (мерцательный) эпителий (трахея)»'],
  'Митоз': ['yushkantseva', 11, 19, 'manual', 'рисунок «Митотическое деление животных клеток»'],
  'Многослойный переходный': ['yushkantseva', 17, 40, 'manual', 'рисунок «Переходный эпителий (мочевой пузырь, мочеточник)»'],
  'Многослойный переходный (мочевой пузырь)': ['yushkantseva', 17, 40, 'manual', 'тот же рисунок «Переходный эпителий (мочевой пузырь, мочеточник)»'],
  'Многослойный плоский неороговевающий (роговица)': ['kuznetsov', 57, 85, 'manual', 'рисунок «Многослойный плоский неороговевающий эпителий роговицы глаза»'],
  'Мочевой пузырь': ['yushkantseva', 86, 227, 'manual', 'рисунок «Мочевой пузырь (дно)»'],
  'Мышечная тк.Гл. мыш. ткань': ['yushkantseva', 34, 85, 'manual', 'рисунок «Гладкая мышечная ткань»'],
  'Мышечная тк.Серд. мыш. тк. г-э': ['yushkantseva', 34, 84, 'needs_review', 'в атласах сердечная мышечная ткань подписана окраской «железный гематоксилин» (рис. 84 Юшканцевой, рис. 124 Кузнецова); окраски гематоксилин-эозин для этого препарата в двух атласах нет'],
  'Мышечная тк.Серд. мыш. тк. жел.гем': ['yushkantseva', 34, 84, 'manual', 'окраска рисунка — «железный гематоксилин» = «жел.гем» в названии карточки'],
  'Мышечная тк.Скел. мыш. тк': ['yushkantseva', 33, 81, 'manual', 'рисунок «Скелетная мышечная ткань»'],
  'Мышечная тк.Скел. мыш. ткань.б.ув': ['yushkantseva', 33, 81, 'manual', 'тот же рисунок «Скелетная мышечная ткань»'],
  'Надпочечник': ['kuznetsov', 213, 252, 'manual', 'рисунок «Надпочечник кошки. Общий вид»'],
  'Небная миндалина': ['yushkantseva', 60, 165, 'manual', 'рисунок «Небная миндалина»'],
  'Неороговевающий эпителий роговицы': ['kuznetsov', 57, 85, 'manual', 'рисунок «Многослойный плоский неороговевающий эпителий роговицы глаза»'],
  'Нервная тк. Нейроны. Хроматофильная субстанция': ['yushkantseva', 35, 88, 'manual', 'название рисунка содержит «Глыбки хроматофильной субстанции (субстанции Ниссля)»'],
  'Нервная тк.Миел. нервн. вол': ['kuznetsov', 104, 141, 'manual', 'рисунок «Миелиновые нервные волокна»'],
  'Околоушная железа': ['kuznetsov', 222, 262, 'manual', 'рисунок «Околоушная слюнная железа»'],
  'Периферический нерв': ['kuznetsov', 113, 152, 'manual', 'рисунок «Поперечный срез периферического нерва»'],
  'Пищеварительный канал. Межмышечное нервное сплетение Ауэрб': ['kuznetsov', 233, 272, 'needs_review', 'рисунок «Интрамуральные нервные сплетения пищеварительного тракта. Схема» — нумерованной легенды нет'],
  'Пищевод': ['yushkantseva', 65, 178, 'manual', 'рисунок «Пищевод, верхняя треть (участок стенки)»'],
  'Пластинчатое тельце': ['kuznetsov', 107, null, 'needs_review', 'на с. 107 подпись «пластинчатое тельце в поджелудочной железе» без номера рисунка'],
  'Подчелюстная железа': ['yushkantseva', 61, 168, 'synonym', 'подчелюстная = поднижнечелюстная; рисунок «Поднижнечелюстная слюнная железа»'],
  'Почка': ['yushkantseva', 82, 218, 'manual', 'рисунок «Почка (общий вид)»'],
  'Развитие кости на месте мезенхимы': ['yushkantseva', 30, 74, 'manual', 'рисунок «Развитие костной ткани непосредственно из мезенхимы (прямой остеогенез)»'],
  'Ретикулярная ткань': ['kuznetsov', 187, 228, 'needs_review', 'рисунок «Ретикулярные волокна в лимфоузле», в легенде 1 пункт'],
  'Селезенка': ['yushkantseva', 53, 142, 'exact', 'название рисунка совпадает'],
  'Семенник': ['yushkantseva', 87, 229, 'synonym', 'семенник = яичко; рисунок «Яичко. Извитые семенные канальцы»'],
  'Сердечная мышечная ткань': ['yushkantseva', 34, 84, 'manual', 'рисунок «Сердечная мышечная ткань»'],
  'Сетчатка глаза': ['yushkantseva', 44, 118, 'manual', 'рисунок «Глаз. Сетчатая оболочка»'],
  'Соед.тк. Фибробласты': ['yushkantseva', 27, 67, 'manual', 'рисунок «Клетки соединительной ткани», пункт А — фибробласт'],
  'Сосочки языка': ['yushkantseva', 59, 161, 'manual', 'рисунок «Язык. Дорсальная поверхность»'],
  'Сперматозоиды': ['kuznetsov', 344, 377, 'manual', 'рисунок «Сперматозоиды человека»'],
  'Спинальный ганглий': ['kuznetsov', 114, 153, 'manual', 'рисунок «Спинномозговой узел»'],
  'Тимус': ['yushkantseva', 51, 139, 'synonym', 'тимус = вилочковая железа; рисунок «Вилочковая железа. Долька»'],
  'Толстая кишка': ['yushkantseva', 71, 189, 'exact', 'название рисунка совпадает'],
  'Тонкая кишка': ['yushkantseva', 68, 183, 'exact', 'название рисунка совпадает'],
  'Трахея': ['yushkantseva', 78, 206, 'manual', 'рисунок «Трахея (участок задней стенки)»'],
  'Трубчатая кость': ['kuznetsov', 81, 110, 'manual', 'рисунок «Пластинчатая костная ткань», подзаголовок «Поперечный срез диафиза декальцинированной трубчатой кости»'],
  'Хрящ.тк. Эласт. хрящ': ['kuznetsov', 80, 108, 'manual', 'рисунок «Эластическая хрящевая ткань ушной раковины»'],
  'Хрящ.тк. Эласт. хрящ.б. ув': ['kuznetsov', 80, 108, 'manual', 'тот же рисунок «Эластическая хрящевая ткань ушной раковины»'],
  'Хрящ.тк.Волокн. хрящ': ['yushkantseva', 29, 73, 'manual', 'рисунок «Коллагеноволокнистая хрящевая ткань»'],
  'Цилиндрический эпителий': ['kuznetsov', 55, 82, 'manual', 'рисунок «Однослойный цилиндрический эпителий тонкой кишки»'],
  'Цилиндрический эпителий (тонкая кишка)': ['kuznetsov', 55, 82, 'manual', 'тот же рисунок «Однослойный цилиндрический эпителий тонкой кишки»'],
  'Шеечная петля': ['yushkantseva', 63, 174, 'manual', 'в легенде рис. 174 пункт 4.6 «формирующаяся шеечная петля»'],
  'Щитовидная железа': ['yushkantseva', 55, 150, 'manual', 'рисунок «Участок щитовидной железы»'],
  'Эластический хрящ': ['kuznetsov', 80, 108, 'manual', 'рисунок «Эластическая хрящевая ткань ушной раковины»'],
  'Эмалевый орган': ['yushkantseva', 64, 176, 'manual', 'рисунок «Поздняя стадия развития зуба. Участок в области верхушки эмалевого органа»'],
  'Эмбриогенез.Плацента, плодная часть': ['kuznetsov', 363, 396, 'manual', 'рисунок «Плацента человека. Срез. Плодная часть»'],
  'Эмбриогенез.Плацента,материнская часть': ['kuznetsov', 362, 395, 'needs_review', 'материнская часть подписана на схеме рис. 395, но рисунок называется «Плацента человека. Схема»'],
  'Эмбриология. Первичная полоска': ['kuznetsov', 45, 69, 'manual', 'рисунок «Зародыш курицы (поперечный срез), стадия первичной полоски»'],
  'Эмбриология.Осевые органы': ['kuznetsov', 47, 72, 'manual', 'рисунок «Зародышевый диск курицы на стадии образования осевых зачатков»'],
  'Эпителий. Многорядный эпителий': ['yushkantseva', 17, 36, 'manual', 'название рисунка содержит «реснитчатый (мерцательный) эпителий (трахея)»'],
  'Эпителий. Многрядный эпителий б.ув': ['yushkantseva', 17, 36, 'manual', 'тот же рисунок'],
  'Эпителий.Многосл. неорог.эпит': ['kuznetsov', 57, 85, 'manual', 'рисунок «Многослойный плоский неороговевающий эпителий роговицы глаза»'],
  'Эпителий.Многосл. неорог.эпит.б. ув': ['kuznetsov', 57, 85, 'manual', 'тот же рисунок'],
  'Язык': ['yushkantseva', 59, 161, 'manual', 'рисунок «Язык. Дорсальная поверхность»'],
  'Яичник': ['yushkantseva', 91, 238, 'manual', 'рисунок «Яичник. Участок коркового вещества»'],
  'Яйцеклетка': ['kuznetsov', 37, 61, 'manual', 'рисунок «Яйцеклетка и редукционное тельце аскариды»'],
  'Сердце': ['kuznetsov', 169, 211, 'needs_review', 'общего препарата «сердце» в атласах нет: есть «Клапан сердца» (рис. 205), «Стенка сердца быка» (рис. 209), «Стенка сердца: сосуды сердца» (рис. 211)'],
  'Сухожилие': ['kuznetsov', 75, 101, 'needs_review', 'кандидат — «Плотная оформленная волокнистая соединительная ткань коллагенового типа» (сухожилие), название рисунка карточку не подтверждает'],
  'Соед.тк. Эласт. волокна и туч.кл': ['yushkantseva', 27, 66, 'needs_review', 'кандидат — «Рыхлая волокнистая соединительная ткань (пленочный препарат)»: в легенде есть эластические волокна и тучные клетки'],
  'Мелкие сосуды': ['yushkantseva', 48, 130, 'needs_review', 'кандидаты — «Сосуды микроциркуляторного русла» (рис. 129) и «Артериола, венула и капилляры» (рис. 130); какой именно снимок на карточке — по OCR не решается'],
};


/** Сопоставление карточек с легендами. Строгие правила: exact_title | CURATED(manual/synonym) | needs_review. */
function buildCardMap(catalog, cards) {
  const byRef = new Map(catalog.map((f) => [`${f.atlas}|${f.pdf_page}|${f.fig_no}`, f]));
  const byTitle = new Map();
  for (const f of catalog) {
    for (const t of [f.title, f.title_core]) {
      const key = normTitle(t || '');
      if (!key) continue;
      byTitle.set(key, (byTitle.get(key) || []).concat([f]));
    }
  }
  // грубый отбор кандидатов для needs_review (только чтобы человеку было что смотреть)
  const keyTokens = (s) => normTitle(s).split(' ').filter((w) => w.length > 2 && !STOP_TOKENS.has(w));
  const nameResult = new Map();
  const names = [...new Set(cards.map((c) => c.name))];
  for (const name of names) {
    const cur = CURATED[name];
    let res = { status: 'no_legend', match_kind: null, note: '', fig: null, candidates: [] };
    if (cur) {
      const [atlas, page, figNo, kind, note] = cur;
      const fig = byRef.get(`${atlas}|${page}|${figNo}`) || null;
      if (!fig) {
        res = { status: 'needs_review', match_kind: kind, note: `рисунок не найден в каталоге (${atlas} с.${page} рис.${figNo})`, fig: null, candidates: [] };
      } else if (kind === 'needs_review') {
        res = { status: 'needs_review', match_kind: 'manual', note, fig, candidates: [] };
      } else if (!fig.items.length || fig.items.length < 2) {
        res = { status: 'needs_review', match_kind: kind, note: `${note} → в легенде ${fig.items.length} пункт(ов), публиковать рано`, fig, candidates: [] };
      } else if (fig.fig_no == null) {
        res = { status: 'needs_review', match_kind: kind, note: `${note}; номер рисунка не распознан`, fig, candidates: [] };
      } else {
        res = { status: 'matched', match_kind: kind, note, fig, candidates: [] };
      }
    } else {
      const hits = (byTitle.get(normTitle(name)) || []).filter((f, i, a) => a.indexOf(f) === i);
      if (hits.length === 1 && hits[0].items.length >= 2 && hits[0].fig_no != null) {
        res = { status: 'matched', match_kind: 'exact_title', note: 'название рисунка дословно совпадает с названием карточки', fig: hits[0], candidates: [] };
      } else if (hits.length > 1) {
        res = { status: 'needs_review', match_kind: null, note: `одинаковых названий рисунков несколько (${hits.length}) — нужен выбор по снимку`, fig: null, candidates: hits.map(briefFig) };
      } else {
        const nk = keyTokens(name);
        const cands = [];
        for (const f of catalog) {
          const ft = new Set(keyTokens(f.title_core || f.title || ''));
          if (!ft.size) continue;
          const inter = nk.filter((t) => ft.has(t)).length;
          const score = nk.length ? inter / nk.length : 0;
          if (score >= 0.5 && f.items.length >= 2) cands.push({ score: Math.round(score * 100) / 100, ...briefFig(f) });
        }
        cands.sort((a, b) => b.score - a.score);
        if (cands.length) {
          res = { status: 'needs_review', match_kind: null, note: 'автосопоставление не подтверждено вручную', fig: null, candidates: cands.slice(0, 3) };
        } else {
          res = { status: 'no_legend', match_kind: null, note: 'подходящего рисунка в двух атласах нет', fig: null, candidates: [] };
        }
      }
    }
    nameResult.set(name, res);
  }

  const out = cards.map((c) => {
    const r = nameResult.get(c.name);
    const rec = {
      card_id: c.id,
      card_name: c.name,
      status: r.status,
      match_kind: r.match_kind,
      note: r.note,
      atlas: r.fig ? r.fig.atlas : null,
      atlas_title: r.fig ? r.fig.atlas_title : null,
      pdf_page: r.fig ? r.fig.pdf_page : null,
      book_page: r.fig ? r.fig.book_page : null,
      fig_no: r.fig ? r.fig.fig_no : null,
      title: r.fig ? r.fig.title : null,
      stain: r.fig ? r.fig.stain : null,
      magnification: r.fig ? r.fig.magnification : null,
      legend: r.fig ? r.fig.items : null,
      legend_continuation: r.fig && r.fig.continuation ? r.fig.continuation : null,
      legend_flags: r.fig ? r.fig.flags : [],
      legend_source_id: r.fig ? r.fig.id : null,
    };
    if (r.status === 'needs_review') rec.candidates = r.candidates;
    return rec;
  });

  const statusCount = (arr) => arr.reduce((acc, x) => (acc[x.status] = (acc[x.status] || 0) + 1, acc), {});
  const namesSummary = [...nameResult.entries()].map(([name, r]) => ({ name, status: r.status, note: r.note, fig: r.fig ? briefFig(r.fig) : null }));
  return { out, namesSummary, statusCount };
}

function briefFig(f) {
  return {
    id: f.id, atlas: f.atlas, pdf_page: f.pdf_page, book_page: f.book_page,
    fig_no: f.fig_no, title: f.title, items: f.items.length, flags: f.flags,
  };
}

const STOP_TOKENS = new Set(['ткань', 'ткани', 'тканей', 'препарат', 'препарата', 'срез', 'среза', 'срезы',
  'окраска', 'увеличение', 'большое', 'малое', 'общий', 'вид', 'схема', 'строение', 'развития', 'развитие',
  'участок', 'часть', 'клетка', 'клетки', 'клеток']);

/* --------------------------------------------------------------- каталог out */

const normTitle = (s) => s.toLowerCase()
  .replace(/ё/g, 'е')
  .replace(/[«»"'`]/g, '')
  .replace(/[.,;:!?()\[\]]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/** Номер рисунка должен расти по страницам; выпавшие из последовательности помечаем. */
function flagNumberConflicts(catalog) {
  const byAtlas = {};
  for (const f of catalog) (byAtlas[f.atlas] = byAtlas[f.atlas] || []).push(f);
  for (const list of Object.values(byAtlas)) {
    const pages = [...new Set(list.map((f) => f.pdf_page))].sort((a, b) => a - b);
    let prevMax = 0;
    for (const pg of pages) {
      const figs = list.filter((f) => f.pdf_page === pg && f.fig_no != null);
      for (const f of figs) if (f.fig_no < prevMax - 2) f.flags.push('fig_number_conflict');
      const pageMax = figs.reduce((m, f) => Math.max(m, f.fig_no), 0);
      // страница не может обгонять предыдущие больше чем на 25 номеров — это OCR-ошибка номера
      if (pageMax > prevMax + 25) {
        for (const f of figs) if (f.fig_no === pageMax) f.flags.push('fig_number_conflict');
        continue;
      }
      if (pageMax > prevMax) prevMax = pageMax;
    }
  }
}

function writeOutputs(catalog, map, summary, cards) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'catalog.json'), JSON.stringify(catalog, null, 1), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'card-legend-map.json'), JSON.stringify(map, null, 1), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 1), 'utf8');
  if (cards) fs.writeFileSync(path.join(OUT_DIR, 'needs-review.md'), renderNeedsReview(map, cards), 'utf8');
}

/** Человекочитаемый список того, что нельзя публиковать. */
function renderNeedsReview(map, cards) {
  const counts = new Map();
  for (const c of cards) counts.set(c.name, (counts.get(c.name) || 0) + 1);
  const out = ['# needs_review: карточки и названия без уверенной легенды', '',
    'Сгенерировано из `card-legend-map.json`. Публиковать эти карточки с легендой нельзя:',
    'нужна сверка снимка карточки или бумажного атласа.', '', '## needs_review', ''];
  const seen = new Set();
  for (const r of map) {
    if (r.status !== 'needs_review' || seen.has(r.card_name)) continue;
    seen.add(r.card_name);
    out.push(`### ${r.card_name} — ${counts.get(r.card_name)} шт.`);
    out.push(`- причина: ${r.note}`);
    if (r.title) out.push(`- кандидат: ${r.atlas_title}, pdf с. ${r.pdf_page}, ${r.fig_no ? 'рис. ' + r.fig_no : 'без номера рисунка'} — «${r.title}»`);
    for (const c of r.candidates || []) out.push(`  - альтернатива: ${c.atlas} pdf с. ${c.pdf_page}, рис. ${c.fig_no} — «${c.title}» (score ${c.score ?? '—'}, пунктов ${c.items})`);
    out.push('');
  }
  out.push('## no_legend (препарата нет в двух атласах)', '');
  const seen2 = new Set();
  for (const r of map) {
    if (r.status !== 'no_legend' || seen2.has(r.card_name)) continue;
    seen2.add(r.card_name);
    out.push(`- **${r.card_name}** — ${counts.get(r.card_name)} шт.: ${r.note}`);
  }
  return out.join('\n') + '\n';
}

/* --------------------------------------------------------------------- main */

/** Страницы, где заголовок «Рис. N» потерян целиком: собираем блок как fig_no=null. */
function headerlessFigures(catalog, pages, normalizations) {
  const have = new Set(catalog.map((f) => `${f.atlas}:${f.pdf_page}`));
  const added = [];
  for (const page of pages) {
    if (have.has(`${page.atlas}:${page.page}`)) continue;
    const lines = page.lines.filter((l) => !RUNNING_HEAD_RE.test(l) && !ALONE_NUM_RE.test(l) && l.trim());
    const marks = lines.filter((l) => ISO_MARK_RE.test(l));
    if (marks.length < 3) continue;
    let titleLine = lines.find((l) => ISO_MARK_RE.test(l) === false && /[а-яё]/i.test(l)) || '';
    if (!plausibleTitle(titleLine)) titleLine = '';
    const fig = {
      atlas: page.atlas,
      pdf_page: page.page,
      book_page: bookPageFromHead(extractRunningHead(page.lines), page.atlas, page.page),
      fig_no: null,
      title: normalizeText(titleLine, normalizations).slice(0, 160),
      title_core: '',
      stain: (lines.find((l) => /^Окраска/i.test(l)) || '').trim(),
      magnification: '',
      items: [],
      sections: [],
      flags: ['header_missing_page'],
      raw_lines: lines,
      line_index_start: 0,
    };
    fig.title_core = fig.title;
    extractItems(fig, normalizations);
    fig.id = `${fig.atlas}:${String(fig.pdf_page).padStart(3, '0')}:figx`;
    fig.atlas_title = ATLAS_TITLES[fig.atlas];
    fig.title_full = fig.title;
    if (!fig.title) fig.flags.push('no_title');
    if (!fig.stain) fig.flags.push('no_stain');
    catalog.push(fig);
    added.push(fig.id);
  }
  return added;
}

function main() {
  const pages = loadPages();
  const { catalog, byPage, normalizations } = buildCatalog(pages);
  const conts = stitchContinuations(catalog, byPage, pages, normalizations);
  const added = headerlessFigures(catalog, pages, normalizations);
  console.log(`pages=${pages.length} figures=${catalog.length} continuations=${conts.length} headerless=${added.length}`);
  console.log('figures with title+3 items:', catalog.filter((f) => f.title && f.items.length >= 3).length);
  flagNumberConflicts(catalog);
  const cardsRaw = JSON.parse(fs.readFileSync(CARDS_PATH, 'utf8'));
  const cards = Array.isArray(cardsRaw) ? cardsRaw : cardsRaw.cards;
  const { out: cardMap, namesSummary, statusCount } = buildCardMap(catalog, cards);
  const cardStatuses = statusCount(cardMap);
  const nameStatuses = statusCount(namesSummary.map((n) => ({ status: n.status })));
  const summary = {
    base_commit: process.env.BASE_COMMIT || gitHead(),
    generated: new Date().toISOString().slice(0, 10),
    pages: pages.length,
    figures: catalog.length,
    figures_with_title_3items: catalog.filter((f) => f.title && f.items.length >= 3).length,
    figures_with_number: catalog.filter((f) => f.fig_no != null).length,
    figures_without_number: catalog.filter((f) => f.fig_no == null).length,
    normalizations: [...normalizations],
    per_atlas: Object.fromEntries(Object.keys(ATLAS_TITLES).map((a) => [a, {
      pages: pages.filter((p) => p.atlas === a).length,
      figures: catalog.filter((f) => f.atlas === a).length,
    }])),
    cards_total: cards.length,
    cards_by_status: cardStatuses,
    names_total: namesSummary.length,
    names_by_status: nameStatuses,
    synonym_matches: cardMap.filter((c) => c.match_kind === 'synonym').length,
    exact_title_matches: namesSummary.filter((n) => n.status === 'matched' && n.fig && n.fig.title
      && normTitle(n.fig.title) === normTitle(n.name)).length,
    curated_exact: Object.values(CURATED).filter((v) => v[3] === 'exact').length,
    manual_matches: cardMap.filter((c) => c.match_kind === 'manual' && c.status === 'matched').length,
    thin_legends: [...new Map(cardMap.filter((c) => c.status === 'matched' && c.legend && c.legend.length < 4)
      .map((c) => [c.card_name, { card_name: c.card_name, fig: c.fig_no, items: c.legend.length }])).values()],
    no_legend_names: namesSummary.filter((n) => n.status === 'no_legend').map((n) => n.name),
    needs_review_names: namesSummary.filter((n) => n.status === 'needs_review')
      .map((n) => ({ name: n.name, note: n.note, fig: n.fig })),
    catalog_flags: catalog.reduce((acc, f) => { for (const fl of f.flags) acc[fl] = (acc[fl] || 0) + 1; return acc; }, {}),
    cards_source: CARDS_PATH,
  };
  writeOutputs(catalog, cardMap, summary, cards);
  console.log(JSON.stringify(cardStatuses), JSON.stringify(nameStatuses));
  console.log(JSON.stringify(summary.per_atlas));
}

main();
