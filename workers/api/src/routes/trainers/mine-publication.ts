/**
 * Связь «Своих препаратов» с уже опубликованной карточкой атласа.
 *
 * После одобрения у личной карточки есть `published_card_id`. Правка текста
 * должна доезжать до атласа (иначе админ одобрил одну версию, а в атласе
 * висит другая), а удаление — снимать публикацию. Снимок не меняется: его
 * проверил админ.
 *
 * Записи идут service-клиентом (в обход RLS), поэтому владение карточкой
 * проверяется здесь, внутри каждого хелпера: распоряжаться публикацией может
 * только владелец личной карточки (`user_preparations.user_id === user.id`)
 * или админ. Без сессии — отказ (fail closed).
 */
import { createServiceClient } from "../../lib/supabase";
import { getCallerRoles } from "../../lib/caller-roles";

export type PublishedRow = {
  id: string;
  name: string;
  organ: string | null;
  stain: string | null;
  description: string | null;
  published_card_id: string | null;
};

/** Итог проверки владения для service-записей этого модуля. */
export type PublicationScope = "ok" | "forbidden" | "unavailable" | "skipped";

type CardAccess =
  | { ok: true; admin: boolean; userId: string }
  | { ok: false; scope: "forbidden" | "unavailable" };

/**
 * Запасной признак владельца: снимок карточки — файл этого пользователя.
 *
 * Нужен, когда строка user_preparations уже удалена (04-mine.ts снимает
 * публикацию после delete своего препарата, ссылка published_card_id исчезает
 * вместе со строкой). Карточка одобренной заявки хранит `source_file_id` и
 * `preparation.fileId` — файл из public.files, где uploaded_by = автор
 * (uploaded_by задаёт RLS files_insert, подделать нельзя).
 */
async function ownsCardFile(service: any, userId: string, cardId: string): Promise<boolean> {
  const { data: card, error } = await service
    .from("trainer_feed_cards")
    .select("id,source_file_id,preparation")
    .eq("id", cardId)
    .maybeSingle();
  if (error || !card) return false;
  const fileIds: string[] = [];
  const sourceFileId = typeof card.source_file_id === "string" ? card.source_file_id.trim() : "";
  if (sourceFileId) fileIds.push(sourceFileId);
  const prep = (card.preparation as Record<string, unknown> | null) || null;
  const prepFileId = typeof prep?.fileId === "string" ? prep.fileId.trim() : "";
  if (prepFileId && !fileIds.includes(prepFileId)) fileIds.push(prepFileId);
  if (!fileIds.length) return false;
  const { data: files, error: filesError } = await service
    .from("files")
    .select("id")
    .in("id", fileIds)
    .eq("uploaded_by", userId)
    .limit(1);
  if (filesError) return false;
  return Array.isArray(files) && files.length > 0;
}

/**
 * Кто распоряжается опубликованной карточкой `cardId`.
 *
 * Владелец — строка user_preparations с `published_card_id = cardId` и
 * `user_id = user.id` (если передан `ownRowId`, то именно эта строка).
 * Если ссылки уже нет (препарат удалён), владение подтверждает свой файл
 * снимка (см. ownsCardFile). Админ проходит без привязки к владельцу. Роли
 * читаются клиентом пользователя; сбой чтения ролей — не админ.
 */
async function resolveCardAccess(
  c: any,
  service: any,
  cardId: string,
  ownRowId?: string,
): Promise<CardAccess> {
  const user = typeof c?.get === "function" ? c.get("user") : null;
  const userId = typeof user?.id === "string" ? user.id : "";
  if (!userId) return { ok: false, scope: "forbidden" };

  const userDb = typeof c?.get === "function" ? c.get("supabase") : null;
  if (userDb) {
    try {
      const roles = await getCallerRoles(userDb, userId);
      if (roles.includes("admin")) return { ok: true, admin: true, userId };
    } catch {
      /* роли не прочитались — считаем обычным пользователем */
    }
  }

  let query = service
    .from("user_preparations")
    .select("id")
    .eq("published_card_id", cardId)
    .eq("user_id", userId);
  if (ownRowId) query = query.eq("id", ownRowId);
  const { data: owned, error } = await query.maybeSingle();
  if (error) return { ok: false, scope: "unavailable" };
  if (owned) return { ok: true, admin: false, userId };
  if (await ownsCardFile(service, userId, cardId)) return { ok: true, admin: false, userId };
  return { ok: false, scope: "forbidden" };
}

export async function syncPublishedCard(c: any, row: PublishedRow): Promise<PublicationScope> {
  if (!row.published_card_id) return "skipped";
  const service = createServiceClient(c.env);
  if (!service) return "unavailable";
  const access = await resolveCardAccess(c, service, row.published_card_id, row.id);
  if (!access.ok) {
    console.warn("[trainers:mine:sync:scope]", { cardId: row.published_card_id, scope: access.scope });
    return access.scope;
  }
  try {
    const { data: card, error: readError } = await service
      .from("trainer_feed_cards")
      .select("id,preparation")
      .eq("id", row.published_card_id)
      .maybeSingle();
    if (readError || !card) return "unavailable";
    const preparation = {
      ...((card.preparation as Record<string, unknown> | null) || {}),
      name: row.name,
      organ: row.organ,
      stain: row.stain,
      description: row.description,
    };
    const { error } = await service
      .from("trainer_feed_cards")
      .update({ preparation, updated_at: new Date().toISOString() })
      .eq("id", row.published_card_id);
    if (error) {
      console.warn("[trainers:mine:sync]", error.message);
      return "unavailable";
    }
    return "ok";
  } catch (error) {
    console.warn("[trainers:mine:sync]", String(error));
    return "unavailable";
  }
}

/**
 * Владелец заменил снимок после одобрения.
 *
 * Атлас показывает проверенный кадр, поэтому новый снимок нельзя оставлять
 * «одобренным»: публикация снимается, карточка возвращается в черновик и должна
 * пройти проверку заново. Иначе личная карточка и атлас показывали бы разные
 * фотографии одного и того же препарата.
 */
export async function resetPublicationAfterImageChange(c: any, row: PublishedRow): Promise<PublicationScope> {
  if (!row.published_card_id) return "skipped";
  const service = createServiceClient(c.env);
  if (!service) return "unavailable";
  const access = await resolveCardAccess(c, service, row.published_card_id, row.id);
  if (!access.ok) {
    console.warn("[trainers:mine:reset-publication:scope]", { cardId: row.published_card_id, scope: access.scope });
    return access.scope;
  }
  const withdrawn = await withdrawPublishedCard(c, row.published_card_id);
  if (withdrawn !== "ok") return withdrawn;
  let update = service
    .from("user_preparations")
    .update({
      submission_status: "draft",
      published_card_id: null,
      reviewed_at: null,
      submitted_at: null,
      moderation_note: null,
    })
    .eq("id", row.id);
  if (!access.admin) update = update.eq("user_id", access.userId);
  const { error } = await update;
  if (error) {
    console.warn("[trainers:mine:reset-publication]", error.message);
    return "unavailable";
  }
  return "ok";
}

/** Снять публикацию: архив + не публикуется, снимок больше не отдаётся. */
export async function withdrawPublishedCard(c: any, cardId: string): Promise<PublicationScope> {
  if (!cardId) return "skipped";
  const service = createServiceClient(c.env);
  if (!service) return "unavailable";
  const access = await resolveCardAccess(c, service, cardId);
  if (!access.ok) {
    console.warn("[trainers:mine:archive:scope]", { cardId, scope: access.scope });
    return access.scope;
  }
  const { error } = await service
    .from("trainer_feed_cards")
    .update({ is_published: false, is_archived: true, archived_at: new Date().toISOString() })
    .eq("id", cardId);
  if (error) {
    console.warn("[trainers:mine:archive]", error.message);
    return "unavailable";
  }
  return "ok";
}
