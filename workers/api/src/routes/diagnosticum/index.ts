/**
 * Диагностикум гистологии: тренировка распознавания препаратов.
 *
 * Четыре режима: «определи препарат», «найди структуры», «отличи похожие» и
 * «комплексный». Задание собирается на сервере из методических карточек
 * (`preparation_guides`) и карточек банка с изображениями (`trainer_feed_cards`),
 * ключ ответа хранится в строке попытки и клиенту не выдаётся.
 *
 * Здесь только обзор разделов и старт задания; ход попытки (подсказки, ответ,
 * статистика) — в `session.ts`, общие загрузки — в `shared.ts`, правила — в
 * `model.ts`.
 */
import { Hono } from "hono";
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth, type AuthVariables } from "../../middleware/auth";
import type { Env } from "../../env";
import {
  DIAGNOSTICUM_MODES,
  hintsTotalFor,
  buildElectronogramQuestion,
  buildQuestion,
  normalizeName,
  shuffle,
  type AnswerKey,
  type DiagnosticumMode,
  type Question,
} from "./model";
import {
  MODE_LABELS,
  isConstraintViolation,
  isMissingTable,
  loadBank,
  publicQuestion,
} from "./shared";
import { buildLabelsQuestion, labelsAvailable } from "./labels";
import { startLabelsAttempt } from "./labels-start";
import attemptImage from "./attempt-image";
import captionPoints from "./caption-points";
import { FIRST_DIAGNOSTICUM, isSetSection, setGuides } from "./sets";
import { loadActiveSets } from "./sets-store";
import session from "./session";
import sessions from "./sessions";
import sessionsList from "./sessions-list";
import { modeForParts } from "./sessions-model";

const diagnosticum = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/**
 * Режимы для переключателя. `available: false` — режим в этом банке не
 * построить (нет карточек с легендой), и чип «Подписи (выбор)» не рисуется.
 * Флаг ставится только для labels: остальные режимы зависят от методичек.
 */
function modeSummary(labelsReady?: boolean) {
  return DIAGNOSTICUM_MODES.map((mode) => ({
    mode,
    title: MODE_LABELS[mode],
    ...(mode === "labels" && labelsReady !== undefined ? { available: labelsReady } : {}),
  }));
}

function isMode(value: unknown): value is DiagnosticumMode {
  return typeof value === "string" && (DIAGNOSTICUM_MODES as string[]).includes(value);
}

/** Разделы диагностикума берутся из методических карточек, а не из хардкода. */
diagnosticum.get("/", requireAuth, async (c) => {
  const rid = requestId();
  const loaded = await loadBank(c.get("supabase"), rid);
  if ("error" in loaded) {
    if (loaded.error === "NOT_MIGRATED") {
      return c.json(ok({ sections: [], modes: modeSummary(), migrated: false }, rid));
    }
    const { body, status } = fail("DB_UNAVAILABLE", "Диагностикум недоступен", 503, rid);
    return c.json(body, status as 503);
  }

  const bySection = new Map<string, { section: string; total: number; systems: Set<string> }>();
  for (const guide of loaded.bank.guides) {
    const section = String(guide.section || "").trim();
    if (!section) continue;
    const entry = bySection.get(section) ?? { section, total: 0, systems: new Set<string>() };
    entry.total += 1;
    if (guide.system) entry.systems.add(String(guide.system));
    bySection.set(section, entry);
  }

  // Набор первой диагностики — первым разделом: он собран из тех же методичек,
  // но по списку концепции, и его неполнота видна сразу («18 из 19»).
  // Состав набора читается из базы (`diagnosticum_sets`), а `sets.ts` остаётся
  // фолбэком: нет таблицы, пусто или ошибка чтения — работает набор из кода.
  // Все активные наборы показываются разделами: первая и вторая диагностика,
  // «всё вместе». Раньше брался только первый по id, и вторая половина была
  // недоступна, даже когда методички на неё есть.
  const activeSets = await loadActiveSets(c.get("supabase"));
  const setSections = activeSets.map((set) => {
    const picked = setGuides(set, loaded.bank.guides);
    return {
      section: set.title,
      total: picked.guides.length,
      systems: [] as string[],
      ...(picked.missing.length ? { missing: picked.missing.length } : {}),
    };
  });
  const sections = [
    ...setSections,
    ...Array.from(bySection.values())
      .filter((entry) => !activeSets.some((set) => isSetSection(set, entry.section)))
      .map((entry) => ({
        section: entry.section,
        total: entry.total,
        systems: Array.from(entry.systems),
      })),
  ];

  return c.json(
    ok(
      {
        sections,
        // Режим подписей честно помечается недоступным, если в банке нет ни
        // одной карточки с легендой из двух и более подписей.
        modes: modeSummary(labelsAvailable(loaded.bank.cards)),
        total_guides: loaded.bank.guides.length,
        total_cards: loaded.bank.cards.length,
        migrated: true,
      },
      rid,
    ),
  );
});

/** POST /diagnosticum/start — новое задание. */
diagnosticum.post("/start", requireAuth, async (c) => {
  const rid = requestId();
  const body = (await c.req.json().catch(() => null)) as
    | { mode?: unknown; section?: unknown; parts?: unknown }
    | null;

  // Оси вместо режима: UI отмечает «препарат / структуры / утверждения», сервер
  // сводит их к той же сборке (`identify`/`structures`/`schema`/`complex`).
  const modeFromParts = body?.parts === undefined ? null : modeForParts(body.parts);
  if (body?.parts !== undefined && !modeFromParts) {
    const { body: errorBody, status } = fail(
      "VALIDATION_ERROR",
      "Неизвестный набор осей задания",
      422,
      rid,
    );
    return c.json(errorBody, status as 422);
  }
  const mode = modeFromParts ?? body?.mode;

  if (!isMode(mode)) {
    const { body: errorBody, status } = fail(
      "VALIDATION_ERROR",
      "Неизвестный режим диагностикума",
      422,
      rid,
    );
    return c.json(errorBody, status as 422);
  }

  const section = String(body?.section ?? "").trim();
  const loaded = await loadBank(c.get("supabase"), rid);
  if ("error" in loaded) {
    const notMigrated = loaded.error === "NOT_MIGRATED";
    const { body: errorBody, status } = fail(
      notMigrated ? "NOT_MIGRATED" : "DB_UNAVAILABLE",
      notMigrated
        ? "Диагностикум ещё не подключён: нужна миграция методических карточек"
        : "Диагностикум недоступен",
      503,
      rid,
    );
    return c.json(errorBody, status as 503);
  }

  const { bank } = loaded;
  const setRequested = isSetSection(FIRST_DIAGNOSTICUM, section);
  const pool = setRequested
    ? setGuides(FIRST_DIAGNOSTICUM, bank.guides).guides
    : section
      ? bank.guides.filter((guide) => normalizeName(guide.section) === normalizeName(section))
      : bank.guides;

  // Электронограммы — отдельный банк без методичек, поэтому раздел препаратов
  // к ним не применяется.
  if (mode === "electronogram") {
    const em = buildElectronogramQuestion(bank.cards);
    if (!em) {
      const { body: errorBody, status } = fail(
        "NOT_FOUND",
        "Для электронограмм не хватает карточек с изображениями",
        404,
        rid,
      );
      return c.json(errorBody, status as 404);
    }

    const user = c.get("user");
    const insert = await c
      .get("supabase")
      .from("diagnosticum_attempts")
      .insert({
        user_id: user.id,
        mode,
        section: em.section,
        guide_key: em.guideKey,
        card_id: em.question.image_card_id,
        question: em.question,
        answers: em.answers,
      })
      .select("id,created_at")
      .single();

    if (insert.error) {
      if (isMissingTable(insert.error)) {
        const { body: errorBody, status } = fail(
          "NOT_MIGRATED",
          "Диагностикум ещё не подключён: нужна миграция попыток",
          503,
          rid,
        );
        return c.json(errorBody, status as 503);
      }
      // 23514 = ограничение режимов ещё не расширено миграцией.
      if (isConstraintViolation(insert.error)) {
        const { body: errorBody, status } = fail(
          "NOT_MIGRATED",
          "Новый режим ещё не включён: нужна миграция режимов диагностикума",
          503,
          rid,
        );
        return c.json(errorBody, status as 503);
      }
      console.error("[diagnosticum:start:em]", insert.error.message, rid);
      const { body: errorBody, status } = fail("DB_UNAVAILABLE", "Не удалось начать задание", 503, rid);
      return c.json(errorBody, status as 503);
    }

    return c.json(
      ok(
        {
          attempt_id: insert.data?.id,
          mode,
          section: em.section,
          // Без `image_card_id`: по нему /trainers/feed/:id называет препарат.
          question: publicQuestion(em.question),
          hints_total: hintsTotalFor(mode),
          hints_used: 0,
          created_at: insert.data?.created_at,
        },
        rid,
      ),
    );
  }

  // «Подписи (выбор)» — отдельный банк без методичек, как электронограммы:
  // задание строится по легенде конкретной карточки, раздел препаратов не нужен.
  if (mode === "labels") {
    const labels = buildLabelsQuestion(bank.cards);
    if (!labels) {
      const { body: errorBody, status } = fail(
        "NOT_FOUND",
        "Для режима подписей не хватает карточек с легендой",
        404,
        rid,
      );
      return c.json(errorBody, status as 404);
    }
    // Запись попытки — в `labels-start.ts`, чтобы маршрутный файл оставался в
    // архитектурном бюджете; ключ ответа уходит в строку попытки, не в браузер.
    const saved = await startLabelsAttempt(c.get("supabase"), c.get("user").id, labels);
    if (!saved.ok) {
      const { body: errorBody, status } = fail(saved.code, saved.message, 503, rid);
      return c.json(errorBody, status as 503);
    }
    return c.json(
      ok(
        {
          attempt_id: saved.attempt_id,
          mode,
          section: labels.section,
          // Без `image_card_id`: по нему /trainers/feed/:id называет препарат.
          question: publicQuestion(labels.question),
          hints_total: hintsTotalFor(mode),
          hints_used: 0,
          created_at: saved.created_at,
        },
        rid,
      ),
    );
  }

  if (!pool.length) {
    const { body: errorBody, status } = fail(
      "NOT_FOUND",
      "В этом разделе нет препаратов для диагностики",
      404,
      rid,
    );
    return c.json(errorBody, status as 404);
  }

  // Препарат без карточки с изображением пропускаем: диагностировать нечего.
  let built: { section: string; guideKey: string; question: Question; answers: AnswerKey } | null = null;
  for (const guide of shuffle(pool, Math.random)) {
    const result = buildQuestion({
      guide,
      guides: bank.guides,
      cards: bank.cards,
      mode,
      structureTitles: bank.structureTitles,
    });
    if (result) {
      built = {
        // Попытка из набора сохраняет имя набора, иначе статистика разложит её
        // по системам органов и набор перестанет считаться отдельно.
        section: setRequested ? FIRST_DIAGNOSTICUM.title : String(guide.section || ""),
        guideKey: guide.key,
        question: result.question,
        answers: result.answers,
      };
      break;
    }
  }

  if (!built) {
    const { body: errorBody, status } = fail(
      "NOT_FOUND",
      "Для заданий этого режима не хватает изображений препаратов",
      404,
      rid,
    );
    return c.json(errorBody, status as 404);
  }

  const user = c.get("user");
  const insert = await c
    .get("supabase")
    .from("diagnosticum_attempts")
    .insert({
      user_id: user.id,
      mode,
      section: built.section,
      guide_key: built.guideKey,
      card_id: built.question.image_card_id,
      question: built.question,
      answers: built.answers,
    })
    .select("id,created_at")
    .single();

  if (insert.error) {
    if (isMissingTable(insert.error)) {
      const { body: errorBody, status } = fail(
        "NOT_MIGRATED",
        "Диагностикум ещё не подключён: нужна миграция попыток",
        503,
        rid,
      );
      return c.json(errorBody, status as 503);
    }
    if (isConstraintViolation(insert.error)) {
      const { body: errorBody, status } = fail(
        "NOT_MIGRATED",
        "Новый режим ещё не включён: нужна миграция режимов диагностикума",
        503,
        rid,
      );
      return c.json(errorBody, status as 503);
    }
    console.error("[diagnosticum:start]", insert.error.message, rid);
    const { body: errorBody, status } = fail("DB_UNAVAILABLE", "Не удалось начать задание", 503, rid);
    return c.json(errorBody, status as 503);
  }

  return c.json(
    ok(
      {
        attempt_id: insert.data?.id,
        mode,
        section: built.section,
        question: publicQuestion(built.question),
        hints_total: hintsTotalFor(mode),
        hints_used: 0,
        created_at: insert.data?.created_at,
      },
      rid,
    ),
  );
});

// Серии — раньше одиночных маршрутов: `/sessions*` не должны перехватываться.
diagnosticum.route("/", attemptImage);
diagnosticum.route("/", captionPoints); // Ф3-02: подписи снимка (`/captions/...`).
diagnosticum.route("/", sessionsList);
diagnosticum.route("/", sessions);
diagnosticum.route("/", session);

export default diagnosticum;
