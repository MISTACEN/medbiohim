/**
 * Импорт архива заданий по органической химии в базу: банки `mc-chem-archive-*`
 * становятся обычными тестами предмета с привязкой к модулю плана и теме.
 *
 * Зачем: до этого архив рендерился только легаси-порталом («Портал» →
 * «Тестовые тренировки»), то есть лежал в «Материалах», а не в «Тестах».
 * В базе у теста есть модуль, тема, прогресс и админка — правильное место.
 *
 * Формат вопроса повторяет существующие тесты химии:
 *   mcq  → options = [{id:'a', label, correct}], answer = текст верного варианта;
 *   open → options = null, answer = эталонный ответ.
 *
 * Запуск:
 *   node tools/chem/import_archive_db.mjs            # сухой прогон
 *   node tools/chem/import_archive_db.mjs --apply    # запись
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const ROOT = process.cwd();
const APPLY = process.argv.includes("--apply");
const BANKS_DIR = path.join(ROOT, "public/content/portals");
const ENV_FILE = path.join(ROOT, ".env.local");
const SUBJECT_SLUG = "chemistry_organic_physical";

const BANK_TOPIC = {
  l1: "1.1",
  l2: "1.3",
  l3: "1.2",
  l4: "1.4",
  l6: "2.1",
  l7: "3.1",
  l8: "3.3",
  l10: "3.4",
  l11: "3.5",
  l14: "3.8",
  l15: "3.9",
  "t-aminy-i-azokrasiteli": "3.6",
  "t-geterotsikly": "3.11",
  "t-alkaloidy": "3.13",
  "t-dikarbonovye-kisloty": "3.9",
  "t-uglevody": "3.10",
  "t-lipidy": "3.9",
  "t-steroidy": "SUMMARY-CLASSES",
  "t-terpeny-i-terpenoidy": "SUMMARY-CLASSES",
  "t-nukleinovye-kisloty-i-nukleotidy": "SUMMARY-CLASSES",
  "t-kachestvennye-reaktsii": "SUMMARY-CLASSES",
  "t-sintez-lekarstvennyh-veschestv": "SUMMARY-CLASSES",
  "t-prochie-razdely": "SUMMARY-BASICS",
};

const SUMMARY_TITLES = {
  "SUMMARY-CLASSES": "Основные классы",
  "SUMMARY-BASICS": "Теоретические основы",
};

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

const bankKey = (file) => path.basename(file, ".json").replace(/^mc-chem-archive-/, "");
const letter = (index) => LETTERS[index] || String(index + 1);

function readEnv(name) {
  if (!fs.existsSync(ENV_FILE)) return "";
  for (const line of fs.readFileSync(ENV_FILE, "utf8").split("\n")) {
    const s = line.trim();
    if (s.startsWith(name + "=")) return s.slice(name.length + 1).replace(/^["']|["']$/g, "");
  }
  return "";
}

function connectUrl() {
  const raw = readEnv("DB_URL");
  try {
    const u = new URL(raw);
    u.searchParams.delete("sslmode");
    return u.toString();
  } catch {
    return raw;
  }
}

function mediaOf(question, position) {
  if (!question.image) return [];
  const out = { url: question.image, kind: "figure", label: "Вопрос " + position };
  if (question.imageWidth) out.width = question.imageWidth;
  if (question.imageHeight) out.height = question.imageHeight;
  return [out];
}

function toQuestionRow(question, index, bank) {
  const isChoice = question.kind === "choice" && Array.isArray(question.options) && question.options.length > 0;
  const options = isChoice
    ? question.options.map((label, i) => ({ id: letter(i), label: String(label), correct: i === question.correct }))
    : null;
  return {
    type: isChoice ? "mcq" : "open",
    text: String(question.text || "").trim(),
    answer: isChoice ? String(question.options[question.correct] ?? "") : question.answer == null ? null : String(question.answer),
    options,
    explanation: question.note ? String(question.note) : null,
    media: mediaOf(question, index + 1),
    source_key: "chem-archive:" + bank + ":" + (index + 1),
  };
}

async function main() {
  const files = fs
    .readdirSync(BANKS_DIR)
    .filter((f) => f.startsWith("mc-chem-archive-") && f.endsWith(".json"))
    .sort();

  const banks = files.map((f) => {
    const data = JSON.parse(fs.readFileSync(path.join(BANKS_DIR, f), "utf8"));
    return { key: bankKey(f), title: data.title, questions: data.questions || [] };
  });

  const totalQuestions = banks.reduce((n, b) => n + b.questions.length, 0);
  console.log("банков: " + banks.length + ", вопросов: " + totalQuestions);

  const client = new pg.Client({ connectionString: connectUrl(), ssl: { rejectUnauthorized: false } });
  await client.connect();

  // У предмета есть дубли строк на один slug (по семестрам): берём активную
  // запись, у которой заведены модули плана, а не пустую копию.
  const subject = await client.query(
    "select s.id::text from public.subjects s where s.slug = $1 " +
      "order by s.is_active desc nulls last, " +
      "(select count(*) from public.modules m where m.subject_id = s.id) desc, " +
      "s.total_hours desc limit 1",
    [SUBJECT_SLUG],
  );
  if (!subject.rows.length) throw new Error("предмет " + SUBJECT_SLUG + " не найден");
  const subjectId = subject.rows[0].id;

  const moduleRow = await client.query(
    "select id::text, title from public.modules where subject_id = $1 order by order_index nulls last limit 1",
    [subjectId],
  );
  const moduleId = moduleRow.rows[0] ? moduleRow.rows[0].id : null;

  const topics = await client.query(
    "select t.id::text, t.title from public.topics t join public.modules m on m.id = t.module_id where m.subject_id = $1",
    [subjectId],
  );
  const topicByNumber = new Map();
  for (const t of topics.rows) {
    const m = String(t.title || "").match(/^\s*(\d+\.\d+)/);
    if (m) topicByNumber.set(m[1], t.id);
  }
  const summaryTopic = (title) => {
    const found = topics.rows.find((t) => String(t.title || "").includes(title));
    return found ? found.id : null;
  };

  const existing = await client.query(
    "select count(*)::int as n from public.tests where subject_id = $1 and source_key like 'chem-archive:%'",
    [subjectId],
  );
  console.log("уже импортировано: тестов " + existing.rows[0].n);
  console.log("модуль: " + (moduleId ? moduleId.slice(0, 8) : "нет") + ", тем в базе: " + topics.rows.length);

  const plan = banks.map((bank) => {
    const target = BANK_TOPIC[bank.key];
    const topicId = target && SUMMARY_TITLES[target] ? summaryTopic(SUMMARY_TITLES[target]) : topicByNumber.get(target) || null;
    return { ...bank, topicId, target: target || null };
  });

  let missing = 0;
  for (const p of plan) {
    const choice = p.questions.filter((q) => q.kind === "choice" && q.options && q.options.length).length;
    if (!p.topicId) missing++;
    console.log(
      "  " +
        p.key.padEnd(40) +
        " " +
        String(p.questions.length).padStart(3) +
        " вопр., варианты " +
        String(choice).padStart(2) +
        " → " +
        (p.target || "—") +
        " " +
        (p.topicId ? p.topicId.slice(0, 8) : "НЕТ ТЕМЫ"),
    );
  }
  if (missing) console.log("ВНИМАНИЕ: без темы " + missing + " банк(ов)");

  if (!APPLY) {
    console.log("");
    console.log("сухой прогон: ничего не записано (--apply для записи)");
    await client.end();
    return;
  }

  await client.query("begin");
  try {
    const removedQuestions = await client.query(
      "delete from public.questions where subject_id = $1 and source_key like 'chem-archive:%'",
      [subjectId],
    );
    const removedTests = await client.query(
      "delete from public.tests where subject_id = $1 and source_key like 'chem-archive:%'",
      [subjectId],
    );
    console.log("очищено прежних: вопросов " + removedQuestions.rowCount + ", тестов " + removedTests.rowCount);

    const maxOrder = await client.query(
      "select coalesce(max(order_index), 0)::int as m from public.tests where subject_id = $1",
      [subjectId],
    );
    const orderBase = maxOrder.rows[0].m + 1;

    let testCount = 0;
    let questionCount = 0;
    let mediaCount = 0;

    for (let i = 0; i < plan.length; i++) {
      const bank = plan[i];
      const test = await client.query(
        "insert into public.tests (subject_id, module_id, topic_id, title, is_published, source_key, order_index, teacher_visible) " +
          "values ($1, $2, $3, $4, true, $5, $6, true) returning id::text",
        [subjectId, moduleId, bank.topicId, bank.title, "chem-archive:" + bank.key, orderBase + i],
      );
      const testId = test.rows[0].id;
      testCount++;

      for (let index = 0; index < bank.questions.length; index++) {
        const row = toQuestionRow(bank.questions[index], index, bank.key);
        const inserted = await client.query(
          "insert into public.questions (subject_id, module_id, topic_id, type, text, answer, options, explanation, media, is_published, source_key, source) " +
            "values ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, $10, 'import') returning id::text",
          [
            subjectId,
            moduleId,
            bank.topicId,
            row.type,
            row.text,
            row.answer,
            row.options ? JSON.stringify(row.options) : "[]",
            row.explanation,
            JSON.stringify(row.media),
            row.source_key,
          ],
        );
        questionCount++;
        if (row.media.length) mediaCount++;
        await client.query(
          "insert into public.test_questions (test_id, question_id, order_index) values ($1, $2, $3)",
          [testId, inserted.rows[0].id, index],
        );
      }
    }

    await client.query("commit");
    console.log("");
    console.log("записано: тестов " + testCount + ", вопросов " + questionCount + ", с картинками " + mediaCount);
  } catch (error) {
    await client.query("rollback");
    throw error;
  }

  await client.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
