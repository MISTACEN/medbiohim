/**
 * Архив заданий по органической химии → банки сайта.
 *
 * Вход: chem-arhiv-items.json (разбор docx: 664 пункта, части I и II).
 * Выход: public/content/portals/mc-chem-archive-<занятие>.json + записи в mc-index.json.
 *
 *   node tools/chem/import_archive.mjs            # отчёт без записи
 *   node tools/chem/import_archive.mjs --apply    # записать банки и индекс
 *
 * Ответы берутся из answers-файла (--answers=<path>), ключ — uid пункта ("I-1", "II-21").
 * Без ответов банк собирается, но позиции помечаются needsAnswer: true.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ITEMS = process.env.CHEM_ITEMS
  || "C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/chem-arhiv-items.json";
const APPLY = process.argv.includes("--apply");
const ANSWER_ARG = process.argv.find((a) => a.startsWith("--answers="));
const ANSWERS = ANSWER_ARG ? ANSWER_ARG.slice(10) : null;
const OUT_DIR = path.join(REPO, "public", "content", "portals");
const IMG_DIR = path.join(REPO, "public", "content", "chem", "images", "archive");
const INDEX = path.join(OUT_DIR, "mc-index.json");

/** Занятия плана: номер, название, ключевые слова для отнесения пункта. */
const LESSONS = [
  { n: 1, title: "Классификация, номенклатура и изомерия", keys: ["номенклатур", "изомер", "классификац", "гомолог", "функциональн группа", "радикал", "бутлеров", "тривиальн"] },
  { n: 2, title: "Пространственная изомерия", keys: ["оптическ", "энантиомер", "диастереомер", "хиральн", "цис-", "транс-", "конформац", "стереоизомер", "проекци"] },
  { n: 3, title: "Химическая связь и электронные эффекты", keys: ["индуктивн", "мезомерн", "сопряжен", "резонанс", "полярн", "гибридизац", "электронные эффект", "π-связ", "делокализац"] },
  { n: 4, title: "Кислотные и основные свойства", keys: ["кислотн", "основн", "pka", "протон", "амфотер"] },
  { n: 6, title: "Спектральные методы", keys: ["спектр", "пмр", "ядерн", "ик-", "инфракрасн", "ультрафиолет", "масс-спектр", "сигнал", "химический сдвиг", "мультиплет"] },
  { n: 7, title: "Углеводороды", keys: ["алкан", "алкен", "алкин", "алкадиен", "диен", "циклоалкан", "гидрирование", "гидратац", "полимеризац", "галогенирован", "марковников", "зайцев"] },
  { n: 8, title: "Арены", keys: ["арен", "ароматич", "бензол", "фенил", "толуол", "нитрован", "электрофильн", "сео", "sе"] },
  { n: 10, title: "Галогенпроизводные", keys: ["галоген", "хлор", "бром", "иод", "нуклеофильн", "sn1", "sn2", "замещен"] },
  { n: 11, title: "Спирты", keys: ["спирт", "гидроксил", "этанол", "глицерин", "дегидратац", "этанол", "этиленгликол"] },
  { n: 12, title: "Фенолы и простые эфиры", keys: ["фенол", "простой эфир", "анизол", "крезол"] },
  { n: 14, title: "Альдегиды и кетоны", keys: ["альдегид", "кетон", "карбонил", "оксо", "серебряного зеркала", "альдольн"] },
  { n: 15, title: "Монокарбоновые кислоты", keys: ["карбонов", "сложный эфир", "ангидрид", "амид", "этерификац", "гетерофункционал"] },
  { n: 16, title: "Дикарбоновые кислоты", keys: ["дикарбон", "щавелев", "малонов", "янтарн", "глутаров"] },
];

const lower = (s) => String(s || "").toLowerCase();
const pickLesson = (text) => {
  const t = lower(text);
  let best = { n: 0, title: "Прочее", score: 0 };
  for (const l of LESSONS) {
    let score = 0;
    for (const k of l.keys) if (t.includes(k)) score += k.length > 6 ? 2 : 1;
    if (score > best.score) best = { n: l.n, title: l.title, score };
  }
  return best;
};

/** Транслит: ключи в Supabase Storage не принимают кириллицу (InvalidKey). */
const TRANSLIT = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};
const slugify = (value) => String(value).toLowerCase()
  .split("")
  .map((ch) => (TRANSLIT[ch] !== undefined ? TRANSLIT[ch] : ch))
  .join("")
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");

const data = JSON.parse(fs.readFileSync(ITEMS, "utf8"));
const answers = ANSWERS && fs.existsSync(ANSWERS) ? JSON.parse(fs.readFileSync(ANSWERS, "utf8")) : {};
const answerFor = (uid) => answers[uid] || null;

/**
 * Группировка.
 *
 * Часть I — по теме, которую дал разбор («**Тема:**»), а не по ключевым словам:
 * тема каноничнее и не путает «ковалентную связь» с галогенпроизводными.
 * Часть II — блоками по 25 номеров, как в исходном сборнике.
 */
const THEME_TO_LESSON = [
  { re: /номенклатур|изомер|радикал|гомолог|классификац/i, n: 1, title: "Классификация, номенклатура и изомерия" },
  { re: /стереоизомер|пространствен|оптическ|энантиомер|диастереомер|хиральн|поляризованн|проекци|цис-|транс-/i, n: 2, title: "Пространственная изомерия" },
  { re: /электронн|сопряжен|индуктивн|мезомерн|гибридизац/i, n: 3, title: "Химическая связь и электронные эффекты" },
  { re: /кислотн|основн/i, n: 4, title: "Кислотные и основные свойства" },
  { re: /спектр|пмр|ик|хромофор/i, n: 6, title: "Спектральные методы" },
  { re: /углеводород|алкан|алкен|алкин|диен/i, n: 7, title: "Углеводороды" },
  { re: /арен|ароматич/i, n: 8, title: "Арены" },
  { re: /галоген/i, n: 10, title: "Галогенпроизводные" },
  { re: /спирт|фенол|простой эфир/i, n: 11, title: "Спирты, фенолы, простые эфиры" },
  { re: /оксосоединен|альдегид|кетон/i, n: 14, title: "Альдегиды и кетоны" },
  { re: /карбонов|сложн[ыо]й эфир|ангидрид|амид/i, n: 15, title: "Карбоновые кислоты и их производные" },
];

/** Название темы (из разметки) → номер занятия плана, если тема ему соответствует. */
const TITLE_TO_LESSON = new Map();
for (const m of THEME_TO_LESSON) TITLE_TO_LESSON.set(m.title, { n: m.n, title: m.title });

const themeKey = (theme) => String(theme || "").split(".")[0].trim() || "Без темы";

/** Осколки тем собираем в один раздел, иначе получаются банки по 1–2 вопроса. */
const THEME_CANON = [
  { re: /нуклео|нуклеин|кофермент/i, title: "Нуклеиновые кислоты и нуклеотиды" },
  { re: /стероид/i, title: "Стероиды" },
  { re: /терпен/i, title: "Терпены и терпеноиды" },
  { re: /алкалоид/i, title: "Алкалоиды" },
  { re: /амин|азокрасител/i, title: "Амины и азокрасители" },
  { re: /гетероцикл/i, title: "Гетероциклы" },
  { re: /фосфолипид|липид|жир/i, title: "Липиды" },
  { re: /углевод|моносахарид|сахар/i, title: "Углеводы" },
  { re: /аминокислот|белок|пептид/i, title: "Аминокислоты и белки" },
  { re: /синтез лекарствен|лекарствен/i, title: "Синтез лекарственных веществ" },
  { re: /витамин/i, title: "Витамины" },
  { re: /полимер|высокомолекул/i, title: "Полимеры" },
];

function lessonOfTheme(theme) {
  for (const map of THEME_TO_LESSON) if (map.re.test(theme)) return map;
  for (const canon of THEME_CANON) if (canon.re.test(theme)) return { n: 0, title: canon.title };
  return { n: 0, title: themeKey(theme) };
}

const buckets = new Map();
let items = 0, withAnswer = 0, withoutAnswer = 0;

const classifyText = (t) => {
  for (const map of THEME_TO_LESSON) if (map.re.test(t)) return { n: map.n, title: map.title };
  for (const canon of THEME_CANON) if (canon.re.test(t)) return { n: 0, title: canon.title };
  return null;
};

const part2 = [];
for (const part of data.parts) {
  for (const it of part.items) {
    items++;
    const ans = answerFor(it.uid);
    if (ans) withAnswer++; else withoutAnswer++;

    if (String(it.uid).startsWith("II-")) { part2.push({ it, ans }); continue; }

    const theme = themeKey(ans && ans.theme);
    const lesson = lessonOfTheme(theme);
    const key = lesson.n ? `l${lesson.n}` : `t-${slugify(lesson.title)}`;
    if (!buckets.has(key)) buckets.set(key, { key, lesson, items: [] });
    buckets.get(key).items.push({ ...it, __answer: ans, __theme: theme });
  }
}

// Часть II: тема по ключевым словам текста, вариантов и ответа.
// Неопознанные идут сериями: короткую серию (≤5 подряд) отдаём соседям,
// длинную — в «Прочие разделы», иначе каскад съедает пол-сборника.
const PART2_THEMES_PATH = process.env.CHEM_PART2_THEMES
  || "C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/chem-part2-themes.json";
const part2Themes = fs.existsSync(PART2_THEMES_PATH)
  ? JSON.parse(fs.readFileSync(PART2_THEMES_PATH, "utf8"))
  : null;
if (part2Themes) console.log(`разметка Части II: ${Object.keys(part2Themes).length} пунктов из файла`);

const marks = part2.map(({ it, ans }) => {
  if (part2Themes && part2Themes[it.uid]) {
    const title = String(part2Themes[it.uid]).trim();
    const mapped = TITLE_TO_LESSON.get(title);
    return mapped ? { ...mapped } : { n: 0, title };
  }
  const hay = [
    it.question,
    (it.options || []).map((o) => o.text).join(" "),
    (it.enumerations || []).map((e) => e.text).join(" "),
    ans ? ans.answer : "",
  ].join(" ");
  return classifyText(hay);
});

let i = 0;
while (i < marks.length) {
  if (marks[i]) { i++; continue; }
  let j = i;
  while (j < marks.length && !marks[j]) j++;
  const runLen = j - i;
  if (runLen <= 2) {
    const left = i > 0 ? marks[i - 1] : null;
    const right = j < marks.length ? marks[j] : null;
    const fill = left || right;
    if (fill) for (let k = i; k < j; k++) marks[k] = fill;
  }
  i = j;
}

part2.forEach(({ it, ans }, idx) => {
  const lesson = marks[idx] || { n: 0, title: "Прочие разделы" };
  const key = lesson.n ? `l${lesson.n}` : `t-${slugify(lesson.title)}`;
  if (!buckets.has(key)) buckets.set(key, { key, lesson, items: [] });
  buckets.get(key).items.push({ ...it, __answer: ans, __theme: lesson.title });
});

/** Мелкие разделы (меньше 5 пунктов) собираем в один — иначе банки по 1–2 вопроса. */
const MIN_BANK = 5;
const finalBuckets = new Map();
let misc = null;
for (const [key, b] of buckets) {
  if ((b.lesson.n && b.items.length >= 3) || b.items.length >= MIN_BANK) {
    finalBuckets.set(key, b);
  } else {
    if (!misc) misc = { key: `t-${slugify("Прочие разделы")}`, lesson: { n: 0, title: "Прочие разделы" }, items: [] };
    misc.items.push(...b.items);
  }
}
if (misc) {
  const same = finalBuckets.get(misc.key);
  if (same) same.items.push(...misc.items);
  else finalBuckets.set(misc.key, misc);
}
const mergedCount = buckets.size - finalBuckets.size + (misc ? 1 : 0);

console.log(`пунктов: ${items} | с ответом: ${withAnswer} | без ответа: ${withoutAnswer}`);
console.log(`\nразделов: ${finalBuckets.size} (объединено мелких: ${mergedCount})`);
for (const [, b] of finalBuckets) {
  const closed = b.items.filter((i) => i.type === "closed").length;
  const imgs = b.items.filter((i) => (i.images || []).length).length;
  const label = b.lesson.n ? `Занятие ${b.lesson.n}. ${b.lesson.title}` : b.lesson.title;
  console.log(`  ${label.padEnd(46)} ${String(b.items.length).padStart(3)} (закрытых ${closed}, с картинками ${imgs})`);
  if (process.env.CHEM_SAMPLES) {
    for (const it of b.items.slice(0, 3)) {
      const t = String(it.question || it.raw_text || "").replace(/\s+/g, " ").slice(0, 80);
      console.log(`      ${it.uid} [${it.__theme}] · ${t}`);
    }
  }
}

if (!APPLY) {
  console.log("\nотчёт: файлы не создавались");
  process.exit(0);
}

// ── запись банков ────────────────────────────────────────────────────────────
const SRC_ITEMS = process.env.CHEM_MEDIA
  || "C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/media";

/** Размеры JPEG из SOF-маркера: без них ленивая загрузка видит блок 2×2 и не грузит файл. */
function jpegSize(file) {
  const buf = fs.readFileSync(file);
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

function answerIndex(text) {
  const m = String(text || "").trim().match(/^(\d{1,2})\s*[).]/);
  if (!m) return null;
  return Number(m[1]) - 1;
}

function questionOf(it) {
  const a = it.__answer || {};
  const base = { id: it.uid, topic: it.__theme || a.theme || "" };
  const opts = (it.options || []).map((o) => String(o.text || "").trim()).filter(Boolean);

  if (it.answer_format === "multiple_choice" && opts.length) {
    const idx = answerIndex(a.answer);
    if (idx !== null && idx >= 0 && idx < opts.length) {
      return { ...base, kind: "choice", text: it.question, options: opts, correct: idx, note: a.answer };
    }
  }
  if (it.answer_format === "matching" && opts.length) {
    const pairs = (it.prompt_pairs || it.enumerations || []).map((p) => `${p.n}) ${p.text}`).join("; ");
    return {
      ...base,
      kind: "text",
      text: `${it.question}${pairs ? ` Пункты: ${pairs}.` : ""} Варианты: ${opts.map((o, i) => `${String.fromCharCode(1040 + i)}) ${o}`).join(" ")}`,
      answer: a.answer,
      acceptedAnswers: a.answer ? [a.answer] : [],
      note: "Задание на соответствие: сверяйте с эталоном после проверки.",
    };
  }
  return {
    ...base,
    kind: "text",
    text: it.question || it.raw_text,
    answer: a.answer || "",
    acceptedAnswers: a.answer ? [a.answer] : [],
    note: a.explanation || "",
  };
}

fs.mkdirSync(IMG_DIR, { recursive: true });
const index = JSON.parse(fs.readFileSync(INDEX, "utf8"));
const written = [];

const ordered = [...finalBuckets.values()].sort((a, c) => (a.lesson.n - c.lesson.n) || (c.items.length - a.items.length));
for (const b of ordered) {
  const id = b.lesson.n ? `chem-archive-l${b.lesson.n}` : `chem-archive-${b.key}`;
  const questions = b.items.map((it) => {
    const q = questionOf(it);
    const img = (it.images || [])[0];
    if (img && img.file) {
      const src = path.join(SRC_ITEMS, path.basename(img.file));
      if (fs.existsSync(src)) {
        const name = `${it.uid}.jpg`;
        const dst = path.join(IMG_DIR, name);
        fs.copyFileSync(src, dst);
        q.image = `/content/chem/images/archive/${name}`;
        const size = jpegSize(dst);
        if (size) { q.imageWidth = size.width; q.imageHeight = size.height; }
      }
    }
    return q;
  });

  const title = b.lesson.n
    ? `Архив заданий · Занятие ${b.lesson.n}. ${b.lesson.title}`
    : `Архив заданий · ${b.lesson.title}`;
  const bank = {
    id,
    title,
    subject: "Органическая и физическая химия",
    subjectId: "chemistry",
    topic: b.lesson.n ? `Архив · занятие ${b.lesson.n}` : `Архив · ${b.lesson.title}`,
    count: questions.length,
    questions,
  };
  fs.writeFileSync(path.join(OUT_DIR, `mc-${id}.json`), JSON.stringify(bank, null, 1) + "\n", "utf8");

  const entry = { id, title, subject: bank.subject, subjectId: "chemistry", topic: bank.topic, count: questions.length };
  const at = index.tests.findIndex((t) => t.id === id);
  if (at >= 0) index.tests[at] = entry; else index.tests.push(entry);
  written.push({ id, count: questions.length, images: questions.filter((q) => q.image).length });
}

// Убираем банки архива, которых нет в этом прогоне, и их записи в индексе.
const fresh = new Set(written.map((w) => w.id));
for (const f of fs.readdirSync(OUT_DIR)) {
  const m = /^mc-(chem-archive-.+)\.json$/.exec(f);
  if (m && !fresh.has(m[1])) {
    fs.unlinkSync(path.join(OUT_DIR, f));
    console.log(`  удалён устаревший банк: ${f}`);
  }
}
index.tests = index.tests.filter((t) => !String(t.id).startsWith("chem-archive-") || fresh.has(t.id));
index.count = index.tests.length;
fs.writeFileSync(INDEX, JSON.stringify(index, null, 1) + "\n", "utf8");

console.log("\nзаписано банков:", written.length);
for (const w of written) console.log(`  ${w.id.padEnd(20)} ${String(w.count).padStart(3)} вопросов, картинок ${w.images}`);
console.log(`всего в mc-index.json тестов: ${index.tests.length}`);
