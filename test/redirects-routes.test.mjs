// Гейт мёртвых адресов: если в интерфейсе есть ссылка/упоминание раздела, у
// него должен быть либо маршрут, либо редирект. Иначе пользователь получает 404
// на очевидный адрес (так было с /certifications и /whats-new).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const config = fs.readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");

test("старые адреса аттестаций и «что нового» перенаправляются", () => {
  // /attestations — живая страница; /help знает только faq|news, поэтому
  // ?tab=attestations открывал FAQ.
  assert.match(config, /source: "\/certifications"[^}]*destination: "\/attestations"/);
  assert.match(config, /source: "\/whats-new"[^}]*destination: "\/help\?tab=news"/);
});

test("живая страница /changelog не перекрыта редиректом", () => {
  // У /changelog есть своя страница (src/app/changelog/page.tsx), на неё ведут
  // меню и ссылки about/history/status; редирект на /help?tab=news был лишним.
  assert.doesNotMatch(config, /source: "\/changelog"/);
});

test("редиректы объявлены в одном месте и не дублируются", () => {
  const sources = [...config.matchAll(/source: "([^"]+)"/g)].map((m) => m[1]);
  const unique = new Set(sources);
  assert.equal(unique.size, sources.length, "один и тот же source объявлен дважды");
});
