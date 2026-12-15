/**
 * События AI-контура (Том III): «нет подписки/очереди — таблица `ai_events`,
 * читать её воркером по cron».
 *
 * Зачем очередь вообще: агрегаты по ответам нельзя считать внутри запроса —
 * студент ждёт ответа, а «провалил этот вопрос дважды подряд» требует истории.
 * Поэтому действия пишут событие (дёшево, fire-and-forget), а ночной воркер
 * разбирает накопленное и обновляет подсказки.
 *
 * Здесь только чистая арифметика и безопасная запись: и то и другое должно быть
 * проверяемо без базы и без сети.
 */

export type AiEventKind = "answer_wrong" | "answer_right" | "explain_opened";

export type AiEventInput = {
  kind: AiEventKind;
  userId: string;
  questionId?: string | null;
  payload?: Record<string, unknown>;
};

const KINDS: ReadonlySet<string> = new Set<AiEventKind>(["answer_wrong", "answer_right", "explain_opened"]);

/**
 * Запись события. Никогда не бросает: телеметрия не имеет права ломать ответ
 * студенту — если база недоступна, ответ всё равно должен уйти.
 */
export async function emitAiEvent(db: any, event: AiEventInput): Promise<boolean> {
  if (!db || !event?.userId || !KINDS.has(String(event.kind))) return false;
  try {
    const { error } = await db.from("ai_events").insert({
      kind: event.kind,
      user_id: event.userId,
      question_id: event.questionId || null,
      payload: event.payload && typeof event.payload === "object" ? event.payload : {},
    });
    if (error) {
      console.warn("[ai-events:emit]", error.message || error);
      return false;
    }
    return true;
  } catch (error) {
    console.warn("[ai-events:emit]", error instanceof Error ? error.message : "unavailable");
    return false;
  }
}

/** Ответ в практикуме → одно событие: так вызывающий код остаётся в одну строку. */
export function emitAnswerEvent(
  db: any,
  input: { isCorrect: boolean | null; userId: string; questionId: string; subjectId?: string | null },
): Promise<boolean> {
  return emitAiEvent(db, {
    kind: input.isCorrect === true ? "answer_right" : "answer_wrong",
    userId: input.userId,
    questionId: input.questionId,
    payload: { subject_id: input.subjectId ?? null },
  });
}

/**
 * Ответ в тесте → событие для того же правила.
 *
 * Практикум пишет `ai_events`, тесты — в `test_preparation_results`; пока это
 * два пути, серия провалов видела только практикум. Приводим строку попытки к
 * тому же виду: тогда серия считается по единой истории, без второго правила.
 */
export function answerEventsFromResults(
  rows: Array<{ user_id?: string | null; question_id?: string | null; is_correct?: boolean | null; answered_at?: string | null }>,
): AiEventRow[] {
  return (rows || [])
    .filter((row) => row && row.user_id && row.question_id && row.answered_at)
    .map((row) => ({
      kind: row.is_correct === true ? "answer_right" : "answer_wrong",
      user_id: String(row.user_id),
      question_id: String(row.question_id),
      created_at: String(row.answered_at),
    }));
}

/** Событие из базы в том виде, в каком его разбирает воркер. */
export type AiEventRow = {
  id?: string;
  kind?: string | null;
  user_id?: string | null;
  question_id?: string | null;
  created_at?: string | null;
};

export type Streak = { user_id: string; question_id: string; wrong_streak: number };

/**
 * Серия провалов по паре «студент + вопрос».
 *
 * Правило: подряд идущие неверные ответы увеличивают серию, верный ответ её
 * обнуляет, повторное открытие разбора на серию не влияет (иначе разбор,
 * открытый трижды, выглядел бы как три провала). Порядок — по времени события,
 * потому что «подряд» имеет смысл только в хронологии.
 */
export function wrongStreaks(rows: AiEventRow[], initial: Record<string, number> = {}): Map<string, Streak> {
  const ordered = (rows || [])
    .filter((row) => row && row.user_id && row.question_id && (row.kind === "answer_wrong" || row.kind === "answer_right"))
    .slice()
    .sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));

  const streaks = new Map<string, Streak>();
  // Стартовые значения — то, что уже накопилось в подсказках до этого прохода.
  for (const [pair, value] of Object.entries(initial || {})) {
    const [user_id, question_id] = pair.split("|");
    if (!user_id || !question_id) continue;
    streaks.set(pair, { user_id, question_id, wrong_streak: Math.max(0, Number(value) || 0) });
  }

  for (const row of ordered) {
    const user_id = String(row.user_id);
    const question_id = String(row.question_id);
    const pair = `${user_id}|${question_id}`;
    const current = streaks.get(pair)?.wrong_streak ?? 0;
    const next = row.kind === "answer_wrong" ? current + 1 : 0;
    streaks.set(pair, { user_id, question_id, wrong_streak: next });
  }
  return streaks;
}

/** Из серий — только те, где провалов подряд два и больше: один провал не повод для подсказки. */
export function hintRows(streaks: Map<string, Streak> | Streak[], min = 2): Streak[] {
  const list = streaks instanceof Map ? [...streaks.values()] : streaks || [];
  return list.filter((row) => Number(row.wrong_streak) >= min);
}
