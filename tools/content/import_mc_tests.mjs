// Import legacy portal MC tests into Supabase tests/questions/test_questions.
// Dry-run is the default. Real writes require explicit --apply and a DB backup.
//
// Run:
//   node tools/content/import_mc_tests.mjs
//   node tools/content/import_mc_tests.mjs --apply
//   node tools/content/import_mc_tests.mjs --only=orgchem
//
// Idempotency:
//   - test: source_key = portal_mc_test:<fileId>
//   - question: source_key = portal_mc:<fileId>:<questionId>
//   - exact text/answer duplicate: reuses the canonical question id, links it to the test
//     and does not create a second question.
// Questions without a verifiable answer are skipped and counted as needs_review.
// Archived questions (archived_at is not null) are never recreated or revived:
// they are skipped and counted as skipped_archived.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const APPLY = process.argv.includes("--apply");
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const ONLY = onlyArg ? onlyArg.slice(7) : "";

try {
  process.loadEnvFile(path.join(REPO, ".env.local"));
} catch {
  /* env may come from the shell */
}

const norm = (value) => String(value ?? "")
  .normalize("NFC")
  .toLowerCase()
  .replace(/ё/g, "е")
  .replace(/<[^>]+>/g, " ")
  .replace(/\s+/g, " ")
  .trim();

const fingerprint = (subjectId, text, answer) => `${subjectId || ""}|${norm(text)}|${norm(answer)}`;

const SUBJECT_ALIASES = {
  chemistry: "chemistry_organic_physical",
  organic_chemistry: "chemistry_organic_physical",
  "физическая химия": "chemistry_organic_physical",
  "органическая химия": "chemistry_organic_physical",
  "неорганическая химия": "inorganic_chemistry",
};

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(REPO, rel), "utf8"));
}

function mcFiles() {
  const dir = path.join(REPO, "seeds/content/portals");
  return fs.readdirSync(dir)
    .filter((name) => name.startsWith("mc-") && name !== "mc-index.json" && name.endsWith(".json"))
    .sort()
    .map((name) => `seeds/content/portals/${name}`)
    .filter((rel) => !ONLY || path.basename(rel).includes(ONLY));
}

function resolveSubject(subjects, raw) {
  const slug = String(raw || "").trim().toLowerCase();
  return subjects.get(SUBJECT_ALIASES[slug] || slug) || null;
}

function normalizeQuestion(q) {
  const options = Array.isArray(q.options) ? q.options.map((item) => String(item ?? "")) : [];
  // Вопросы самопроверки: эталона нет, но текст и варианты (если есть) нужно
  // хранить в банке. В контроле и экзамене их не показывают: answer_status
  // `missing` исключает их из оцениваемой выборки.
  if (q.selfCheck === true) {
    if (options.length > 0) {
      return {
        type: "mcq",
        answer: null,
        options: options.map((label, index) => ({
          id: String.fromCharCode(97 + index),
          label,
          correct: false,
        })),
        answer_status: "missing",
      };
    }
    return { type: "open", answer: null, options: [], answer_status: "missing" };
  }
  if (options.length > 0 && Number.isInteger(q.correct) && q.correct >= 0 && q.correct < options.length) {
    return {
      type: "mcq",
      answer: options[q.correct],
      options: options.map((label, index) => ({
        id: String.fromCharCode(97 + index),
        label,
        correct: index === q.correct,
      })),
    };
  }
  if (options.length > 0 && !q.answer && !Array.isArray(q.acceptedAnswers)) {
    return { type: null, answer: null, options: [] };
  }
  const accepted = Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers.map(String).filter(Boolean) : [];
  const answer = String(q.answer ?? accepted.join(" / ") ?? "").trim();
  if (!answer) return { type: null, answer: null, options: [] };
  return { type: accepted.length ? "short_answer" : "open", answer, options: [] };
}

async function connect() {
  const raw = process.env.DB_URL;
  if (!raw) throw new Error("DB_URL is missing in .env.local or environment");
  const pg = (await import("pg")).default;
  const connectionString = raw.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false }, statement_timeout: 60000 });
  await client.connect();
  return client;
}

async function main() {
  const files = mcFiles();
  const client = await connect();
  const totals = {
    files: files.length,
    questions: 0,
    tests_new: 0,
    questions_new: 0,
    reused_existing_content: 0,
    links_new: 0,
    needs_review: 0,
    missing_subject: 0,
    skipped_archived: 0,
  };
  try {
    const subjects = new Map();
    for (const row of (await client.query("select id, slug from public.subjects")).rows) {
      subjects.set(String(row.slug), row);
    }
    const existingQuestions = (await client.query(
      "select id, subject_id, text, answer, source_key from public.questions where archived_at is null order by created_at, id",
    )).rows;
    const questionBySource = new Map();
    const questionByFingerprint = new Map();
    for (const q of existingQuestions) {
      if (q.source_key) questionBySource.set(String(q.source_key), String(q.id));
      const fp = fingerprint(q.subject_id, q.text, q.answer);
      if (!questionByFingerprint.has(fp)) questionByFingerprint.set(fp, String(q.id));
    }
    // Архивные строки (archived_at is not null) в questionBySource не попадают,
    // но уникальность (subject_id, source_key) всё ещё держат: такие вопросы
    // нельзя ни переиспользовать, ни вставлять заново — только пропускать.
    const archivedBySource = new Set();
    for (const row of (await client.query(
      "select source_key from public.questions where archived_at is not null and source_key like 'portal_mc:%'",
    )).rows) {
      if (row.source_key) archivedBySource.add(String(row.source_key));
    }
    const testsBySource = new Map();
    for (const t of (await client.query(
      "select id, subject_id, source_key from public.tests where source_key is not null and archived_at is null",
    )).rows) {
      testsBySource.set(String(t.source_key), { id: String(t.id), subject_id: String(t.subject_id) });
    }
    const links = new Set();
    for (const row of (await client.query("select test_id, question_id from public.test_questions")).rows) {
      links.add(`${row.test_id}|${row.question_id}`);
    }

    let fileIndex = 0;
    for (const rel of files) {
      fileIndex += 1;
      const data = readJson(rel);
      const subject = resolveSubject(subjects, data.subjectId || data.subject_slug || data.subject);
      const fileId = String(data.id || path.basename(rel, ".json").replace(/^mc-/, ""));
      const testSourceKey = `portal_mc_test:${fileId}`;
      const rows = Array.isArray(data.questions) ? data.questions : [];
      let testId = testsBySource.get(testSourceKey)?.id || null;

      const prepared = [];
      const idSeen = new Map();
      for (const [index, q] of rows.entries()) {
        totals.questions += 1;
        if (!subject) {
          totals.missing_subject += 1;
          continue;
        }
        const rawQid = String(q.id ?? index + 1);
        // В источниках бывают повторы id внутри файла (selfcheck-4: PC4-6).
        // Второй и далее получают суффикс, чтобы source_key оставался уникальным.
        const seen = (idSeen.get(rawQid) ?? 0) + 1;
        idSeen.set(rawQid, seen);
        const qid = seen > 1 ? `${rawQid}#${seen}` : rawQid;
        const sourceKey = `portal_mc:${fileId}:${qid}`;
        // Архивный вопрос не воскрешаем и не дублируем: строку с тем же source_key
        // уже держит archived_at (решение от 16.12), поэтому пункт пропускаем целиком.
        if (archivedBySource.has(sourceKey)) {
          totals.skipped_archived += 1;
          continue;
        }
        const normalized = normalizeQuestion(q);
        let questionId = questionBySource.get(sourceKey) || null;
        let action = questionId ? "existing_source" : "new";
        if (!questionId) {
          if ((!normalized.answer || !normalized.type) && q.selfCheck !== true) {
            totals.needs_review += 1;
            continue;
          }
          const fp = fingerprint(subject.id, q.text, normalized.answer);
          const canonical = normalized.answer ? questionByFingerprint.get(fp) : null;
          if (canonical) {
            questionId = canonical;
            action = "reused_content";
            totals.reused_existing_content += 1;
          }
        }
        prepared.push({ q, qid, sourceKey, normalized, questionId, action, index });
      }

      if (!subject) continue;
      let newQuestions = 0;
      let newLinks = 0;
      if (!testId) totals.tests_new += 1;

      if (APPLY) {
        await client.query("begin");
        try {
          if (!testId) {
            const inserted = await client.query(
              `insert into public.tests (subject_id, title, is_published, source_key, order_index, teacher_visible)
               values ($1,$2,true,$3,$4,true)
               returning id`,
              [subject.id, String(data.title || fileId).slice(0, 240), testSourceKey, 500 + fileIndex],
            );
            testId = String(inserted.rows[0].id);
          }
        } catch (error) {
          await client.query("rollback");
          throw new Error(`${rel}: ${error.message}`);
        }
      }

      for (const item of prepared) {
        // В APPLY тест мог быть только что создан выше, поэтому берём testId здесь.
        const linkTestId = testId || (!APPLY ? `new:${testSourceKey}` : null);
        if (!item.questionId) {
          if (!APPLY) {
            totals.questions_new += 1;
            newQuestions += 1;
            if (linkTestId) {
              totals.links_new += 1;
              newLinks += 1;
            }
            continue;
          }
          const inserted = await client.query(
            `insert into public.questions
               (subject_id, type, text, answer, options, explanation, media, is_published, source, source_key, answer_status)
             values ($1,$2::question_type,$3,$4,$5::jsonb,$6,$7::jsonb,true,'import',$8,$9)
             returning id`,
            [
              subject.id,
              item.normalized.type,
              item.q.text,
              item.normalized.answer,
              JSON.stringify(item.normalized.options),
              item.q.note ?? null,
              JSON.stringify(item.q.image ? [{ url: String(item.q.image), label: "" }] : []),
              item.sourceKey,
              item.normalized.answer_status ?? (item.normalized.answer ? "known" : "missing"),
            ],
          );
          item.questionId = String(inserted.rows[0].id);
          questionBySource.set(item.sourceKey, item.questionId);
          questionByFingerprint.set(fingerprint(subject.id, item.q.text, item.normalized.answer), item.questionId);
          totals.questions_new += 1;
          newQuestions += 1;
        }
        if (!linkTestId) continue;
        const linkKey = `${linkTestId}|${item.questionId}`;
        if (links.has(linkKey)) continue;
        if (APPLY) {
          const order = Math.max(0, prepared.findIndex((x) => x.qid === item.qid));
          await client.query(
            `insert into public.test_questions (test_id, question_id, order_index)
             values ($1,$2,$3)
             on conflict (test_id, question_id) do nothing`,
            [testId, item.questionId, order],
          );
          links.add(`${testId}|${item.questionId}`);
        }
        totals.links_new += 1;
        newLinks += 1;
      }

      if (APPLY) {
        await client.query("commit");
        console.log(`${rel}: test=${testId} новых вопросов ${newQuestions}, новых связей ${newLinks}`);
      }
    }
  } finally {
    await client.end().catch(() => {});
  }

  console.log(`${APPLY ? "APPLY" : "DRY-RUN"}: ${JSON.stringify(totals)}`);
  if (!APPLY) {
    console.log("Режим dry-run: данные не записаны. Для записи нужен явный --apply и резервная копия.");
  }
}

main().catch((error) => {
  console.error("FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
