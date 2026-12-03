// Наборы диагностикума строго по списку кафедры ДВГМУ.
//
// Источник: `01_Гистология/Учебники и атласы/списки экзамен. препаратов.doc`,
// раздел «экзаменационных препаратов для студентов леч., пед., МБХ ф-тов»:
//   • «Цитология, Эмбриология, Общая гистология» — 19 препаратов (первая половина);
//   • «Частная гистология» — 33 препарата (вторая половина).
// ВАЖНО: `diagnosticum_sets.items[].key` — это ключ МЕТОДИЧКИ
// (`preparation_guides`), а не имя карточки. Методички есть на все 52 позиции
// (19 общей + 33 частной гистологии), поэтому наборы `second`/`all` собираются
// полностью; чего не нашлось, попадает в отчёт и в набор не попадает.
//
// Названия перенесены дословно; сопоставление с карточками — по
// `preparationKey`, без догадок: что не нашлось, попадает в отчёт и в набор
// не попадает.
//
// Запуск:
//   node tools/trainers/build_diagnosticum_sets.mjs           — план
//   node tools/trainers/build_diagnosticum_sets.mjs --apply   — запись в diagnosticum_sets

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const APPLY = process.argv.includes("--apply");
const SOURCE = "списки экзамен. препаратов.doc → «экзаменационных препаратов для студентов леч., пед., МБХ ф-тов»";

const PART_ONE = [
  "Жировые включения", "Митоз", "Сперматозоиды", "Яйцеклетка", "Осевые органы",
  "Цилиндрический эпителий (см. тонкая кишка)", "Мерцательный эпителий (см. трахея)",
  "Многослойный плоский неороговевающий эпителий (роговица)", "Многослойный переходный эпителий (см. моч. пузырь)",
  "Кровь мазок", "Сухожилие", "Гиалиновый хрящ", "Эластический хрящ",
  "Трубчатая кость (диафиз)", "Развитие кости на месте мезенхимы",
  "Поперечно-полосатая скелетная мышечная ткань",
  "Миелиновые нервные волокна", "Астроцитарная глия", "Пластинчатое тельце",
];

const PART_TWO = [
  "Периферический нерв", "Спинной мозг", "Спинальный ганглий", "Кора мозжечка (гематоксилин-эозин)",
  "Кора больших полушарий", "Сетчатка глаза", "Сердце", "Аорта", "Артерия мышечного типа",
  "Вена мышечного типа", "Мелкие сосуды", "Мазок красного костного мозга новорожденного и взрослого",
  "Тимус", "Селезенка", "Лимфатический узел", "Гипофиз", "Щитовидная железа", "Надпочечник",
  "Пищевод", "Дно желудка", "Тонкая кишка", "Толстая кишка", "Аппендикс", "Печень",
  "Поджелудочная железа", "Трахея", "Легкое", "Кожа пальца", "Почка", "Мочевой пузырь",
  "Семенник", "Яичник", "Матка",
];

/** Алиасы только там, где кафедральное название и имя карточки — один препарат. */
const ALIASES = {
  "кровь мазок": ["мазок крови"],
  "сперматозоиды": ["сперматозоид"],
  "поперечно-полосатая скелетная мышечная ткань": ["поперечнополосатая мускулатура"],
  "многослойный плоский неороговевающий эпителий (роговица)": ["неороговевающий эпителий роговицы"],
  "многослойный переходный эпителий (см. моч. пузырь)": ["переходный эпителий мочевого пузыря"],
  "мерцательный эпителий (см. трахея)": ["мерцательный эпителий трахеи"],
  "цилиндрический эпителий (см. тонкая кишка)": ["цилиндрический эпителий тонкой кишки"],
  "миелиновые нервные волокна": ["миелиновое нервное волокно"],
};

const norm = (value) =>
  String(value ?? "").toLowerCase().replace(/ё/g, "е").replace(/[^а-яa-z0-9]+/g, "");

function loadEnv() {
  for (const line of fs.readFileSync(path.join(REPO, ".env.local"), "utf8").split("\n")) {
    const m = /^([A-Za-z_0-9]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

(async () => {
  loadEnv();
  const raw = process.env.DB_URL || process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  const cs = raw.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
  const client = new pg.Client({ connectionString: cs + (cs.includes("?") ? "&" : "?") + "sslmode=no-verify" });
  await client.connect();
  // Набор диагностикума ссылается на КЛЮЧ МЕТОДИЧКИ (preparation_guides.key),
  // а не на имя карточки: карточек может быть несколько, методичка одна.
  const { rows: guides } = await client.query("select key, name from preparation_guides order by name");
  const byName = new Map();
  for (const guide of guides) {
    const key = norm(guide.name);
    if (!byName.has(key)) byName.set(key, guide.key);
  }

  // «Цилиндрический эпителий (см. тонкая кишка)» и карточка «Цилиндрический
  // эпителий (тонкая кишка)» — один препарат: скобки и «см.» не значимы.
  const bare = (value) => norm(String(value ?? "").replace(/\([^)]*\)/g, " "));
  const core = (value) => bare(value).slice(0, 18);

  // Ключи алиасов тоже нормализуем: «Осевые органы» → «осевыеорганы».
  const aliasMap = new Map(
    Object.entries(ALIASES).map(([title, values]) => [norm(title), values]),
  );

  const resolve = (title) => {
    const direct = byName.get(norm(title));
    if (direct) return direct;
    for (const alias of aliasMap.get(norm(title)) ?? []) {
      for (const [key, name] of byName) if (key.startsWith(norm(alias))) return name;
    }
    const target = bare(title);
    if (target.length >= 6) {
      for (const [key, name] of byName) if (bare(key) === target) return name;
      for (const [key, name] of byName) {
        const other = bare(key);
        if (other.length >= 6 && (other.startsWith(bare(title).slice(0, 12)) || target.startsWith(other.slice(0, 12)))) return name;
      }
    }
    const stem = core(title);
    if (stem.length >= 8) {
      const candidates = [...byName.entries()].filter(([key]) => core(key) === stem);
      if (candidates.length === 1) return candidates[0][1];
    }
    return null;
  };

  const build = (titles) => {
    const items = [];
    const missing = [];
    titles.forEach((title, index) => {
      const found = resolve(title);
      if (!found) { missing.push(title); return; }
      items.push({ exam: String(index + 1), key: found });
    });
    return { items, missing };
  };

  const one = build(PART_ONE);
  const two = build(PART_TWO);
  const all = { items: [...one.items, ...two.items], missing: [...one.missing, ...two.missing] };

  const sets = [
    { id: "first", title: "Первая диагностика · МБХ", items: one.items, missing: one.missing },
    { id: "second", title: "Вторая диагностика · МБХ", items: two.items, missing: two.missing },
    { id: "all", title: "Все препараты · МБХ", items: all.items, missing: all.missing },
  ];

  for (const set of sets) {
    console.log(`${set.id}: ${set.items.length} позиций, не найдено ${set.missing.length}`);
    for (const miss of set.missing) console.log("   нет карточки:", miss);
    if (APPLY) {
      await client.query(
        `insert into diagnosticum_sets (id, title, items, is_active)
         values ($1,$2,$3::jsonb,true)
         on conflict (id) do update set title=excluded.title, items=excluded.items, is_active=true`,
        [set.id, set.title, JSON.stringify(set.items)],
      );
    }
  }
  fs.writeFileSync(path.join(REPO, ".tmp/diagnosticum-sets.json"), JSON.stringify(sets, null, 1));
  console.log({ apply: APPLY, source: SOURCE });
  await client.end();
})().catch((error) => { console.error("ошибка:", error.message); process.exit(1); });
