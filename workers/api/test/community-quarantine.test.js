import { readCommunityDomain } from "./community-source.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("У-750: лента скрывает посты в карантине, жалоба запускает RPC и уведомления", async () => {
  const routes = await readCommunityDomain();

  // Лента: скрытые модератором и посты в карантине не отдаются.
  assert.match(routes, /\.eq\("is_deleted", false\)/);
  assert.match(routes, /query\.is\("hidden_at", null\)/);

  // Порог карантина: 3 жалобы.
  assert.match(routes, /QUARANTINE_THRESHOLD\s*=\s*3/);

  // После вставки жалобы вызывается RPC карантина.
  const reportStart = routes.indexOf('community.post("/posts/:id/report"');
  assert.ok(reportStart >= 0, "report route missing");
  const report = routes.slice(reportStart);
  const insertAt = report.indexOf('.from("community_reports")');
  const rpcAt = report.indexOf('rpc("community_quarantine_if_threshold"');
  assert.ok(insertAt >= 0 && rpcAt > insertAt, "RPC should run after the report is inserted");
  assert.match(report, /p_post_id/);
  assert.match(report, /p_threshold/);

  // Уведомление автору и модераторам — через notifications (service-role).
  assert.match(routes, /notifyPostQuarantined/);
  assert.match(routes, /from\("notifications"\)\.insert/);
  assert.match(routes, /"moderator", "admin"/);

  // Скрытый пост для публичных маршрутов — 404 с кодом HIDDEN.
  assert.match(routes, /access\.error === "hidden"/);
  assert.match(routes, /fail\("HIDDEN"/);
  assert.match(routes, /\.select\("id,author_id,group_id,title,is_deleted,hidden_at"\)/);
  assert.match(routes, /error: "hidden"/);
});

test("У-750: миграция карантина идемпотентна, RLS не ослабляет, RPC security definer", async () => {
  const migration = await source("../../../database/migrations/20261219230000_community_quarantine.sql");

  // Колонка и индекс добавляются идемпотентно.
  assert.match(migration, /alter table public\.community_posts\s+add column if not exists hidden_at timestamptz/);
  assert.match(migration, /create index if not exists community_posts_visible_idx/);
  assert.match(migration, /where hidden_at is null and is_deleted = false/);

  // RPC: считает открытые жалобы, скрывает только при достижении порога 3.
  assert.match(migration, /create or replace function public\.community_quarantine_if_threshold/);
  assert.match(migration, /p_threshold integer default 3/);
  assert.match(migration, /from public\.community_reports r[\s\S]{0,120}r\.status = 'open'/);
  assert.match(migration, /if v_reports < v_threshold then\s+return false;/);
  assert.match(migration, /set hidden_at = now\(\)/);
  assert.match(migration, /and p\.hidden_at is null/);

  // RPC выполняется под definer, но с закрытым search_path и проверкой вызывающего.
  assert.match(migration, /security definer/);
  assert.match(migration, /set search_path = ''/);
  assert.match(migration, /r\.reporter_user_id = auth\.uid\(\)/);

  // Права на функцию не выданы anon/public.
  assert.match(migration, /revoke all on function public\.community_quarantine_if_threshold\(uuid, integer\) from public, anon/);
  assert.match(migration, /grant execute on function public\.community_quarantine_if_threshold\(uuid, integer\) to authenticated/);

  // RLS существующих таблиц не ослабляется: политики не снимаются и не отключаются.
  assert.doesNotMatch(migration, /disable row level security/i);
  assert.doesNotMatch(migration, /drop policy/i);
  assert.doesNotMatch(migration, /create policy/i);
});
