# QA-CATALOG-DEDUPE — живая проверка прода: скрыты ли legacy-дубли карточек каталога после деплоя pack-317

**Дата:** 24.12.2026, 19:03 RTZ (UTC+10:00), вечер, волна 44 (pack-322)
**Прод:** https://medbiohim.vercel.app — заголовок `X-Medbiohim-Build` в ответах `/api/v1/auth/me`, `/api/v1/tests`, `/api/v1/tests/<id>`, `/api/v1/tests/attempts`: `59381649182fd43427cde382407e0283e874d083` (коммит `59381649` — тот же, что в брифе).
**Кто вошёл:** `ryazansevegor@hotmail.com` (`full_name: Admin`, `roles: ["admin"]`, группа «МБХ 201», `user.id: 56c7e1a7-4e6c-4824-af7f-7128d90716d4`). Вход через `browser_vault` (handle `vault_f7eebf7dadbf`, `filled_fields: 2`; пароль вручную не вводился и в отчёт не попадает), кнопка «Войти с паролем» → редирект на `/`.
**Метод:** только браузер (`browser_exec` + `fetch(..., {credentials:'include'})` на странице прода) и `browser_vault`. Только GET-запросы: на вопросы не отвечали, попытки не начинали, тесты не завершали, ничего не создавали.
**Скриншоты:** `C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/pack-322/` (`shot-catalog-z4.png`, `shot-catalog-z10.png`, `shot-catalog-kinetics.png`, `shot-bank-l4-42.png`, `shot-smoke-home.png`, `shot-smoke-catalog.png`; сводка API — `catalog-summary.json`).

## Таблица шагов

| шаг | статус | доказательство |
|---|---|---|
| 1. Вход через vault | ok | `browser_vault(action=list)` → handle `vault_f7eebf7dadbf` (`medbiohim.vercel.app`, login, `ryazansevegor@hotmail.com`); `fill` → `filled_fields: 2`; клик «Войти с паролем» → `https://medbiohim.vercel.app/`; `GET /api/v1/auth/me` → 200, `email: ryazansevegor@hotmail.com`, `full_name: Admin`, `roles: ["admin"]`, группа «МБХ 201». |
| 2а. Выгрузка каталога через API | ok | `GET /api/v1/tests?limit=500&offset=0` → 200; `total: 248`, `limit: 500`, `offset: 0`, `has_more: false`, `truncated: false`, `items.length: 248` (одна страница забрала весь каталог). `X-Medbiohim-Build: 59381649182fd43427cde382407e0283e874d083`. |
| 2б. Подсчёт одинаковых `title` в API | ok | 248 `items`, 224 уникальных `title`, **24 группы** с одинаковым `title` (все по 2 карточки): 23 пары `chem-archive:<X>` ↔ `portal_mc_test:chem-archive-<X>` + пара «Химическая кинетика». С `duplicate_of` — **29** карточек (скрыты), видимых — **219**. **Все 23 legacy-карточки `chem-archive:*` имеют заполненный `duplicate_of`** (`legacyVisible: 0`). Видимых групп с одинаковым `title` (обе карточки без `duplicate_of`) — **0**. |
| 2в. Каталог глазами студента | ok | `https://medbiohim.vercel.app/tests` → вкладка «Органическая химия · 52» (в pack-319 было 54 — ровно на 2 меньше), раздел «Банки вопросов — 52 банка, 1312 вопросов»: **52 карточки, 52 уникальных заголовка, дублей нет**. «Архив заданий · Занятие 4. Кислотные и основные свойства» — **одна** карточка, «42 вопр.»; «Архив заданий · Занятие 10. Галогенпроизводные» — **одна** карточка, «8 вопр.»; «Химическая кинетика» — **одна** карточка, «5 вопр.». В HTML каталога id новых карточек (`aac86ed3…`, `f8f3e197…`, `6b267a67…`) встречаются по 3 раза (preparation/bank-ссылки), id старых (`d7071c26…`, `cf469659…`, `05856f7f…`) — **0 вхождений**. Скриншоты: `shot-catalog-z4.png`, `shot-catalog-z10.png`, `shot-catalog-kinetics.png`. На каждой из этих карточек подпись «тот же банк: …» — штатный индикатор скрытого близнеца. |
| 3. Новая карточка не потерялась | ok | `GET /api/v1/tests/aac86ed3-7fc2-4004-930d-a44b4955b57b` → 200, `title: «Архив заданий · Занятие 4. Кислотные и основные свойства»`, `source_key: portal_mc_test:chem-archive-l4`, **`questions.length: 42`**, `duplicate_of: null`. Страница `https://medbiohim.vercel.app/tests/bank/aac86ed3-7fc2-4004-930d-a44b4955b57b` открывается, показывает «42 вопросов» (`shot-bank-l4-42.png`). Старого `d7071c26-9278-4234-b753-ea4c96bebf15` в каталоге нет (0 вхождений в HTML); API `GET /api/v1/tests/d7071c26-…` → 200, 32 вопроса, `duplicate_of: aac86ed3-7fc2-4004-930d-a44b4955b57b`. |
| 4. Смоук 3 страниц | ok (с примечанием) | `/` → `title: «Медбиохим — образовательная платформа»`, 3–3,5 тыс. символов, «Привет, Admin», ошибок консоли 0, неуспешных запросов 0, строк «Не удалось загрузить»/«Требуется авторизация»/«Что-то пошло не так» нет. `/tests` → `title: «Тесты и тренажёры — Медбиохим»`, каталог отрисовался, ошибок консоли 0, неуспешных запросов 0. `/tests/bank/aac86ed3-…` → `title: «Банк тестов»`, 30,5 тыс. символов, 42 вопросов, неуспешных запросов 0, весь `fetch`-лог 200; **в консоли один воспроизводимый `console.error: [route:tests/bank] NOT_FOUND Материал не найден`** (перехвачен на 2 из 2 загрузок; при этом на экране текст ошибки не появлялся, все запросы 200, банк отрисован полностью). Прочих красных ошибок нет. Скриншоты: `shot-smoke-home.png`, `shot-smoke-catalog.png`, `shot-bank-l4-42.png`. |
| 5. Отчёт | ok | этот файл |

## Найденные группы одинаковых `title` (по `GET /api/v1/tests?limit=500&offset=0`)

Всего 24 группы по 2 карточки. Во всех 24 группах ровно одна карточка видима (вторая помечена `duplicate_of`):

| title | скрытая карточка (`id`, `source_key`, вопр., `duplicate_of`) | видимая карточка (`id`, `source_key`, вопр.) |
|---|---|---|
| Химическая кинетика | `05856f7f-e530-45bd-be0d-20f9d87c4677`, `portal_mc_test:orgchem-chem-kinetics`, 5, → `6b267a67-…` | `6b267a67-ff9b-42da-bb02-f84c95a02474`, `spaceweb:orgchem-chem-kinetics`, 5 |
| Архив заданий · Занятие 1. Классификация, номенклатура и изомерия | `5b49b297-87ba-41bc-9e11-a6ad8f29729a`, `chem-archive:l1`, 67, → `0ad65f31-…` | `0ad65f31-8898-49ba-bd98-8132e2797e7b`, `portal_mc_test:chem-archive-l1`, 68 |
| Архив заданий · Занятие 10. Галогенпроизводные | `cf469659-4570-4af8-92ff-216ce0975cdc`, `chem-archive:l10`, 8, → `f8f3e197-…` | `f8f3e197-dacc-4e19-ae7e-0cb0779c550b`, `portal_mc_test:chem-archive-l10`, 8 |
| Архив заданий · Занятие 11. Спирты, фенолы, простые эфиры | `e8b03ce0-ddcb-4148-be9b-b8d8a92df3f5`, `chem-archive:l11`, 19, → `8bf1a849-…` | `8bf1a849-0f79-40ce-97fa-e58b3bc86c5f`, `portal_mc_test:chem-archive-l11`, 19 |
| Архив заданий · Занятие 14. Альдегиды и кетоны | `80d02fd1-c50d-47c3-a352-8cbe86b3517a`, `chem-archive:l14`, 44, → `4194ee7b-…` | `4194ee7b-9d10-44df-bf03-aff72d72291a`, `portal_mc_test:chem-archive-l14`, 46 |
| Архив заданий · Занятие 15. Карбоновые кислоты и их производные | `1fe7559b-e8ea-4401-b6bd-693806a9d94d`, `chem-archive:l15`, 42, → `a6334f61-…` | `a6334f61-6450-470b-942d-70c4be9fc872`, `portal_mc_test:chem-archive-l15`, 42 |
| Архив заданий · Занятие 2. Пространственная изомерия | `09b6a460-7b90-4f7e-b825-afbb7ee37a2b`, `chem-archive:l2`, 36, → `30c88403-…` | `30c88403-392e-46bd-a1f6-807fe14aa73d`, `portal_mc_test:chem-archive-l2`, 36 |
| Архив заданий · Занятие 3. Химическая связь и электронные эффекты | `e747ba6c-af78-4bc6-bc92-8524e87b0e5a`, `chem-archive:l3`, 27, → `aad8ec4a-…` | `aad8ec4a-aed3-409c-aa34-64f5957a1cb7`, `portal_mc_test:chem-archive-l3`, 27 |
| Архив заданий · Занятие 4. Кислотные и основные свойства | `d7071c26-9278-4234-b753-ea4c96bebf15`, `chem-archive:l4`, 32, → `aac86ed3-…` | `aac86ed3-7fc2-4004-930d-a44b4955b57b`, `portal_mc_test:chem-archive-l4`, 42 |
| Архив заданий · Занятие 6. Спектральные методы | `73fad202-1d2a-4c6e-a406-fc4fd47cb526`, `chem-archive:l6`, 46, → `32eb85a0-…` | `32eb85a0-566e-45ef-8103-2fb134bc2d21`, `portal_mc_test:chem-archive-l6`, 47 |
| Архив заданий · Занятие 7. Углеводороды | `5ced054f-394c-40c2-a6a0-a500bda93be5`, `chem-archive:l7`, 29, → `e513c610-…` | `e513c610-270b-4d36-9be9-547c197451eb`, `portal_mc_test:chem-archive-l7`, 30 |
| Архив заданий · Занятие 8. Арены | `39393303-0bda-458f-8a7d-a734ddfc77c6`, `chem-archive:l8`, 18, → `6d0e1125-…` | `6d0e1125-e6db-4ca7-ac64-25d26308ec2a`, `portal_mc_test:chem-archive-l8`, 23 |
| Архив заданий · Алкалоиды | `1f7ee8a7-7796-4f10-bf3f-da7eee6678b2`, `chem-archive:t-alkaloidy`, 16, → `47e50eae-…` | `47e50eae-5fba-4744-9303-d8f01b050020`, `portal_mc_test:chem-archive-t-alkaloidy`, 17 |
| Архив заданий · Амины и азокрасители | `35497f1c-f440-48e9-bbfd-442c9c69a812`, `chem-archive:t-aminy-i-azokrasiteli`, 62, → `a059a6a0-…` | `a059a6a0-eae7-4bf5-8889-de3cc67f073b`, `portal_mc_test:chem-archive-t-aminy-i-azokrasiteli`, 61 |
| Архив заданий · Дикарбоновые кислоты | `e412d50a-b83b-4f86-99d3-a6739d273a2c`, `chem-archive:t-dikarbonovye-kisloty`, 9, → `9004e3b1-…` | `9004e3b1-431d-4229-8257-4e5c60d4db12`, `portal_mc_test:chem-archive-t-dikarbonovye-kisloty`, 9 |
| Архив заданий · Гетероциклы | `1532ac63-1ee9-456a-8c27-c6bb48101630`, `chem-archive:t-geterotsikly`, 23, → `03847cdc-…` | `03847cdc-f423-41e3-85ef-4664d36c8c26`, `portal_mc_test:chem-archive-t-geterotsikly`, 25 |
| Архив заданий · Качественные реакции | `4e44548d-2b10-4bbc-b4fa-e1608804b0b2`, `chem-archive:t-kachestvennye-reaktsii`, 7, → `1c2c05e3-…` | `1c2c05e3-0f99-41a1-a8a0-531d430d9f38`, `portal_mc_test:chem-archive-t-kachestvennye-reaktsii`, 7 |
| Архив заданий · Липиды | `06f2d474-614b-4ffd-82ee-dc654ec50c13`, `chem-archive:t-lipidy`, 20, → `91945bb0-…` | `91945bb0-3e27-434c-8877-0ff1d0fa4784`, `portal_mc_test:chem-archive-t-lipidy`, 20 |
| Архив заданий · Нуклеиновые кислоты и нуклеотиды | `0640fa39-6beb-421c-93e1-f4aa36a4ff06`, `chem-archive:t-nukleinovye-kisloty-i-nukleotidy`, 29, → `e206072c-…` | `e206072c-564a-4b71-841e-c30ae59446fb`, `portal_mc_test:chem-archive-t-nukleinovye-kisloty-i-nukleotidy`, 29 |
| Архив заданий · Прочие разделы | `ebba0531-9231-4e6e-b777-364fa224296a`, `chem-archive:t-prochie-razdely`, 28, → `17f8175f-…` | `17f8175f-20ca-4872-921d-b48a537bbf63`, `portal_mc_test:chem-archive-t-prochie-razdely`, 28 |
| Архив заданий · Синтез лекарственных веществ | `3e0c05d6-54f8-47c1-b64e-2bc273b93e9e`, `chem-archive:t-sintez-lekarstvennyh-veschestv`, 16, → `421bdde6-…` | `421bdde6-93ba-4205-b3b8-1fccb6b124ce`, `portal_mc_test:chem-archive-t-sintez-lekarstvennyh-veschestv`, 16 |
| Архив заданий · Стероиды | `54eec9f9-5345-4386-902f-f89ca091bb4d`, `chem-archive:t-steroidy`, 27, → `6da705e0-…` | `6da705e0-9eee-4046-b96c-0bedd5932b16`, `portal_mc_test:chem-archive-t-steroidy`, 27 |
| Архив заданий · Терпены и терпеноиды | `99120b0c-9f05-4097-8e41-dbef376c74fa`, `chem-archive:t-terpeny-i-terpenoidy`, 21, → `23a12e40-…` | `23a12e40-2413-4f24-b0d8-ab340af9b443`, `portal_mc_test:chem-archive-t-terpeny-i-terpenoidy`, 21 |
| Архив заданий · Углеводы | `595963a9-b11d-4fcb-945a-4ebc6dd0a8f8`, `chem-archive:t-uglevody`, 15, → `25ebdc26-…` | `25ebdc26-445d-480e-b6a7-d6276ec09759`, `portal_mc_test:chem-archive-t-uglevody`, 15 |

Правило `legacyChemArchiveTwins()` сработало на всех 23 парах `chem-archive:<X>` → скрыта именно legacy-карточка (30.11), видимой осталась `portal_mc_test:chem-archive-<X>` (15.12). Пара «Химическая кинетика» скрыта правилом ≥90% (пересечение 5 из 5): видима `spaceweb:orgchem-chem-kinetics`, скрыта `portal_mc_test:orgchem-chem-kinetics`.

## Расхождение с ожиданием брифа

- Бриф ожидал «максимум одна группа — „Химическая кинетика“» видимой; по факту видимых групп с одинаковым `title` нет вовсе — «Химическая кинетика» тоже закрыта (`05856f7f-…` → `duplicate_of: 6b267a67-…`), на экране одна карточка «5 вопр.».
- В pack-319 было 27 скрытых карточек (`duplicate_of`) и 221 видимая; сейчас 29 скрытых и 219 видимых — добавились ровно старые `chem-archive:l4` (32 вопр.) и `chem-archive:l10` (8 вопр.). Счётчик «Органическая химия» в каталоге: 54 → 52.
- Изменение `catalog-dedupe.ts` из рабочего дерева на проде теперь есть: все legacy-пары скрыты.

## Наблюдение (не блокер)

На странице `/tests/bank/<id>` в консоли браузера воспроизводимо (2 из 2 загрузок) пишется `console.error: [route:tests/bank] NOT_FOUND Материал не найден` — компонент банка логирует это в `useEffect` (см. чанк `app/tests/bank/[id]/page-*.js`), хотя все запросы отвечают 200 (`/api/v1/tests/aac86ed3-…?view=bank&group_id=…` → 200, `/bank-progress` → 200), текст ошибки на экране не появляется, банк отрисовывается полностью (42 вопросов). На главной и `/tests` ошибок консоли нет. Похоже на ложное срабатывание error-state на первом рендере.

## Следы

**Пусто.** Ни одной новой попытки/сессии не создано: все запросы к прод-API — GET (`/api/v1/auth/me`, `/api/v1/tests?limit=500&offset=0`, `/api/v1/tests/aac86ed3-…`, `/api/v1/tests/d7071c26-…`, `/api/v1/tests/aac86ed3-…/bank-progress`, `/api/v1/tests/attempts`). `GET /api/v1/tests/attempts` → 200, 10 записей, последняя `started_at: 2026-12-23T11:07:33Z` (`fd4055e9-6785-4996-b2dc-146871ac1454`, «МЕТОДЫ ИДЕНТИФИКАЦИИ ОРГАНИЧЕСКИХ СОЕДИНЕНИЙ — тесты (сборник, chem3)», `in_progress`), следующая — `2026-12-23T11:00:21Z`, остальные — 12.12 и 01.12: всё старше сегодняшней проверки. Кнопки «Открыть», «Подготовка», «Вопросы», «Проверить» не нажимались; в каталоге только фильтр/раскрытие раздела и прокрутка, на странице банка — только чтение.

## Вывод

После деплоя `59381649` legacy-дубли карточек каталога скрыты: из 24 пар с одинаковым `title` в API видимой осталась ровно одна карточка в каждой паре (219 видимых из 248, все 23 `chem-archive:*` помечены `duplicate_of`, видимых групп с одинаковым названием — 0). На экране студента «Архив заданий · Занятие 4…» (42 вопр.), «Архив заданий · Занятие 10…» (8 вопр.) и «Химическая кинетика» (5 вопр.) показаны по одной карточке, тест `aac86ed3-7fc2-4004-930d-a44b4955b57b` с 42 вопросами на месте, старый `d7071c26-…` из каталога исчез.
