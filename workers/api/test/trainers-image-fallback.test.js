/**
 * Исправление 404 на изображениях препаратов (Пак 1, стр.6).
 *
 * 8 из 241 опубликованных карточек отдавали 404 на `/feed/:id/image`
 * (проверено на проде 2026-12-16):
 *   - 5 админских бонус-карточек: `preparation.imageUrl` — абсолютный URL
 *     `https://medbiohim.vercel.app/library/...`, маршрут понимал только
 *     относительный `imageStatic`;
 *   - 3 электронограммы с `has_clean_image: true`: подписанного файла нет ни в
 *     Drive, ни в Blob, а чистый скан лежит на статике сайта.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  cleanImageFallback,
  libraryAssetPath,
  staticImageRedirect,
} from "../src/routes/trainers/image-fallback.ts";

const ORIGIN = "https://medbiohim.vercel.app";

test("imageStatic: относительный /library/... даёт URL на origin сайта", () => {
  const prep = { imageStatic: "/library/lectures/gistologiya/preparaty-bonus/ct-blood-smear/shot-01.jpg" };
  assert.equal(
    staticImageRedirect(prep, ORIGIN),
    "https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/ct-blood-smear/shot-01.jpg",
  );
});

test("imageUrl: абсолютный URL на статику сайта больше не уезжает в Blob", () => {
  // Реальная карточка feed-admin-31151baf0a79 из БД.
  const prep = {
    name: "Мерцательный эпителий (трахея)",
    imageUrl: "https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-ciliated-trachea/shot-01.jpg",
  };
  assert.equal(
    staticImageRedirect(prep, ORIGIN),
    prep.imageUrl,
  );
  // Работает и когда APP_ORIGIN другого хоста — путь всё равно на статике.
  assert.equal(staticImageRedirect(prep, "https://layero.example"), prep.imageUrl);
});

test("посторонний URL не становится open redirect", () => {
  assert.equal(libraryAssetPath("https://evil.example/library/x.jpg", ORIGIN), null);
  assert.equal(libraryAssetPath("http://medbiohim.vercel.app/library/x.jpg", ORIGIN), null);
  assert.equal(libraryAssetPath("https://medbiohim.vercel.app/other/x.jpg", ORIGIN), null);
  assert.equal(libraryAssetPath("javascript:alert(1)", ORIGIN), null);
  assert.equal(staticImageRedirect({ imageUrl: "https://evil.example/library/x.jpg" }, ORIGIN), null);
});

test("запасной чистый скан для электронограмм с has_clean_image", () => {
  const prep = {
    imagePath: "electronograms/images/fagocitoz-nejtrofilnym-lejkocitom-krovi.png",
    imageCleanUrl: "https://medbiohim.vercel.app/library/lectures/gistologiya/elektronogrammy/08-fagocitoz-neytrofil.png",
    has_clean_image: true,
  };
  assert.equal(cleanImageFallback(prep, ORIGIN), prep.imageCleanUrl);
  assert.equal(cleanImageFallback({ ...prep, has_clean_image: false }, ORIGIN), null);
  assert.equal(cleanImageFallback({ ...prep, imageCleanUrl: "not-a-url" }, ORIGIN), null);
});

test("маршрут изображения использует оба исправления", async () => {
  const route = await readFile(new URL("../src/routes/trainers/03-image.ts", import.meta.url), "utf8");
  assert.match(route, /staticImageRedirect\(prep, siteOrigin\)/);
  assert.match(route, /cleanImageFallback\(prep, siteOrigin\)/);
  // Оба выхода на статику — redirect, а не 404.
  assert.ok((route.match(/cleanImageFallback\(prep, siteOrigin\)/g) || []).length >= 2);
});
