import { createServiceClient } from "../../lib/supabase";

export async function assertGroupMember(supabase: any, userId: string, groupId: string) {
  const { data, error } = await supabase
    .from("group_memberships")
    .select("group_id")
    .eq("user_id", userId)
    .eq("group_id", groupId)
    .eq("is_active", true)
    .maybeSingle();
  if (error) return "error" as const;
  return data ? ("member" as const) : ("denied" as const);
}

export const GROUP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const QUARANTINE_THRESHOLD = 3;

export async function assertPostAccess(supabase: any, userId: string, postId: string): Promise<{ post?: any; error?: "not_found" | "forbidden" | "db" | "hidden" }> {
  const { data: post, error } = await supabase
    .from("community_posts")
    .select("id,author_id,group_id,title,is_deleted,hidden_at")
    .eq("id", postId)
    .maybeSingle();
  if (error) return { error: "db" };
  if (!post) return { error: "not_found" };
  // Скрытый модератором пост для публичных запросов не существует: иначе
  // комментарии и жалобы продолжали бы работать по удалённой публикации.
  if ((post as { is_deleted?: boolean | null }).is_deleted) return { error: "not_found" };
  // У-750: пост в карантине (3+ жалоб) скрыт до проверки — публичные
  // действия с ним недоступны так же, как с удалённым.
  if ((post as { hidden_at?: string | null }).hidden_at) return { error: "hidden" };
  if (post.group_id) {
    const membership = await assertGroupMember(supabase, userId, String(post.group_id));
    if (membership === "error") return { error: "db" };
    if (membership === "denied") return { error: "forbidden" };
  }
  return { post };
}

/**
 * У-750: уведомления о карантине — автору поста и модераторам/админам.
 * Пишем под service-role (у notifications нет insert-политики для
 * authenticated — так же, как в staff/notifyUser); ошибки уведомлений не
 * должны ломать уже созданную жалобу, поэтому всё под try/catch.
 */
export async function notifyPostQuarantined(c: any, post: { id: string; author_id?: string | null; title?: string | null }): Promise<void> {
  const db = createServiceClient(c.env) || c.get("supabase");
  const postId = String(post.id);
  const authorId = String(post.author_id || "");
  const title = String(post.title || "Без названия").slice(0, 120);
  try {
    const rows: Array<Record<string, unknown>> = [];
    const notified = new Set<string>();
    if (authorId) {
      rows.push({
        user_id: authorId,
        kind: "moderation",
        title: "Публикация скрыта до проверки",
        body: `Ваш пост «${title}» скрыт из ленты: на него поступило ${QUARANTINE_THRESHOLD}+ жалоб. Модератор проверит публикацию.`.slice(0, 1000),
        href: "/community",
        payload: { post_id: postId, reason: "quarantine" },
      });
      notified.add(authorId);
    }
    const { data: roleRows } = await db.from("roles").select("id").in("code", ["moderator", "admin"]);
    const roleIds = (roleRows || []).map((row: any) => row.id).filter(Boolean);
    if (roleIds.length) {
      const { data: people } = await db.from("user_roles").select("user_id").in("role_id", roleIds).limit(1000);
      for (const row of people || []) {
        const userId = String((row as any).user_id || "");
        if (!userId || notified.has(userId)) continue;
        notified.add(userId);
        rows.push({
          user_id: userId,
          kind: "moderation",
          title: "Публикация на карантине",
          body: `Пост «${title}» скрыт из ленты автоматически: ${QUARANTINE_THRESHOLD}+ жалоб. Нужна проверка.`.slice(0, 1000),
          href: "/admin/moderation",
          payload: { post_id: postId, reason: "quarantine" },
        });
      }
    }
    if (rows.length) {
      const { error } = await db.from("notifications").insert(rows);
      if (error) console.error("[community:quarantine-notify]", error);
    }
  } catch (notificationError) {
    console.error("[community:quarantine-notify]", notificationError);
  }
}
