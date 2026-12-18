/**
 * Модель серверной серии диагностикума: сборка вопросов, разбор и загрузка.
 *
 * Вынесено из `sessions.ts`, чтобы маршрутный файл оставался в архитектурном
 * бюджете. Здесь нет Hono — только правила отбора и чтения сессии.
 */
import { createServiceClient } from "../../lib/supabase";
import {
  MIN_MATCH_LENGTH,
  preparationKey,
  preparationNames,
} from "../../../../../src/shared/histology/preparation-match";
import {
  DIAGNOSTICUM_MODES,
  buildElectronogramQuestion,
  buildQuestion,
  hasImage,
  normalizeName,
  shuffle,
  type AnswerKey,
  type CardRow,
  type DiagnosticumMode,
  type GuideRow,
  type Question,
} from "./model";
import type { Bank } from "./shared";
import { FIRST_DIAGNOSTICUM, isSetSection, setGuides, type DiagnosticumSet } from "./sets";

/** Потолок серии: 30 вопросов — предел и для экзамена, и для «своей серии». */
export const MAX_SESSION_LENGTH = 30;
export const DEFAULT_SESSION_LENGTH = 10;
/**
 * Окно дедупликации между сериями (P-131).
 *
 * Препаратов в пуле меньше, чем вопросов в серии 20/30, поэтому полного
 * отсутствия повторов не бывает. Но две серии подряд не должны начинаться с
 * одних и тех же карточек: то, что студент видел в последние два часа,
 * уходит в конец очереди и берётся только при нехватке остальных.
 */
export const RECENT_WINDOW_MINUTES = 120;

export type SeriesItem = {
  section: string;
  guideKey: string;
  question: Question;
  answers: AnswerKey;
};

export function isMode(value: unknown): value is DiagnosticumMode {
  return typeof value === "string" && (DIAGNOSTICUM_MODES as string[]).includes(value);
}

// Оси задания живут в чистом `parts.ts`; реэкспорт — чтобы соседи не меняли импорты.
export { PART_IDS, modeForParts, type PartId } from "./parts";

/**
 * Собирает серию из банка: один препарат — один вопрос, без повторов.
 *
 * Пул тот же, что у одиночного старта (набор первой диагностики, раздел или
 * весь банк), поэтому серия и одиночное задание не расходятся по правилам.
 */
export function buildSeries(
  bank: Bank,
  mode: DiagnosticumMode,
  section: string,
  length: number,
  /** Ключи методичек, которые студент видел недавно: идут вторым проходом. */
  recent: Set<string> = new Set(),
): SeriesItem[] {
  const items: SeriesItem[] = [];
  const used = new Set<string>();
  /** Сначала свежие препараты, затем недавно показанные — как добивка. */
  const order = (rows: GuideRow[]) => {
    const shuffled = shuffle(rows, Math.random);
    if (!recent.size) return shuffled;
    return [
      ...shuffled.filter((row) => !recent.has(row.key)),
      ...shuffled.filter((row) => recent.has(row.key)),
    ];
  };

  if (mode === "electronogram") {
    for (const card of shuffle(bank.cards, Math.random)) {
      if (items.length >= length) break;
      if (card.mode_set !== "electronogram") continue;
      const built = buildElectronogramQuestion([card]);
      if (!built || used.has(built.guideKey)) continue;
      used.add(built.guideKey);
      items.push(built);
    }
    return items;
  }

  const setRequested = isSetSection(FIRST_DIAGNOSTICUM, section);
  const pool = setRequested
    ? setGuides(FIRST_DIAGNOSTICUM, bank.guides).guides
    : section
      ? bank.guides.filter((guide) => normalizeName(guide.section) === normalizeName(section))
      : bank.guides;

  for (const guide of order(pool)) {
    if (items.length >= length) break;
    if (used.has(guide.key)) continue;
    const built = buildQuestion({
      guide,
      guides: bank.guides,
      cards: bank.cards,
      mode,
      structureTitles: bank.structureTitles,
    });
    if (!built) continue;
    used.add(guide.key);
    items.push({
      section: setRequested ? FIRST_DIAGNOSTICUM.title : String(guide.section || ""),
      guideKey: guide.key,
      question: built.question,
      answers: built.answers,
    });
  }
  return items;
}

/**
 * Серия по разделу: если раздел — название набора из базы, состав берётся из
 * него (первая, вторая диагностика, «всё вместе»); иначе — прежний отбор по
 * разделу внутри банка. Недостающие методички возвращаются в `missing`.
 */
export function buildSeriesForSection(
  bank: Bank,
  mode: DiagnosticumMode,
  section: string,
  length: number,
  recent: Set<string>,
  sets: DiagnosticumSet[],
): { items: SeriesItem[]; missing: string[] } {
  const matched = section ? sets.find((set) => isSetSection(set, section)) : undefined;
  if (!matched) return { items: buildSeries(bank, mode, section, length, recent), missing: [] };
  const items = buildSetSeries(bank, mode, matched.items.map((item) => item.key), length, recent);
  const known = new Set(items.map((item) => item.guideKey));
  const missing = matched.items.map((item) => item.key).filter((key) => !known.has(key));
  return { items, missing };
}

/**
 * Серия по составу набора из базы: ключи методичек идут в порядке списка
 * кафедры, а не в случайном порядке банка. Позиции без методички пропускаются
 * молча — их посчитает `setGuides` при показе набора.
 */
export function buildSetSeries(
  bank: Bank,
  mode: DiagnosticumMode,
  keys: string[],
  length: number,
  recent: Set<string> = new Set(),
): SeriesItem[] {
  const byKey = new Map<string, GuideRow>();
  for (const guide of bank.guides) byKey.set(preparationKey(guide.key), guide);
  const pool: GuideRow[] = [];
  for (const key of keys) {
    const guide = byKey.get(preparationKey(key));
    if (guide) pool.push(guide);
  }
  if (recent.size) {
    // Недавно показанное — в конец, чтобы серия не повторяла предыдущую.
    const fresh = pool.filter((guide) => !recent.has(guide.key));
    const seen = pool.filter((guide) => recent.has(guide.key));
    pool.length = 0;
    pool.push(...fresh, ...seen);
  }
  const items: SeriesItem[] = [];
  const used = new Set<string>();
  for (const guide of pool) {
    if (items.length >= length) break;
    if (used.has(guide.key)) continue;
    const built = buildQuestion({
      guide,
      guides: bank.guides,
      cards: bank.cards,
      mode,
      structureTitles: bank.structureTitles,
    });
    if (!built) continue;
    used.add(guide.key);
    items.push({ section: "", guideKey: guide.key, question: built.question, answers: built.answers });
  }
  return items;
}

/**
 * Гид для конкретной карточки: точное имя, затем совпадение без скобок.
 *
 * Раньше здесь было «вхождение названия», и карточке «Тонкая кишка» доставалась
 * методичка «Цилиндрический эпителий тонкой кишки», а «Трахее» — мерцательного
 * эпителия: задание получалось про эпителий, а не про орган. Вхождение убрано —
 * лучше честный `missing`, чем чужая методичка.
 */
function guideForCard(guides: GuideRow[], card: CardRow): GuideRow | undefined {
  const name = preparationKey(card.preparation?.name);
  if (!name) return undefined;
  const exact = guides.find((guide) => preparationNames(guide).includes(name));
  if (exact) return exact;
  const core = preparationKey(String(card.preparation?.name ?? "").replace(/\([^)]*\)/g, " "));
  if (!core) return undefined;
  return guides.find((guide) =>
    preparationNames(guide).some((candidate) => {
      const bare = preparationKey(candidate.replace(/\([^)]*\)/g, " "));
      return bare.length >= MIN_MATCH_LENGTH && bare === core;
    }),
  );
}

/**
 * «Своя серия»: вопросы строятся ровно по выбранным карточкам, в их порядке.
 *
 * Карточки без изображения, электронограммы и карточки без методички не
 * подменяются другими — они возвращаются в `missing`, чтобы клиент честно
 * сказал, что часть выбора недоступна.
 */
export function buildCardSeries(
  bank: Bank,
  cardIds: string[],
  mode: DiagnosticumMode,
): { items: SeriesItem[]; missing: string[] } {
  const items: SeriesItem[] = [];
  const missing: string[] = [];
  const seen = new Set<string>();

  for (const id of cardIds.slice(0, MAX_SESSION_LENGTH)) {
    if (seen.has(id)) continue;
    seen.add(id);
    const card = bank.cards.find((entry) => String(entry.id || "") === id);
    if (!card || card.mode_set === "electronogram" || !hasImage(card)) {
      missing.push(id);
      continue;
    }
    const guide = guideForCard(bank.guides, card);
    if (!guide) {
      missing.push(id);
      continue;
    }
    const built = buildQuestion({
      guide,
      guides: bank.guides,
      cards: bank.cards,
      mode,
      structureTitles: bank.structureTitles,
      card,
    });
    if (!built) {
      missing.push(id);
      continue;
    }
    items.push({ section: "Своя серия", guideKey: guide.key, question: built.question, answers: built.answers });
  }

  return { items, missing };
}

export type AttemptRow = {
  id: string;
  session_index: number | null;
  guide_key: string | null;
  section: string | null;
  question: Question | null;
  answers: { parts?: Record<string, { correct?: string[]; explanation?: string }> } | null;
  feedback: { parts?: unknown; parts_correct?: Record<string, boolean> } | null;
  correct: boolean | null;
  score: number | null;
  answered_at: string | null;
};

/**
 * Разбор экзаменационной попытки без эталона в БД.
 *
 * `feedback` для экзамена хранит только отметки «верно/неверно» по частям
 * (`parts_correct`), а объяснение берётся из ключа `answers`, который студенту
 * напрямую не выдан. Так разбор остаётся на итоге серии и не утекает раньше (P-132).
 */
function partsFromAnswers(
  answers: NonNullable<AttemptRow["answers"]>["parts"] = {},
  verdicts: Record<string, boolean> = {},
) {
  return Object.entries(answers).map(([partId, key]) => ({
    part_id: partId,
    correct: verdicts[partId] === true,
    missing: [] as string[],
    extra: [] as string[],
    explanation: key.explanation,
  }));
}

/** Разбор попытки: эталон отдаётся только после завершения серии. */
export function reviewOf(row: AttemptRow) {
  const parts = row.feedback && Array.isArray(row.feedback.parts)
    ? row.feedback.parts
    : partsFromAnswers(row.answers?.parts, row.feedback?.parts_correct);
  return {
    attempt_id: row.id,
    index: Number(row.session_index ?? 0),
    guide_key: String(row.guide_key || ""),
    section: String(row.section || ""),
    question: row.question,
    answered: Boolean(row.answered_at),
    correct: row.correct === true,
    score: Number(row.score ?? 0),
    parts,
    answers: row.answers?.parts ?? {},
  };
}

type ServiceClient = NonNullable<ReturnType<typeof createServiceClient>>;

/**
 * Ключи методичек, показанные этому студенту с момента `sinceIso` (P-131).
 *
 * Читаем service-клиентом с явным `user_id`: колонка `answers` не выдана
 * грантами `authenticated`, а селект по таблице целиком у user-клиента падал.
 * Ошибка чтения не должна ломать старт серии — тогда просто нет дедупликации.
 */
export async function recentGuideKeys(service: ServiceClient, userId: string, sinceIso: string) {
  const { data, error } = await service
    .from("diagnosticum_attempts")
    .select("guide_key")
    .eq("user_id", userId)
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return new Set<string>();
  return new Set(
    (data || [])
      .map((row) => String((row as { guide_key?: unknown }).guide_key || ""))
      .filter(Boolean),
  );
}

/** Загружает сессию владельца; чужая сессия неотличима от несуществующей. */
export async function loadOwnedSession(
  service: ServiceClient,
  sessionId: string,
  userId: string,
) {
  const found = await service
    .from("diagnosticum_sessions")
    .select("id,user_id,mode,section,timer_sec,status,score,correct_count,total_count,created_at,finished_at")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (found.error || !found.data) return { error: "NOT_FOUND" as const };
  if (String(found.data.user_id) !== userId) return { error: "NOT_FOUND" as const };

  const attempts = await service
    .from("diagnosticum_attempts")
    .select("id,session_index,guide_key,section,question,answers,feedback,correct,score,answered_at")
    .eq("session_id", sessionId)
    .order("session_index", { ascending: true });
  if (attempts.error) return { error: "DB_UNAVAILABLE" as const };

  return { session: found.data, attempts: (attempts.data || []) as AttemptRow[] };
}
