import type { Context, Next } from "hono";
import type { User } from "@supabase/supabase-js";
import type { Env } from "../env";
import { verifyBearerUser, createUserClient } from "../lib/supabase";
import { fail } from "../lib/response";
import { normalizeRequestId } from "../lib/response";
import { canAdminister, roleCodesFromRows } from "../lib/permissions";
import type { SupabaseClient } from "@supabase/supabase-js";

export type AuthVariables = {
  user: User;
  accessToken: string;
  supabase: SupabaseClient;
  requestId: string;
};

export async function requireAuth(c: Context<{ Bindings: Env; Variables: AuthVariables }>, next: Next) {
  const rid = normalizeRequestId(c.req.header("x-request-id"));
  try {
    // QA54-SLOW-API: gatedModule уже выполнил requireAuth, а внутренний
    // маршрут вызывает его повторно. Без этой проверки каждый запрос делал
    // два сетевых getUser в Supabase Auth (плюс лишний вызов в /me, /subjects).
    const existing = c.get("user") as User | undefined;
    const existingToken = c.get("accessToken") as string | undefined;
    if (!existing || !existingToken) {
      const verified = await verifyBearerUser(c.env, c.req.header("Authorization"));
      if (!verified) {
        const { body, status } = fail("UNAUTHORIZED", "Требуется авторизация", 401, rid);
        return c.json(body, status as 401);
      }
      c.set("user", verified.user);
      c.set("accessToken", verified.accessToken);
      c.set("supabase", createUserClient(c.env, verified.accessToken));
    }
    await next();
  } catch {
    // Сюда попадает и сбой/таймаут Supabase Auth (QA54-SESSION-EXPIRY):
    // это временный сбой апстрима, а не истёкшая сессия.
    const { body, status } = fail("AUTH_UPSTREAM", "Сервис авторизации временно недоступен", 503, rid);
    return c.json(body, status as 503);
  }
}

/** Проверка роли admin (user_roles → roles.code). */
export async function requireAdmin(c: Context<{ Bindings: Env; Variables: AuthVariables }>, next: Next) {
  const rid = normalizeRequestId(c.req.header("x-request-id"));
  try {
    const existing = c.get("user") as User | undefined;
    const existingToken = c.get("accessToken") as string | undefined;
    const verified = existing && existingToken
      ? { user: existing, accessToken: existingToken }
      : await verifyBearerUser(c.env, c.req.header("Authorization"));
    if (!verified) {
      const { body, status } = fail("UNAUTHORIZED", "Требуется авторизация", 401, rid);
      return c.json(body, status as 401);
    }
    const supabase = (c.get("supabase") as SupabaseClient | undefined) || createUserClient(c.env, verified.accessToken);
    const { data: roleRows, error } = await supabase
      .from("user_roles")
      .select("roles(code)")
      .eq("user_id", verified.user.id)
      .limit(20);
    const roles = roleCodesFromRows(roleRows);
    if (error || !canAdminister(roles)) {
      const { body, status } = fail("FORBIDDEN", "Требуются права администратора", 403, rid);
      return c.json(body, status as 403);
    }
    c.set("user", verified.user);
    c.set("accessToken", verified.accessToken);
    c.set("supabase", supabase);
    await next();
  } catch {
    const { body, status } = fail("AUTH_UPSTREAM", "Сервис авторизации временно недоступен", 503, rid);
    return c.json(body, status as 503);
  }
}

export async function optionalAuth(c: Context<{ Bindings: Env; Variables: Partial<AuthVariables> }>, next: Next) {
  try {
    const verified = await verifyBearerUser(c.env, c.req.header("Authorization"));
    if (verified) {
      c.set("user", verified.user);
      c.set("accessToken", verified.accessToken);
      c.set("supabase", createUserClient(c.env, verified.accessToken));
    }
  } catch {
    // ignore
  }
  await next();
}
