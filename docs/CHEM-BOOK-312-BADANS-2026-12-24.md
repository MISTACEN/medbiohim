# CHEM-BOOK-312-BADANS (pack-305, волна 39, 24.12.2026)

Найдено pack-303: в банке книги 3.12 ответы двух вопросов не соответствуют вопросу (оба `answer_source: book2-vision-page`, ключ книги перевёрнут относительно текстовых вариантов).

| id (seeds `mc-chem-book-3-12.json`) | source_key в прод-БД | было | стало | почему |
|---|---|---|---|---|
| 42 | `portal_mc:chem-book-3-12:42` | `изониазид`, correct 1 | **`никотинамид`**, correct 0 | вопрос «Противопеллагрическому витамину (витамин PP) соответствует структура…»; витамин PP = никотинамид (амид никотиновой кислоты, входит в НАД/НАДФ) — лекция курса `lectures-chem-organic.json` (раздел «Шестичленные гетероциклы»: «никотинамид (амид никотиновой кислоты, витамин PP)»); изониазид — противотуберкулёзный препарат (гидразид изоникотиновой кислоты) |
| 47 | `portal_mc:chem-book-3-12:47` | `этанол`, correct 2 | **`урацил`**, correct 0 | вопрос «Лактим-лактамная и кето-енольная таутомерия характерны для соединения…»; урацил — пиримидиновое основание с лактам-лактим-таутомерией; этанол не таутомерен |

- Ключ `otvety.md:462,464` (42→2, 47→3) относится к нумерации вариантов-картинок скана (`img/m1-p102-t42.png`), а в банке варианты текстовые из другого набора — порядок не совпадает.
- Близнецы в `seeds/content/portals/mc-chemistry-organic-part2-geterocikly.json` (`chemistry-or-42`, `chemistry-or-47`) исправлены тем же изменением (в прод-БД строк `portal_mc:chemistry-or-*` нет).
- Seeds: `mc-chem-book-3-12.json` — 42/47 `answer`, `correct`, `answer_source` с пометкой fix; JSON валиден, 35 вопросов.
- **SQL применён координатором:** `database/migrations/20261224draft_chem_book312_fix_42_47.sql` (rollback→commit): PREFLIGHT 2 строки (`изониазид`/`этанол`), UPDATE 2×rowCount 1, POSTFLIGHT — `answer` = `никотинамид`/`урацил`, `n_correct = 1`, `correct_label` совпала. Проверка отдельным SELECT: прод-БД `42 → никотинамид` (correct=никотинамид), `47 → урацил` (correct=урацил).
- Индекс знаний пересобран (`chemistry/portal-2.json`, `manifest.json`), `knowledge_shards` переимпортированы в прод (42 строки).
- Гейты: `test/portal-content.test.mjs` + `test/chem-source-coverage.test.mjs` 16/16, `tools/knowledge/__tests__/idempotent.test.mjs` 3/3, pglast 6 statements.
