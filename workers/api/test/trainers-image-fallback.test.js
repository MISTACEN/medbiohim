/**
 * Статические снимки препаратов (`/library/...`).
 *
 * Исторически карточки хранили путь `/library/...` или полный URL на статику
 * сайта. Теперь медиа-контракт (docs/architecture/STATIC-FREE-PLAN-2026-12-19.md §2)
 * требует ключ бакета `library/...` и базу из env воркера
 * (`MEDIA_BASE_URL` → `APP_ORIGIN`); зашитого хоста автора в коде нет.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  cleanImageFallback,
  libraryAssetKey,
  mediaBaseFromEnv,
  staticImageRedirect,
} from "../src/routes/trainers/image-fallback.ts";

const BASE = "https://project.supabase.co/storage/v1/object/public/content-mirror";
const SITE = "https://medbiohim.vercel.app";

test("imageStatic: путь /library/... даёт ключ бакета и URL на MEDIA_BASE_URL", () => {
  const prep = { imageStatic: "/library/lectures/gistologiya/preparaty-bonus/ct-blood-smear/shot-01.jpg" };
  assert.equal(
    libraryAssetKey(prep.imageStatic),
    "library/lectures/gistologiya/preparaty-bonus/ct-blood-smear/shot-01.jpg",
  );
  assert.equal(
    staticImageRedirect(prep, BASE),
    `${BASE}/library/lectures/gistologiya/preparaty-bonus/ct-blood-smear/shot-01.jpg`,
  );
});

test("imageUrl: абсолютный URL переносится на базу медиа, а не на хост из данных", () => {
  const prep = {
    name: "Мерцательный эпителий (трахея)",
    imageUrl: "https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-ciliated-trachea/shot-01.jpg",
  };
  assert.equal(
    staticImageRedirect(prep, BASE),
    `${BASE}/library/lectures/gistologiya/preparaty-bonus/epithelium-ciliated-trachea/shot-01.jpg`,
  );
  // Другой хост в env — редирект всё равно на свою базу.
  assert.equal(
    staticImageRedirect(prep, "https://layero.example"),
    "https://layero.example/library/lectures/gistologiya/preparaty-bonus/epithelium-ciliated-trachea/shot-01.jpg",
  );
});

test("без базы (MEDIA_BASE_URL и APP_ORIGIN пусты) функции возвращают null", () => {
  const prep = { imageStatic: "/library/lectures/x.jpg", imageUrl: "https://medbiohim.vercel.app/library/y.jpg" };
  assert.equal(staticImageRedirect(prep, ""), null);
  assert.equal(staticImageRedirect(prep, undefined), null);
  assert.equal(cleanImageFallback({ imageCleanUrl: "/library/z.jpg", has_clean_image: true }, ""), null);
  assert.equal(mediaBaseFromEnv({}), "");
  assert.equal(mediaBaseFromEnv(null), "");
});

test("база из env: MEDIA_BASE_URL приоритетнее APP_ORIGIN, хвостовой слэш снимается", () => {
  assert.equal(mediaBaseFromEnv({ MEDIA_BASE_URL: `${BASE}/`, APP_ORIGIN: SITE }), BASE);
  assert.equal(mediaBaseFromEnv({ APP_ORIGIN: `${SITE}/` }), SITE);
  assert.equal(mediaBaseFromEnv({ MEDIA_BASE_URL: "  ", APP_ORIGIN: SITE }), SITE);
  // APP_ORIGIN как запасная база даёт байт-в-байт прежний URL /library/...
  assert.equal(
    staticImageRedirect({ imageStatic: "/library/a.jpg" }, mediaBaseFromEnv({ APP_ORIGIN: SITE })),
    `${SITE}/library/a.jpg`,
  );
});

test("посторонние значения и traversal не проходят, чужой хост не open redirect", () => {
  assert.equal(libraryAssetKey("http://medbiohim.vercel.app/library/x.jpg"), null);
  assert.equal(libraryAssetKey("https://medbiohim.vercel.app/other/x.jpg"), null);
  assert.equal(libraryAssetKey("javascript:alert(1)"), null);
  assert.equal(libraryAssetKey("/library/../secret.jpg"), null);
  assert.equal(libraryAssetKey("library/../secret.jpg"), null);
  assert.equal(libraryAssetKey("library//x.jpg"), null);
  assert.equal(libraryAssetKey("/library/"), null);
  // Значение с чужого хоста не уводит редирект на чужой домен: только своя база.
  const foreign = staticImageRedirect({ imageUrl: "https://evil.example/library/x.jpg" }, BASE);
  assert.equal(foreign, `${BASE}/library/x.jpg`);
  assert.ok(!foreign.includes("evil.example"));
  assert.equal(libraryAssetKey("https://evil.example/other/x.jpg"), null);
});

test("запасной чистый скан для электронограмм с has_clean_image", () => {
  const prep = {
    imagePath: "electronograms/images/fagocitoz-nejtrofilnym-lejkocitom-krovi.png",
    imageCleanUrl: "https://medbiohim.vercel.app/library/lectures/gistologiya/elektronogrammy/08-fagocitoz-neytrofil.png",
    has_clean_image: true,
  };
  assert.equal(
    cleanImageFallback(prep, BASE),
    `${BASE}/library/lectures/gistologiya/elektronogrammy/08-fagocitoz-neytrofil.png`,
  );
  assert.equal(cleanImageFallback({ ...prep, has_clean_image: false }, BASE), null);
  assert.equal(cleanImageFallback({ ...prep, imageCleanUrl: "not-a-url" }, BASE), null);
});

test("маршрут изображения берёт базу из env, а в коде нет зашитого хоста автора", async () => {
  const route = await readFile(new URL("../src/routes/trainers/03-image.ts", import.meta.url), "utf8");
  const fallback = await readFile(new URL("../src/routes/trainers/image-fallback.ts", import.meta.url), "utf8");
  assert.match(route, /mediaBaseFromEnv\(c\.env\)/);
  assert.match(route, /staticImageRedirect\(prep, mediaBase\)/);
  assert.match(route, /cleanImageFallback\(prep, mediaBase\)/);
  // Оба выхода на статику — redirect, а не 404.
  assert.ok((route.match(/cleanImageFallback\(prep, mediaBase\)/g) || []).length >= 2);
  assert.doesNotMatch(route, /medbiohim\.vercel\.app/);
  assert.doesNotMatch(fallback, /medbiohim\.vercel\.app/);
  assert.match(fallback, /MEDIA_BASE_URL/);
});
