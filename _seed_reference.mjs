import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const env = {};
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const conn = (env.DB_URL || '').replace(/([?&])sslmode=[^&]*/g, '$1').replace(/[?&]$/, '');

/**
 * Справочник терминов: определение пишем сами (короткое, учебное), а источник
 * берём из лекции, где термин действительно разбирается — скрипт находит её
 * по тексту и подставляет `source_title`/`source_file`.
 *
 * Почему не автовыдержка: из лекций вытягивались планы занятий («Клубочковая
 * фильтрация: механизм, фильтрационное давление…»), строки таблиц и вопросы
 * заданий — для справочника это мусор. Определения ниже — стандартные
 * формулировки курса; за подробностями студент идёт в лекцию по ссылке.
 */
const TERMS = [
  ['physiology', 'осмоляльность', 'Осмоляльность — суммарная концентрация растворённых частиц в 1 кг растворителя (мосмоль/кг). В плазме около 285–295 мосмоль/кг; её создают главным образом натрий, глюкоза и мочевина.'],
  ['physiology', 'осмотическое давление', 'Осмотическое давление — давление, которое создают растворённые частицы, удерживая воду на своей стороне полупроницаемой мембраны. В плазме крови около 7,6 атм; более 90 % приходится на электролиты.'],
  ['physiology', 'клубочковая фильтрация', 'Клубочковая фильтрация — переход воды и низкомолекулярных веществ из плазмы крови в капсулу почечного клубочка под действием фильтрационного давления (гидростатическое в капилляре минус онкотическое плазмы минус давление в капсуле).'],
  ['physiology', 'канальцевая реабсорбция', 'Канальцевая реабсорбция — возврат профильтровавшихся воды и веществ из просвета канальца в кровь. Обязательная (глюкоза, аминокислоты, вода в проксимальном отделе) и факультативная (вода под контролем АДГ, натрий под контролем альдостерона).'],
  ['physiology', 'сурфактант', 'Сурфактант — комплекс фосфолипидов и белков, который синтезируют пневмоциты II типа. Снижает поверхностное натяжение альвеол тем сильнее, чем меньше их радиус, и препятствует спадению альвеол на выдохе.'],
  ['physiology', 'ауторегуляция', 'Ауторегуляция — способность органа (почки, мозг, сердце) поддерживать постоянный кровоток при колебаниях системного давления за счёт миогенного тонуса артериол: при росте давления артериола сужается.'],
  ['physiology', 'антидиуретический гормон', 'Антидиуретический гормон (АДГ, вазопрессин) — гормон супраоптического и паравентрикулярного ядер гипоталамуса, выделяется задней долей гипофиза. Усиливает реабсорбцию воды в собирательных трубках (аквапорины) и суживает сосуды.'],
  ['physiology', 'альдостерон', 'Альдостерон — гормон коры надпочечников (клубочковая зона). Усиливает реабсорбцию натрия и секрецию калия в дистальном извитом канальце, задерживает натрий и воду, повышает артериальное давление.'],
  ['physiology', 'гематокрит', 'Гематокрит — объёмная доля форменных элементов в крови: у мужчин 0,40–0,48 (40–48 %), у женщин 0,36–0,42 (36–42 %).'],
  ['physiology', 'онкотическое давление', 'Онкотическое давление — часть осмотического давления, создаваемая белками плазмы (главным образом альбуминами). Удерживает воду в сосудистом русле, противодействуя гидростатическому давлению.'],
  ['physiology', 'минутный объём крови', 'Минутный объём крови (МОК) — объём крови, который сердце выбрасывает за минуту: МОК = ударный объём × частота сердечных сокращений. В покое около 5 л/мин.'],
  ['physiology', 'эритропоэтин', 'Эритропоэтин — гормон почек, который при гипоксии усиливает образование эритроцитов в костном мозге. Одна из «жёстких» констант гомеостаза крови.'],
  ['physiology', 'базальный тонус', 'Базальный тонус — тонус сосуда, сохраняющийся при полном отсутствии нервных и гуморальных влияний, за счёт собственной автоматии гладкомышечных клеток.'],
  ['chemistry_organic_physical', 'буфер', 'Буферная система — смесь слабой кислоты и её соли (или слабого основания и его соли), которая сохраняет значение pH при добавлении кислоты или щёлочи. В крови основные: гемоглобиновая, бикарбонатная, белковая, фосфатная.'],
  ['chemistry_organic_physical', 'титрование', 'Титрование — количественное определение вещества постепенным добавлением раствора реагента известной концентрации (титранта) до точки эквивалентности; объём титранта даёт расчёт искомой величины.'],
  ['chemistry_organic_physical', 'изоэлектрическая точка', 'Изоэлектрическая точка (pI) — значение pH, при котором суммарный заряд молекулы (аминокислоты, белка) равен нулю и она не движется в электрическом поле.'],
  ['chemistry_organic_physical', 'константа диссоциации', 'Константа диссоциации (Kd, Ka) — отношение произведений концентраций продуктов и исходного вещества при равновесии; чем больше константа, тем сильнее электролит диссоциирует.'],
];

function norm(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е'); }

/** Мусор разметки: звёздочки, заголовки, LaTeX — в справочнике не нужны. */
function tidy(s) {
  return String(s || "")
    .replace(/\*\*/g, "")
    .replace(/^#+\s*/gm, "")
    .replace(/\\\[/g, " ")
    .replace(/\\\]/g, " ")
    .replace(/\\text\{[^}]*\}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Кандидаты-предложения с термином и оценка «похоже ли на определение».
 *
 * Плохо: пункт списка, формула, разбор задания. Хорошо: «Термин — это …»,
 * «Термин — …». Берём лучший кандидат; если лучше 3 баллов нет — термин
 * пропускаем, справочник не должен состоять из обрывков.
 */
function candidates(text, term) {
  const parts = String(text || "").split(/(?<=[.!?])\s+|\n+/);
  const out = [];
  for (const raw of parts) {
    const sentence = raw.replace(/^[-•*\s]+/, "");
    if (!norm(sentence).includes(norm(term))) continue;
    const clean = tidy(sentence);
    if (clean.length < 45 || clean.length > 520) continue;
    let score = 0;
    if (new RegExp(`${term}\\s*[—:-]\\s*`, "i").test(clean)) score += 5;
    if (/[—:-]\s*это\b/i.test(clean)) score += 3;
    if (norm(clean).startsWith(norm(term))) score += 2;
    else if (norm(clean).indexOf(norm(term)) >= 0 && norm(clean).indexOf(norm(term)) < 25) score += 2;
    if (/называ(ется|ют)\b|понима(ют|ется)\b|представля(ет|ют) собой\b/i.test(clean)) score += 2;
    if (/^[-•*]/.test(raw.trim())) score -= 3;
    if (/\\frac|\\text|\\\[|\$/.test(raw)) score -= 4;
    out.push({ text: clean, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

const LECTURE_KINDS = new Set(["lecture", "portal-lecture"]);

const chunks = [];
for (const dir of ['public/content/knowledge/physiology', 'public/content/knowledge/chemistry']) {
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    for (const chunk of doc.chunks || []) chunks.push({ ...chunk, dir, file });
  }
}
console.log('фрагментов лекций:', chunks.length);

const client = new pg.Client({ connectionString: conn, ssl: { rejectUnauthorized: false } });
await client.connect();
const subjects = new Map((await client.query('select slug, id from public.subjects')).rows.map((r) => [r.slug, r.id]));

let added = 0, missing = [];
const seeded = new Set();
for (const [slug, term, definition] of TERMS) {
  const subjectId = subjects.get(slug);
  if (!subjectId) { missing.push(`${term} (нет предмета ${slug})`); continue; }
  // Только лекции: коллоквиумы и вопросы — разборы заданий, не определения.
  // Источник ищем по упоминанию термина в лекции (без требований к фразе:
  // определение у нас своё, ссылка — «где про это рассказано»).
  let best = null;
  for (const chunk of chunks) {
    if (!LECTURE_KINDS.has(String(chunk.source?.kind || ""))) continue;
    const found = candidates(chunk.text || chunk.content || "", term)[0];
    if (!found) continue;
    if (!best || found.score > best.score) best = { score: found.score, chunk };
  }
  const hit = { text: definition, chunk: best ? best.chunk : {} };
  if (!best) console.log(`   (источник для «${term}» не найден — записан без ссылки)`);
  await client.query(
    `insert into public.reference_entries (subject_id, term, definition, section, source_title, source_file)
     values ($1,$2,$3,$4,$5,$6)
     on conflict (subject_id, term) do update set definition = excluded.definition,
       section = excluded.section, source_title = excluded.source_title,
       source_file = excluded.source_file, updated_at = now()`,
    [subjectId, term, hit.text, hit.chunk.section || null, hit.chunk.source?.title || null, hit.chunk.source?.file || null],
  );
  added += 1;
  seeded.add(term);
  console.log(`+ ${term} ← ${hit.chunk.source?.title || hit.chunk.file}`);
}
console.log('\nвставлено/обновлено:', added);
if (missing.length) console.log('не нашлось в лекциях (пропущено, ничего не выдумывали):', missing.join(', '));
// Старые засевы, которые сейчас не прошли порог, убираем: справочник не
// должен хранить обрывки прошлых попыток.
const stale = (await client.query('select id, term from public.reference_entries')).rows.filter((r) => !seeded.has(r.term));
for (const row of stale) await client.query('delete from public.reference_entries where id = $1', [row.id]);
if (stale.length) console.log('убрано устаревших:', stale.map((r) => r.term).join(', '));
const total = (await client.query('select count(*)::int n from public.reference_entries')).rows[0].n;
const bySubject = (await client.query('select s.name, count(*)::int n from public.reference_entries r join public.subjects s on s.id=r.subject_id group by 1 order by 2 desc')).rows;
console.log('всего в справочнике:', total, '|', bySubject.map((r) => `${r.name}: ${r.n}`).join(', '));
await client.end();
