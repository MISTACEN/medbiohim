// Пересборка вариантов ответа в карточках тренажёра.
//
// Проблема: при импорте варианты генерировались один раз и размножились по всем
// карточкам — «Печень / Селезенка / Почка» стояли на 195 из 213 препаратов,
// «ЭПС / Митохондрия / Комплекс Гольджи» — на 28 из 28 электронограмм. Студент
// выбирал не между реальными препаратами, а между тремя постоянными словами.
//
// Что делает: для каждой карточки берёт настоящее название из `preparation.name`
// как правильный вариант, а три обманки — из названий других карточек того же
// предмета и того же банка (сначала из того же модуля/темы). Позиция правильного
// ответа и порядок обманок зависят от id карточки, поэтому разные карточки
// выглядят по-разному, а результат воспроизводим.
//
// Запуск:
//   node tools/trainers/rebuild_card_questions.mjs            — план (dry-run)
//   node tools/trainers/rebuild_card_questions.mjs --apply    — запись в БД
//   ... --only-prep / --only-em                               — один банк
//
// В БД пишется только `trainer_feed_cards.question` (options + нормализованные
// пробелы в подписях). Бэкап прежних значений — `.tmp/card-questions-backup.json`.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const APPLY = process.argv.includes("--apply");
const ONLY_PREP = process.argv.includes("--only-prep");
const ONLY_EM = process.argv.includes("--only-em");

function loadEnv() {
  for (const line of fs.readFileSync(path.join(REPO, ".env.local"), "utf8").split("\n")) {
    const m = /^([A-Za-z_0-9]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const key = (value) => clean(value).toLowerCase().replace(/ё/g, "е");

/** Детерминированный генератор на строке: одинаковый id — одинаковый набор. */
function seeded(id) {
  let h = 2166136261;
  for (const ch of String(id)) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Название похоже на саму карточку, а не на служебную подпись модуля. */
const usableName = (name) => {
  const clean_ = clean(name);
  if (clean_.length < 3 || clean_.length > 110) return false;
  // «Эмбриология.Осевые органы», «Кроветворение.Лимфоузел…» — это подписи
  // разделов, попавшие в имя препарата при импорте.
  if (/^[A-Za-zА-Яа-яЁё]+\.[A-Za-zА-Яа-яЁё]/.test(clean_)) return false;
  // Обрезанные при импорте подписи: «Клетка и ее пр. Симпласт», «… (сканирующая
  if (/пр\.|и др\.|\($|тк\./.test(clean_)) return false;
  return true;
};

/** Значимые слова названия: по ним ловим дубли одного препарата под разными именами. */
const words = (value) =>
  key(value)
    .replace(/[^а-яa-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((word) => word.length >= 4);

/** Один и тот же препарат под другим именем («Мочевой пузырь» ↔ «Многослойный переходный (мочевой пузырь)»). */
const sameThing = (a, b) => {
  const left = words(a);
  const right = words(b);
  if (!left.length || !right.length) return false;
  const shared = left.filter((word) => right.includes(word));
  return shared.length >= 2 || left.every((word) => right.includes(word)) || right.every((word) => left.includes(word));
};

function pickDistractors(card, pool, count = 3) {
  const own = key(card.name);
  const rand = seeded(card.id);
  const candidates = pool.filter(
    (other) => other.id !== card.id && key(other.name) !== own && usableName(other.name),
  );

  // Ближний круг важнее далёкого: та же тема, затем модуль, затем предмет.
  const rank = (other) => {
    if (card.moduleId && other.moduleId === card.moduleId) return 0;
    if (card.topicId && other.topicId === card.topicId) return 1;
    return 2;
  };
  const shuffled = [...candidates].sort((a, b) => {
    const diff = rank(a) - rank(b);
    return diff !== 0 ? diff : rand() - 0.5;
  });

  const picked = [];
  const seen = new Set([own]);
  for (const candidate of shuffled) {
    const nameKey = key(candidate.name);
    if (seen.has(nameKey)) continue;
    // Не подставляем тот же препарат под другим названием: студент не должен
    // выбирать между «Мочевой пузырь» и «Многослойный переходный (мочевой пузырь)».
    if (sameThing(card.name, candidate.name)) continue;
    if (picked.some((label) => sameThing(label, candidate.name))) continue;
    seen.add(nameKey);
    picked.push(candidate.name);
    if (picked.length === count) break;
  }
  return picked;
}

function buildOptions(card, distractors) {
  const labels = [card.name, ...distractors];
  const rand = seeded(card.id + ":order");
  for (let i = labels.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [labels[i], labels[j]] = [labels[j], labels[i]];
  }
  const ids = ["a", "b", "c", "d", "e"];
  return labels.map((label, index) => ({
    id: ids[index],
    label,
    correct: label === card.name,
  }));
}

(async () => {
  loadEnv();
  const raw = process.env.DB_URL || process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  // sslmode из строки перекрываем: прод-сертификат в цепочке не проверяется.
  const cs = raw.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
  const client = new pg.Client({
    connectionString: cs + (cs.includes("?") ? "&" : "?") + "sslmode=no-verify",
  });
  await client.connect();
  const { rows } = await client.query(`
    select id, subject_slug, mode_set, preparation, question, plan_module_id, plan_topic_id
    from trainer_feed_cards
    where is_published and not is_archived and question is not null
    order by id
  `);

  const cards = rows.map((row) => ({
    id: row.id,
    mode: row.mode_set,
    subject: row.subject_slug,
    name: clean(row.preparation?.name),
    question: row.question,
    moduleId: row.plan_module_id,
    topicId: row.plan_topic_id,
  }));

  const poolFor = (card) =>
    cards.filter(
      (other) => other.subject === card.subject && other.mode === card.mode && other.name,
    );

  const samples = [];
  const backup = {};
  const stats = { total: 0, changed: 0, skipped: 0, positions: {}, sets: new Set(), tooFew: [] };

  for (const card of cards) {
    if (ONLY_PREP && card.mode === "electronogram") continue;
    if (ONLY_EM && card.mode !== "electronogram") continue;
    stats.total += 1;
    if (!card.name) { stats.skipped += 1; continue; }

    const distractors = pickDistractors(card, poolFor(card));
    if (distractors.length < 3) {
      stats.tooFew.push({ id: card.id, name: card.name, pool: poolFor(card).length });
      stats.skipped += 1;
      continue;
    }

    const options = buildOptions(card, distractors);
    const nextQuestion = { ...card.question, options };
    const before = JSON.stringify(card.question?.options ?? null);
    backup[card.id] = card.question;
    const changed = before !== JSON.stringify(options);
    if (changed) stats.changed += 1;

    const correct = options.find((option) => option.correct);
    stats.positions[correct.id] = (stats.positions[correct.id] ?? 0) + 1;
    stats.sets.add(options.filter((option) => !option.correct).map((option) => option.label).sort().join("|"));

    if (samples.length < 6) {
      samples.push({ id: card.id, name: card.name, options: options.map((o) => (o.correct ? "✓ " : "") + o.label) });
    }

    if (APPLY && changed) {
      await client.query("update trainer_feed_cards set question=$1, updated_at=now() where id=$2", [
        JSON.stringify(nextQuestion),
        card.id,
      ]);
    }
  }

  fs.mkdirSync(path.join(REPO, ".tmp"), { recursive: true });
  fs.writeFileSync(path.join(REPO, ".tmp/card-questions-backup.json"), JSON.stringify(backup, null, 1));

  console.log({
    apply: APPLY,
    cards: stats.total,
    changed: stats.changed,
    skipped: stats.skipped,
    uniqueDistractorSets: stats.sets.size,
    correctPositions: stats.positions,
    tooFewDistractors: stats.tooFew.length,
  });
  for (const item of stats.tooFew.slice(0, 10)) console.log("  мало кандидатов:", item);
  for (const sample of samples) console.log("  пример:", sample.name, "→", sample.options.join(" · "));
  await client.end();
})().catch((error) => {
  console.error("ошибка:", error.message);
  process.exit(1);
});
