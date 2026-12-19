

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const CARD_FIELDS =
  "id,user_id,source_type,source_id,front,back,subject_id,subject_slug,topic,ease,interval,reps,due_at,reviewed_at,stability,difficulty,state,lapses,image_url,source_href,created_at,updated_at";

/**
 * У-798: ссылка на источник карточки. Принимаем только относительный путь
 * сайта (начинается с одного «/», без пробелов, до 500 знаков) — внешние
 * адреса и javascript: в журнал карточек не пускаем.
 */
export function safeSourceHref(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw || raw.length > 500) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  if (/\s/.test(raw)) return null;
  return raw;
}

export type SrsRow = {
  id?: string;
  user_id?: string;
  source_type?: string | null;
  source_id?: string | null;
  front?: string | null;
  back?: string | null;
  subject_id?: string | null;
  subject_slug?: string | null;
  topic?: string | null;
  ease?: number | string | null;
  interval?: number | string | null;
  reps?: number | string | null;
  due_at?: string | null;
  reviewed_at?: string | null;
  image_url?: string | null;
  source_href?: string | null;
};

export function toEpoch(value: unknown, fallback: number): number {
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? Math.round(parsed / 1000) : fallback;
}

export function formatCard(row: SrsRow, subjectNames: Map<string, string>, now: number) {
  const subjectSlug = String(row.subject_slug || "");
  const subjectName = subjectNames.get(subjectSlug) || "";
  const dueAt = toEpoch(row.due_at, now);
  return {
    id: String(row.id || ""),
    front: String(row.front || ""),
    back: String(row.back || ""),
    subject: subjectName || subjectSlug,
    subject_slug: subjectSlug,
    topic: String(row.topic || ""),
    source:
      row.source_type === "personal"
        ? "personal"
        : row.source_type === "trainer_card"
          ? "trainer"
          : "question",
    ease: Number(row.ease ?? 2.5),
    interval: Number(row.interval ?? 0),
    reps: Number(row.reps ?? 0),
    due_at: dueAt,
    due_in_hours: Math.round(((dueAt - now) / 3600) * 10) / 10,
    reviewed_at: row.reviewed_at || null,
    // Ф3-03: изображение микропрепарата; у карточек без медиа — null, а не undefined,
    // чтобы поле присутствовало в ответе и старые клиенты не падали.
    image_url: row.image_url ? String(row.image_url) : null,
    // У-798: куда вернуться из карточки — на вопрос, лекцию или материал.
    source_href: row.source_href ? String(row.source_href) : null,
  };
}

export async function subjectNames(supabase: any): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  try {
    const { data } = await supabase
      .from("subjects")
      .select("name,slug")
      .eq("is_active", true)
      .limit(500);
    for (const row of data || []) {
      const slug = String((row as any).slug || "");
      if (slug) names.set(slug, String((row as any).name || ""));
    }
  } catch {
    // Subject names are decorative; cards still render with the slug.
  }
  return names;
}

/**
 * У-649: один .limit(limit) больше не работает — Supabase режет ответ на
 * 1000 строк, и при 2000/5000 карточках вызов возвращал лишь первую страницу
 * (stats, exam-plan и ensure считали/строили план по половине колоды).
 * Читаем постранично range(from, to) до исчерпания или потолка `limit` —
 * честные 500/1500/2000/5000 карточек теперь доезжают до вызывающего.
 */
export async function loadCards(supabase: any, userId: string, limit: number): Promise<SrsRow[]> {
  const PAGE = 1000;
  const rows: SrsRow[] = [];
  for (let from = 0; from < limit; from += PAGE) {
    const to = Math.min(from + PAGE - 1, limit - 1);
    const { data, error } = await supabase
      .from("srs_cards")
      .select(CARD_FIELDS)
      .eq("user_id", userId)
      .order("due_at", { ascending: true })
      .range(from, to);
    if (error) throw error;
    const page = (data || []) as SrsRow[];
    rows.push(...page);
    // Страница неполная — больше строк нет.
    if (page.length < PAGE) break;
  }
  return rows;
}

export function filterCards(
  rows: SrsRow[],
  options: { subjectId?: string | null; subjectSlug?: string | null; scope?: string | null; sourceHref?: string | null },
): SrsRow[] {
  const subjectId = String(options.subjectId || "");
  const subjectSlug = String(options.subjectSlug || "");
  const scope = String(options.scope || "");
  // У-798: «из материала — открывать связанные карточки»: точный отбор по
  // source_href (страница материала передаёт свою ссылку).
  const sourceHref = safeSourceHref(options.sourceHref);
  return rows.filter((row) => {
    if (sourceHref && String(row.source_href || "") !== sourceHref) return false;
    const source = row.source_type === "personal" ? "personal" : "question";
    // «Общая колода» — вопросы и микропрепараты; личные карточки в неё не попадают.
    if (scope === "shared" && source === "personal") return false;
    if (scope === "personal" && source !== "personal") return false;
    if (subjectId) return String(row.subject_id || "") === subjectId;
    if (subjectSlug) return String(row.subject_slug || "") === subjectSlug;
    return true;
  });
}

export function summarize(rows: SrsRow[], subjectNamesBySlug: Map<string, string>, newAvailable: number) {
  const now = Math.round(Date.now() / 1000);
  let due = 0;
  let learning = 0;
  const subjects = new Map<string, { subject: string; subject_slug: string; count: number }>();
  for (const row of rows) {
    if (toEpoch(row.due_at, now) <= now) due += 1;
    if (Number(row.reps ?? 0) > 0 && Number(row.interval ?? 0) < 2) learning += 1;
    const slug = String(row.subject_slug || "");
    if (!slug) continue;
    const entry = subjects.get(slug) || {
      subject: subjectNamesBySlug.get(slug) || slug,
      subject_slug: slug,
      count: 0,
    };
    entry.count += 1;
    subjects.set(slug, entry);
  }
  return {
    due,
    learning,
    total: rows.length,
    new_available: newAvailable,
    subjects: [...subjects.values()].sort((a, b) => b.count - a.count),
  };
}

/**
 * «Новых» — точный счёт, а не длина среза.
 *
 * Раньше читались первые 1000 вопросов и вычитались покрытые: при 6314
 * доступных вопросах счётчик не мог показать больше 1000 (P-184). Теперь —
 * `count(exact)` всего и пачками по покрытым, которые ещё опубликованы.
 */
export async function countNewQuestions(supabase: any, cards: SrsRow[]): Promise<number> {
  const covered = [
    ...new Set(
      cards.filter((row) => row.source_type === "question" && row.source_id).map((row) => String(row.source_id)),
    ),
  ];
  const live = () =>
    supabase
      .from("questions")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true)
      .is("archived_at", null);
  try {
    const { count: total, error } = await live();
    if (error) return 0;
    if (!covered.length) return Number(total || 0);
    let coveredLive = 0;
    for (let i = 0; i < covered.length; i += 100) {
      const { count, error: chunkError } = await live().in("id", covered.slice(i, i + 100));
      if (chunkError) return 0;
      coveredLive += Number(count || 0);
    }
    return Math.max(0, Number(total || 0) - coveredLive);
  } catch {
    return 0;
  }
}
