/**
 * Мобильные перепроверки B-187/B-201/B-228/B-232: сами правки есть, но живого
 * замера 390×844 не было. Этот тест не заменяет замер — он держит найденные
 * причины, чтобы они не откатились молча:
 *  - админ-nav больше не одна горизонтальная лента (`overflow-x-auto`), а
 *    группы с переносом строк (B-187);
 *  - корни «Аттестаций» и SRS получили `page-above-nav` — дно контента
 *    прокручивается выше фиксированного меню (B-228/B-232);
 *  - поля «Предмет»/«Дата экзамена» и textarea ассистента сжимаются
 *    (`min-w-0`/`max-w-full`), а не вылезают за 382 px (B-201).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("B-187: меню админки переносится по строкам, а не скроллится лентой", async () => {
  const nav = await read("src/components/admin/AdminNav.tsx");
  assert.match(nav, /flex-wrap/);
  assert.doesNotMatch(nav, /overflow-x-auto/);
});

test("B-228/B-232: корни «Аттестаций» и SRS резервируют место под нижнее меню", async () => {
  assert.match(await read("src/components/attestations/AttestationRunner.tsx"), /page-above-nav/);
  assert.match(await read("src/components/cards/SrsReview.tsx"), /page-above-nav/);
});

test("B-201: поля агента и ассистента сжимаются по ширине экрана", async () => {
  const agent = await read("src/components/study/ExamAgent.tsx");
  assert.match(agent, /min-w-0 max-w-full/);
  assert.match(agent, /w-full max-w-full min-w-0/);
  const assistant = await read("src/components/study/StudyAssistant.tsx");
  assert.match(assistant, /min-w-0/);
});
