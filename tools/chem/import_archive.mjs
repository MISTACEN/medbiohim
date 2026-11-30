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

const slugify = (s) => s.toLowerCase()
  .replace(/[^a-zа-я0-9]+/gi, "-")
  .replace(/^-|-$/g, "");

const data = JSON.parse(fs.readFileSync(ITEMS, "utf8"));
const answers = ANSWERS && fs.existsSync(ANSWERS) ? JSON.parse(fs.readFileSync(ANSWERS, "utf8")) : {};
const answerFor = (uid) => answers[uid] || null;

const buckets = new Map();
let items = 0, withAnswer = 0, withoutAnswer = 0;

// Первый проход: классификация по ключевым словам; «прочее» доопределяем по соседям.
const flat = [];
for (const part of data.parts) {
  for (const it of part.items) {
    items++;
    const uid = it.uid;
    const ans = answerFor(uid);
    if (ans) withAnswer++; else withoutAnswer++;
    const haystack = [it.question, it.raw_text, (it.options || []).map((o) => o.text).join(" "), (it.enumerations || []).map((e) => e.text).join(" ")].join(" ");
    flat.push({ it, lesson: pickLesson(haystack), ans });
  }
}

let filledByNeighbour = 0;
for (let i = 0; i < flat.length; i++) {
  if (flat[i].lesson.n !== 0) continue;
  // ближайший классифицированный сосед: сначала назад, затем вперёд
  let prev = null, next = null;
  for (let j = i - 1; j >= 0 && j >= i - 6; j--) if (flat[j].lesson.n !== 0) { prev = flat[j].lesson; break; }
  for (let j = i + 1; j < flat.length && j <= i + 6; j++) if (flat[j].lesson.n !== 0) { next = flat[j].lesson; break; }
  const chosen = prev || next;
  if (chosen) { flat[i].lesson = { ...chosen, score: 0, byNeighbour: true }; filledByNeighbour++; }
}

for (const f of flat) {
  const lesson = f.lesson;
  if (!buckets.has(lesson.n)) buckets.set(lesson.n, { lesson, items: [] });
  buckets.get(lesson.n).items.push({ ...f.it, __answer: f.ans, __lesson: lesson.n });
}

console.log(`пунктов: ${items} | с ответом: ${withAnswer} | без ответа: ${withoutAnswer}`);
console.log("\nраспределение по занятиям плана:");
for (const [n, b] of [...buckets.entries()].sort((a, c) => a[0] - c[0])) {
  const closed = b.items.filter((i) => i.type === "closed").length;
  const imgs = b.items.filter((i) => (i.images || []).length).length;
  console.log(`  ${String(n).padStart(2)}. ${b.lesson.title.padEnd(40)} ${String(b.items.length).padStart(3)} (закрытых ${closed}, с картинками ${imgs})`);
}

if (!APPLY) {
  console.log("\nотчёт: файлы не создавались");
  process.exit(0);
}
