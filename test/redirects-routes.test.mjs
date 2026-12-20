// Гейт мёртвых адресов: если в интерфейсе есть ссылка/упоминание раздела, у
// него должен быть либо маршрут, либо редирект. Иначе пользователь получает 404
// на очевидный адрес (так было с /certifications и /whats-new).
//
// У-323: единственный источник редиректов — реестр ALIAS_REDIRECTS в
// src/lib/navigation-map.ts; next.config.ts строит redirects() из
// nextConfigRedirects() и своих source/destination больше не содержит.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const config = fs.readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
const map = fs.readFileSync(new URL("../src/lib/navigation-map.ts", import.meta.url), "utf8");
const start = map.indexOf("export const ALIAS_REDIRECTS");
const end = map.indexOf("\n];", start);
const aliases = start >= 0 && end > start ? map.slice(start, end) : "";

test("старые адреса аттестаций и «что нового» перенаправляются", () => {
  // /attestations — живая страница; /help знает только faq|news, поэтому
  // ?tab=attestations открывал FAQ.
  assert.match(aliases, /source: "\/certifications"[^}]*destination: "\/attestations"/);
  assert.match(aliases, /source: "\/whats-new"[^}]*destination: "\/help\?tab=news"/);
  assert.match(config, /return nextConfigRedirects\(\)/);
});

test("живая страница /changelog не перекрыта редиректом", () => {
  // У /changelog есть своя страница (src/app/changelog/page.tsx), на неё ведут
  // меню и ссылки about/history/status; редирект на /help?tab=news был лишним.
  assert.doesNotMatch(map, /source: "\/changelog"/);
  assert.doesNotMatch(config, /source: "\/changelog"/);
});

test("редиректы объявлены в одном месте и не дублируются", () => {
  const sources = [...aliases.matchAll(/source: "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(sources.length > 0, "реестр ALIAS_REDIRECTS не найден");
  const unique = new Set(sources);
  assert.equal(unique.size, sources.length, "один и тот же source объявлен дважды");
  // В next.config.ts редиректов быть не должно — только headers (source: "/(.*)").
  assert.doesNotMatch(config, /destination:\s*"\//, "редирект объявлен прямо в next.config.ts");
});
