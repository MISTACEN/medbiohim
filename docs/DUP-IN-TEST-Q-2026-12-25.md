# DUP-IN-TEST-Q — одинаковые вопросы внутри одного опубликованного теста

**Дата:** 25.12.2026, волна 47 (pack-332, повторный запуск после 429 провайдера)
**Репозиторий:** `medbiohim-main`, ветка `main`
**Прод-БД:** только `SELECT` (pg-клиент из `package.json` репо, скрипты — вне репо, в `cache/scratch/pack-332/`; `DB_URL` и секреты в отчёт не печатаются)
**Итог:** **34 группы / 73 живые связи в группах / 39 «лишних» вхождений / 12 опубликованных тестов**; черновик SQL — `database/migrations/20261225draft_unlink_dup_in_test_questions.sql` (39 пар, **НЕ применён**).

## 1. Что и как считалось

Критерий «точного дубля вопроса внутри одного теста»:

```sql
md5(q.text_key), btrim(q.answer), q.media::text
```

среди живых вопросов (`q.is_published and q.archived_at is null`) в опубликованных тестах (`t.is_published and t.archived_at is null`), при `q.text_key is not null`. Связи берутся из `public.test_questions`; группа считается дублем, если в одном тесте ≥2 таких связей.

```sql
with g as (
  select t.id as test_id, md5(q.text_key) tk, btrim(q.answer) ans, q.media::text med, count(*) c,
         array_agg(q.id order by q.source_key) qids, array_agg(q.source_key order by q.source_key) sk
    from public.test_questions tq
    join public.tests t on t.id = tq.test_id
    join public.questions q on q.id = tq.question_id
   where t.is_published and t.archived_at is null
     and q.is_published and q.archived_at is null
     and q.text_key is not null
   group by t.id, md5(q.text_key), btrim(q.answer), q.media::text
  having count(*) > 1
)
select count(*)::int groups, sum(c)::int rows, sum(c - 1)::int extra, count(distinct test_id)::int tests from g;
-- 34 | 73 | 39 | 12
```

Проверено на прод-БД 25.12.2026: `public.test_questions` всего **15986**; после удаления 39 связей — **15947**.

**Важная оговорка про `text_key IS NULL`.** У 63 живых вопросов `text_key` пуст. Если группировать без фильтра `q.text_key is not null`, `md5(NULL) = NULL` склеивает **5 ложных групп (11 связей)**: это вопросы с **разным** текстом и одинаковым эталоном (например `portal_mc:chem-book-3-10:30` «…фенол, этанол» и `:33` «…бензойная кислота» с ответом `213`; `:39` пролин и `:40` триптофан с ответом `Пиррол`). Они дублями **не являются** и в SQL не входят. Именно с фильтром `text_key is not null` воспроизводятся числа брифа: 34 / 73 / 39 / 12.

**Правило «кого оставляем».** В каждой группе остаётся самый ранний вопрос: `ORDER BY q.created_at ASC, q.source_key ASC, q.id ASC`; удаляются остальные связи `(test_id, question_id)`. Это совпадает с «минимальным source_key» везде, кроме 4 пар `legacy_ticks` (там числовые `:34/:42/:45/:54` созданы 25.10.2026 01:51, а хеш-ключи — 01:53; оставляем более ранние числовые) и одной пары `phys_mcq` (там оба вопроса из одной загрузки, решает `source_key`).

## 2. Поправка живой QA (pack-333, docs/QA-DUP-LIVE-2026-12-25.md) — что подтвердилось, что уточняется

### 2.1. `d7982947…` «Оргхимия: 1.4. Кислотность и основность» — 5 одинаковых стемов, но точная группа из 4

В тесте действительно **5** вопросов с дословно одинаковым стемом «Укажите ряд соединений в порядке увеличения основности»:

| id | source_key | answer в БД | варианты (по БД) |
|---|---|---|---|
| `94844ec5-b269-493d-92de-365fc35143a5` | `dvgmu-2016-p1-1.4:28` | `312` | анилин / п-метоксианилин / п-нитроанилин |
| `d037789b-3e90-4dc1-98fb-aac61f5fa7ec` | `dvgmu-2016-p1-1.4:29` | `312` | этанол / этанамин / фенол |
| `b258398b-ca9e-412e-ad53-51b9d3114484` | `dvgmu-2016-p1-1.4:30` | `312` | анилин / диметиламин / дифениламин |
| `b34dd376-1520-499c-ae51-4e6f72a4e56e` | `dvgmu-2016-p1-1.4:31` | **`321`** | метанамин / анилин / этанол |
| `e70b9069-bc52-431a-9fb5-94b433721e12` | `dvgmu-2016-p1-1.4:32` | `312` | диметиловый эфир / этанол / фенол |

Вывод: по критерию `(text_key, answer, media)` точная группа — **4** вопроса (`:28, :29, :30, :32`), у всех эталон `312`; `:31` (`b34dd376…`) имеет эталон **`321`** — это отдельный вариант, он **не удаляется**. Живая QA видела у всех пяти `answer: ""` — это поле API банка пустое у MCQ (в БД эталон заполнен: `312/312/312/321/312`), поэтому критерий считаем по БД. Итог для SQL: из 5 стемов удаляются **3** лишних вхождения (`:29`, `:30`, `:32`), остаётся `:28`; `:31` остаётся как самостоятельный вопрос. Число 5 в брифе было про повторы стема, а не про точные дубли.

### 2.2. `b6d1e6b5…` «Гистология МБХ — препараты и электронограммы» — 32 группы по (text_key, answer), но 0 точных дублей по media

По `(md5(text_key), btrim(answer))` в тесте действительно **32 группы / 95 связей / 63 «лишних»** (Сосочки языка ×6, Дно желудка ×6, Околоушная железа ×5, Кровь мазок ×5, …) — это подтверждение замера QA. Но **точными дублями по (text_key, answer, media) они не являются**:

- у вопросов **разные файлы картинок** в `media` — например у 6 «Сосочки языка»: `library/histology/prep-8d009d3b479b1b.jpg`, `prep-4cad986dfd1dfe.jpg`, `prep-dfdb20854a57ca.jpg`, `prep-4ad8cd48b65c49.jpg`, `prep-602d9762f1af16.jpg`, `prep-8c1a09e5b11790.jpg`;
- проверены сами файлы в `public/library/histology/` — **md5 различается** у всех шести: `d2bdf0fe…`, `aea97753…`, `9f10b710…`, `c52569a1…`, `4d4ba43c…`, `a5672dd3…` (это разные изображения, а не копии одного файла под разными именами);
- дополнительно у 6 вопросов различается порядок вариантов в `options`, поэтому даже по `options` они не совпадают побайтово.

По критерию SQL — `(md5(text_key), btrim(answer), media::text)` — в `b6d1e6b5` **0 групп**, и в DELETE они не входят. Это отдельный класс «один и тот же ответ на разные фото» (32 группы / 63 лишних по `(text_key, answer)`); его нельзя чистить удалением связей без содержательного решения: каждый вопрос — про свою картинку. Кандидат на отдельную задачу (например, ограничить выборку по препарату/теме или пересмотреть саму колоду карточек).

## 3. Все 34 группы (73 связи, 39 к удалению, 12 тестов)

У всех 34 групп `q.media::text = '[]'` (картинок нет), поэтому колонка media везде `[]`. Ответы/ключи сокращены визуально; полные UUID — в таблице пар в §4 и в SQL.

| № | тест | × | текст (≤70) | эталон (≤40) | media | оставить (source_key, qid, order_index) | удалить (source_key, qid, order_index) |
|---|---|---|---|---|---|---|---|
| 1 | `d7982947…` «Оргхимия: 1.4. Кислотность и основность» | 4 | Укажите ряд соединений в порядке увеличения основности | 312 | [] | `dvgmu-2016-p1-1.4:28` `94844ec5…` (ord 27) | `dvgmu-2016-p1-1.4:29` `d037789b…` (ord 28); `dvgmu-2016-p1-1.4:30` `b258398b…` (ord 29); `dvgmu-2016-p1-1.4:32` `e70b9069…` (ord 31) |
| 2 | `b56cc441…` «Оргхимия: 3.5. Спирты. Фенолы. Простые эфиры» | 3 | Орто-, параориентантом в бензольном ядре является | -OH | [] | `dvgmu-2016-p1-3.5:66` `ccd46595…` (ord 65) | `dvgmu-2016-p1-3.5:68` `b6819acb…` (ord 67); `dvgmu-2016-p1-3.5:70` `7b4af576…` (ord 69) |
| 3 | `3099bcdb…` «Спирты. Фенолы. Простые эфиры — полный тест» | 3 | Какой заместитель является орто-, пара-ориентантом в бензольном ядре? | –OCH₃ | [] | `manual:chemistry-alcohols-phenols-ethers:q65` `c4c4f192…` (ord 60) | `manual:chemistry-alcohols-phenols-ethers:q67` `ea09175b…` (ord 62); `manual:chemistry-alcohols-phenols-ethers:q71` `1759372b…` (ord 66) |
| 4 | `3099bcdb…` «Спирты. Фенолы. Простые эфиры — полный тест» | 3 | Какой заместитель является орто-, пара-ориентантом в бензольном ядре? | –OH | [] | `manual:chemistry-alcohols-phenols-ethers:q66` `42fab547…` (ord 61) | `manual:chemistry-alcohols-phenols-ethers:q68` `e1864c66…` (ord 63); `manual:chemistry-alcohols-phenols-ethers:q70` `83f032ca…` (ord 65) |
| 5 | `35497f1c…` «Архив заданий · Амины и азокрасители» | 2 | Амин вторичный жирноароматический: | N-метиланилин | [] | `chem-archive:t-aminy-i-azokrasiteli:40` `43b540ca…` (ord 39) | `chem-archive:t-aminy-i-azokrasiteli:42` `6130a1a2…` (ord 41) |
| 6 | `6d0e1125…` «Архив заданий · Занятие 8. Арены» | 2 | Укажите ряд возрастания активности соединений в реакциях Sₑ: | 1 (нитробензол) < 2 (бензол) < 3 (фенол… | [] | `portal_mc:chem-archive-l8:II-140` `3ab79a4a…` (ord 4) | `portal_mc:chem-archive-l8:II-166` `accd91f4…` (ord 15) |
| 7 | `5955f3b2…` «Все тесты физиологии · мега-микс» | 2 | Распространение возбуждения от одной клетки к нескольким называ-ется … | дивергенцией | [] | `phys_mcq:f72362ae8412` `50df7b2b…` (ord 297) | `phys_mcq:4c76e79a3300` `68cbe527…` (ord 154) |
| 8 | `5955f3b2…` «Все тесты физиологии · мега-микс» | 2 | Поступление возбуждения от нескольких нейронов к одному называ-ется _… | конвергенцией | [] | `phys_mcq:21d85bf14d64` `01da2243…` (ord 298) | `phys_mcq:2dd47ec9678e` `9936af87…` (ord 155) |
| 9 | `69084157…` «Кислотность и основность органических соеди…» | 2 | р-Основание | CH3OCH3 | [] | `portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:12` `f370d779…` (ord 11) | `portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:8` `00b7ca51…` (ord 7) |
| 10 | `03b0082e…` «Оргхимия: 3.1. Алканы. Циклоалканы» | 2 | Циклобутан и бутен — это | межклассовые изомеры | [] | `dvgmu-2016-p1-1.1:50` `28ebe4f7…` (ord 33) | `methodichka:3.1:34` `1f92a973…` (ord 0) |
| 11 | `302d4d63…` «Оргхимия: 3.3. Моноядерные арены» | 2 | Укажите ряд возрастания активности соединений в реакциях S<sub>E</sub> | 231 | [] | `dvgmu-2016-p1-3.3:21` `459b7cb6…` (ord 20) | `dvgmu-2016-p1-3.3:22` `b9eb31dd…` (ord 21) |
| 12 | `302d4d63…` «Оргхимия: 3.3. Моноядерные арены» | 2 | Укажите ряд возрастания активности соединений в реакциях S<sub>E</sub> | 321 | [] | `dvgmu-2016-p1-3.3:23` `cb7a00ee…` (ord 22) | `dvgmu-2016-p1-3.3:24` `84af36c6…` (ord 23) |
| 13 | `b56cc441…` «Оргхимия: 3.5. Спирты. Фенолы. Простые эфиры» | 2 | Орто-, параориентантом в бензольном ядре является | -OCH₃ | [] | `dvgmu-2016-p1-3.5:67` `19b160c1…` (ord 66) | `dvgmu-2016-p1-3.5:71` `4e2cfa45…` (ord 70) |
| 14 | `b56cc441…` «Оргхимия: 3.5. Спирты. Фенолы. Простые эфиры» | 2 | Установите соответствие: Соединения → Реагенты для идентификации | J₂+NaOH\|FeCl₃ | [] | `dvgmu-2016-p1-3.5:47` `1ba57caa…` (ord 0) | `dvgmu-2016-p1-3.5:51` `0aa2e0a0…` (ord 0) |
| 15 | `0556a114…` «Оргхимия: 3.6. Амины» | 2 | Укажите последовательность возрастания основных свойств аминов | 312 | [] | `methodichka:3.6:33` `b8d1e64c…` (ord 0) | `methodichka:3.6:34` `ab69d05c…` (ord 0) |
| 16 | `0556a114…` «Оргхимия: 3.6. Амины» | 2 | Аналитический эффект взаимодействия аминоэтанола с азотистой кислотой… | азот | [] | `dvgmu-2016-p1-3.6:40` `382c79a5…` (ord 39) | `methodichka:3.6:40` `11155fe7…` (ord 0) |
| 17 | `376a562f…` «Оргхимия: 3.8. Альдегиды и кетоны» | 2 | Установите соответствие: Формула → Класс | Кетон\|Альдегид | [] | `dvgmu-2016-p1-3.8:61` `e3465a60…` (ord 0) | `dvgmu-2016-p1-3.8:63` `d164b793…` (ord 0) |
| 18 | `6d862f40…` «Паразитология — полный тест» | 2 | Где происходит выплод мокрецов (места обитания личинок)? | В озёрах, болотах, влажной лесной подст… | [] | `legacy_ticks:45` `262eb580…` (ord 93) | `legacy_ticks:2a3994e0c1fe` `0ef9c7bb…` (ord 57) |
| 19 | `6d862f40…` «Паразитология — полный тест» | 2 | Какая профилактика чумы проводится по эпидемическим показаниям? | Вакцинация | [] | `legacy_ticks:27` `639e9744…` (ord 51) | `legacy_ticks:ef86e9086564` `e34d0fb0…` (ord 235) |
| 20 | `6d862f40…` «Паразитология — полный тест» | 2 | Какая специфическая профилактика существует против жёлтой лихорадки? | Вакцинация | [] | `legacy_ticks:34` `20d54a89…` (ord 70) | `legacy_ticks:26bb2a9c46ad` `94237bb5…` (ord 49) |
| 21 | `6d862f40…` «Паразитология — полный тест» | 2 | Какая основная мера профилактики против гамазовых клещей? | Дератизация (уничтожение грызунов) и пр… | [] | `legacy_ticks:15` `5341c1b0…` (ord 25) | `legacy_ticks:3cfd91f0df8a` `1c8356e5…` (ord 82) |
| 22 | `6d862f40…` «Паразитология — полный тест» | 2 | Какая профилактика эффективна против слепней? | Защита от укусов (одежда, репелленты), … | [] | `legacy_ticks:49` `956de46f…` (ord 100) | `legacy_ticks:82639de091ec` `c0e28062…` (ord 157) |
| 23 | `6d862f40…` «Паразитология — полный тест» | 2 | Какая мера профилактики лейшманиозов направлена на разрыв трансмиссив… | Защита от укусов москитов (сетки, репел… | [] | `legacy_ticks:38` `f573dd39…` (ord 75) | `legacy_ticks:82d81e46737c` `4c329e08…` (ord 158) |
| 24 | `6d862f40…` «Паразитология — полный тест» | 2 | Где преимущественно распространён Dermacentor silvarum? | Лесостепная зона, речные долины, места … | [] | `legacy_ticks:11` `be8e1cfb…` (ord 15) | `legacy_ticks:592d35b11796` `cbed0591…` (ord 123) |
| 25 | `6d862f40…` «Паразитология — полный тест» | 2 | Какая мера профилактики онхоцеркоза направлена на уничтожение личинок… | Обработка рек ларвицидами | [] | `legacy_ticks:42` `87022f9c…` (ord 89) | `legacy_ticks:2c31e97542bf` `40b53a8c…` (ord 60) |
| 26 | `6d862f40…` «Паразитология — полный тест» | 2 | Какова основная мера общественной профилактики малярии? | Осушение или обработка водоёмов (уничто… | [] | `legacy_ticks:31` `a288d7e0…` (ord 65) | `legacy_ticks:5dc263c9328c` `ddf0f532…` (ord 127) |
| 27 | `6d862f40…` «Паразитология — полный тест» | 2 | Где встречаются краснотелковые клещи – переносчики лихорадки цуцугаму… | Приморский край | [] | `legacy_ticks:19` `38f45695…` (ord 31) | `legacy_ticks:3b818e16c559` `5b059dbc…` (ord 78) |
| 28 | `6d862f40…` «Паразитология — полный тест» | 2 | Какая профилактика наиболее эффективна против педикулёза? | Соблюдение личной гигиены, дезинсекция … | [] | `legacy_ticks:23` `867c1466…` (ord 41) | `legacy_ticks:b63ebb666af2` `b0ac6074…` (ord 204) |
| 29 | `6d862f40…` «Паразитология — полный тест» | 2 | Какая мера профилактики сонной болезни включает вырубку кустарников? | Уничтожение мест обитания мухи це-це | [] | `legacy_ticks:54` `77c2672f…` (ord 115) | `legacy_ticks:11b084e42ed5` `c6e5e2e1…` (ord 18) |
| 30 | `3099bcdb…` «Спирты. Фенолы. Простые эфиры — полный тест» | 2 | Установите соответствие. Класс: ароматический спирт. Формула представ… | Г. C₆H₅–CH₂OH | [] | `manual:chemistry-alcohols-phenols-ethers:q03` `d595cf4d…` (ord 2) | `manual:chemistry-alcohols-phenols-ethers:q15` `c6a7b32b…` (ord 12) |
| 31 | `3099bcdb…` «Спирты. Фенолы. Простые эфиры — полный тест» | 2 | Установите соответствие. Глицерин при дегидратации KHSO₄ даёт: | Пропеналь (акролеин) | [] | `manual:chemistry-alcohols-phenols-ethers:q43` `a56bf6a4…` (ord 39) | `manual:chemistry-alcohols-phenols-ethers:q55` `616e6343…` (ord 50) |
| 32 | `3099bcdb…` «Спирты. Фенолы. Простые эфиры — полный тест» | 2 | Установите соответствие. Реагент для идентификации глицерина: | Cu(OH)₂ | [] | `manual:chemistry-alcohols-phenols-ethers:q45` `c86952b5…` (ord 41) | `manual:chemistry-alcohols-phenols-ethers:q53` `1818a89b…` (ord 49) |
| 33 | `3099bcdb…` «Спирты. Фенолы. Простые эфиры — полный тест» | 2 | Установите соответствие. Реагент для идентификации фенола: | FeCl₃ | [] | `manual:chemistry-alcohols-phenols-ethers:q46` `3c7d2932…` (ord 42) | `manual:chemistry-alcohols-phenols-ethers:q50` `97d778c4…` (ord 46) |
| 34 | `3099bcdb…` «Спирты. Фенолы. Простые эфиры — полный тест» | 2 | Установите соответствие. Реагент для идентификации этанола: | I₂ + NaOH | [] | `manual:chemistry-alcohols-phenols-ethers:q47` `5fe492e8…` (ord 43) | `manual:chemistry-alcohols-phenols-ethers:q49` `3de0914e…` (ord 45) |

Итого: 34 группы; сумма `c` = 73; «лишних» = 73 − 34 = 39.

### Полный состав групп (73 связи)

| № | test_id | question_id | source_key | order_index | действие | test_key | × |
|---|---|---|---|---|---|---|---|
| 1 | `d7982947-8fe3-558c-bdf8-2f892ad8bd47` | `94844ec5-b269-493d-92de-365fc35143a5` | `dvgmu-2016-p1-1.4:28` | 27 | оставить | `local:t-orgchem-1.4` | 4 |
| 1 | `d7982947-8fe3-558c-bdf8-2f892ad8bd47` | `d037789b-3e90-4dc1-98fb-aac61f5fa7ec` | `dvgmu-2016-p1-1.4:29` | 28 | **удалить** | `local:t-orgchem-1.4` | 4 |
| 1 | `d7982947-8fe3-558c-bdf8-2f892ad8bd47` | `b258398b-ca9e-412e-ad53-51b9d3114484` | `dvgmu-2016-p1-1.4:30` | 29 | **удалить** | `local:t-orgchem-1.4` | 4 |
| 1 | `d7982947-8fe3-558c-bdf8-2f892ad8bd47` | `e70b9069-bc52-431a-9fb5-94b433721e12` | `dvgmu-2016-p1-1.4:32` | 31 | **удалить** | `local:t-orgchem-1.4` | 4 |
| 2 | `b56cc441-ec2b-581a-928b-c81e3ada0ff9` | `ccd46595-e456-4420-b199-4e249e1ade78` | `dvgmu-2016-p1-3.5:66` | 65 | оставить | `local:t-orgchem-3.5` | 3 |
| 2 | `b56cc441-ec2b-581a-928b-c81e3ada0ff9` | `b6819acb-f56f-4b68-8479-ba4b07e3e968` | `dvgmu-2016-p1-3.5:68` | 67 | **удалить** | `local:t-orgchem-3.5` | 3 |
| 2 | `b56cc441-ec2b-581a-928b-c81e3ada0ff9` | `7b4af576-ff57-4b7c-b58c-3596919e2a95` | `dvgmu-2016-p1-3.5:70` | 69 | **удалить** | `local:t-orgchem-3.5` | 3 |
| 3 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `c4c4f192-d85e-4d90-acad-0d3239790bef` | `manual:chemistry-alcohols-phenols-ethers:q65` | 60 | оставить | `manual:chemistry-alcohols-phenols-ethers:full-80` | 3 |
| 3 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `ea09175b-4da1-4dc9-ad68-9347379e8ea8` | `manual:chemistry-alcohols-phenols-ethers:q67` | 62 | **удалить** | `manual:chemistry-alcohols-phenols-ethers:full-80` | 3 |
| 3 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `1759372b-0bfe-422b-bca4-7afde6a31463` | `manual:chemistry-alcohols-phenols-ethers:q71` | 66 | **удалить** | `manual:chemistry-alcohols-phenols-ethers:full-80` | 3 |
| 4 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `42fab547-f0e9-4248-9846-d8b479b775d8` | `manual:chemistry-alcohols-phenols-ethers:q66` | 61 | оставить | `manual:chemistry-alcohols-phenols-ethers:full-80` | 3 |
| 4 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `e1864c66-77b8-4e52-af6a-9846e1d10eb5` | `manual:chemistry-alcohols-phenols-ethers:q68` | 63 | **удалить** | `manual:chemistry-alcohols-phenols-ethers:full-80` | 3 |
| 4 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `83f032ca-15a3-4516-a64b-29ad38b6c3e8` | `manual:chemistry-alcohols-phenols-ethers:q70` | 65 | **удалить** | `manual:chemistry-alcohols-phenols-ethers:full-80` | 3 |
| 5 | `35497f1c-f440-48e9-bbfd-442c9c69a812` | `43b540ca-e9e0-4159-885e-163a490a5e54` | `chem-archive:t-aminy-i-azokrasiteli:40` | 39 | оставить | `chem-archive:t-aminy-i-azokrasiteli` | 2 |
| 5 | `35497f1c-f440-48e9-bbfd-442c9c69a812` | `6130a1a2-c5b9-41e8-8d73-678e28b6929d` | `chem-archive:t-aminy-i-azokrasiteli:42` | 41 | **удалить** | `chem-archive:t-aminy-i-azokrasiteli` | 2 |
| 6 | `6d0e1125-e6db-4ca7-ac64-25d26308ec2a` | `3ab79a4a-4cdf-46ae-b92e-b826b52f0032` | `portal_mc:chem-archive-l8:II-140` | 4 | оставить | `portal_mc_test:chem-archive-l8` | 2 |
| 6 | `6d0e1125-e6db-4ca7-ac64-25d26308ec2a` | `accd91f4-7b28-4911-8850-0501ac83fd93` | `portal_mc:chem-archive-l8:II-166` | 15 | **удалить** | `portal_mc_test:chem-archive-l8` | 2 |
| 7 | `5955f3b2-df10-4878-bf48-68e54de13839` | `68cbe527-0558-46c8-9c33-f01e423203ca` | `phys_mcq:4c76e79a3300` | 154 | **удалить** | `phys_full:physiology` | 2 |
| 7 | `5955f3b2-df10-4878-bf48-68e54de13839` | `50df7b2b-664f-4b1f-8791-41cf78f532a5` | `phys_mcq:f72362ae8412` | 297 | оставить | `phys_full:physiology` | 2 |
| 8 | `5955f3b2-df10-4878-bf48-68e54de13839` | `01da2243-87f2-46ba-b4a4-28dffe20c9cc` | `phys_mcq:21d85bf14d64` | 298 | оставить | `phys_full:physiology` | 2 |
| 8 | `5955f3b2-df10-4878-bf48-68e54de13839` | `9936af87-cae2-4e1a-ae8a-6baf48c21d98` | `phys_mcq:2dd47ec9678e` | 155 | **удалить** | `phys_full:physiology` | 2 |
| 9 | `69084157-c97f-4244-b15f-79604be0ac44` | `f370d779-393d-41b1-ba3f-c2d675677254` | `portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:12` | 11 | оставить | `portal_mc_test:organic-part1-kislotnost-i-osnovnost-organiche` | 2 |
| 9 | `69084157-c97f-4244-b15f-79604be0ac44` | `00b7ca51-01e1-4f63-bbe6-706c2109e397` | `portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:8` | 7 | **удалить** | `portal_mc_test:organic-part1-kislotnost-i-osnovnost-organiche` | 2 |
| 10 | `03b0082e-1587-5245-ac3d-a15694d7649f` | `28ebe4f7-ed8c-4258-b143-4de2edd98f7b` | `dvgmu-2016-p1-1.1:50` | 33 | оставить | `local:t-orgchem-3.1` | 2 |
| 10 | `03b0082e-1587-5245-ac3d-a15694d7649f` | `1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb` | `methodichka:3.1:34` | 0 | **удалить** | `local:t-orgchem-3.1` | 2 |
| 11 | `302d4d63-99be-5415-ac22-799d29485d0a` | `459b7cb6-47f8-4c8d-b05d-a2a53eeb392b` | `dvgmu-2016-p1-3.3:21` | 20 | оставить | `local:t-orgchem-3.3` | 2 |
| 11 | `302d4d63-99be-5415-ac22-799d29485d0a` | `b9eb31dd-3f3e-49e2-a693-167b047cd697` | `dvgmu-2016-p1-3.3:22` | 21 | **удалить** | `local:t-orgchem-3.3` | 2 |
| 12 | `302d4d63-99be-5415-ac22-799d29485d0a` | `cb7a00ee-9b28-4a66-b9ba-488fb3e831b7` | `dvgmu-2016-p1-3.3:23` | 22 | оставить | `local:t-orgchem-3.3` | 2 |
| 12 | `302d4d63-99be-5415-ac22-799d29485d0a` | `84af36c6-576e-4c2b-8127-a0cb9c3f5091` | `dvgmu-2016-p1-3.3:24` | 23 | **удалить** | `local:t-orgchem-3.3` | 2 |
| 13 | `b56cc441-ec2b-581a-928b-c81e3ada0ff9` | `19b160c1-f4e4-4577-a5ad-e394b9b777da` | `dvgmu-2016-p1-3.5:67` | 66 | оставить | `local:t-orgchem-3.5` | 2 |
| 13 | `b56cc441-ec2b-581a-928b-c81e3ada0ff9` | `4e2cfa45-8679-44a3-9545-f7c7250ad601` | `dvgmu-2016-p1-3.5:71` | 70 | **удалить** | `local:t-orgchem-3.5` | 2 |
| 14 | `b56cc441-ec2b-581a-928b-c81e3ada0ff9` | `1ba57caa-24d6-4760-8abd-20fbe6f2da9f` | `dvgmu-2016-p1-3.5:47` | 0 | оставить | `local:t-orgchem-3.5` | 2 |
| 14 | `b56cc441-ec2b-581a-928b-c81e3ada0ff9` | `0aa2e0a0-fe03-4d7f-884f-bde36b39337e` | `dvgmu-2016-p1-3.5:51` | 0 | **удалить** | `local:t-orgchem-3.5` | 2 |
| 15 | `0556a114-e018-5fee-b09c-177a40e85919` | `b8d1e64c-dce3-4e6e-a8ef-510117d8e224` | `methodichka:3.6:33` | 0 | оставить | `local:t-orgchem-3.6` | 2 |
| 15 | `0556a114-e018-5fee-b09c-177a40e85919` | `ab69d05c-985b-44aa-9931-b1b04912765a` | `methodichka:3.6:34` | 0 | **удалить** | `local:t-orgchem-3.6` | 2 |
| 16 | `0556a114-e018-5fee-b09c-177a40e85919` | `382c79a5-84a9-4bb5-a982-3b0217e599bf` | `dvgmu-2016-p1-3.6:40` | 39 | оставить | `local:t-orgchem-3.6` | 2 |
| 16 | `0556a114-e018-5fee-b09c-177a40e85919` | `11155fe7-5439-403a-94c8-88a77b8983ed` | `methodichka:3.6:40` | 0 | **удалить** | `local:t-orgchem-3.6` | 2 |
| 17 | `376a562f-d515-5545-9357-530cd766fc70` | `e3465a60-28eb-4c67-82d8-14f3943c7a8f` | `dvgmu-2016-p1-3.8:61` | 0 | оставить | `local:t-orgchem-3.8` | 2 |
| 17 | `376a562f-d515-5545-9357-530cd766fc70` | `d164b793-92b3-4d55-8d76-ea500068a4aa` | `dvgmu-2016-p1-3.8:63` | 0 | **удалить** | `local:t-orgchem-3.8` | 2 |
| 18 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `0ef9c7bb-6341-407a-97be-e0bb50b2e2b7` | `legacy_ticks:2a3994e0c1fe` | 57 | **удалить** | `full:legacy_ticks` | 2 |
| 18 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `262eb580-e395-4cea-9837-1204ff2f45b2` | `legacy_ticks:45` | 93 | оставить | `full:legacy_ticks` | 2 |
| 19 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `639e9744-18f5-4da2-8388-22bad0adb436` | `legacy_ticks:27` | 51 | оставить | `full:legacy_ticks` | 2 |
| 19 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2` | `legacy_ticks:ef86e9086564` | 235 | **удалить** | `full:legacy_ticks` | 2 |
| 20 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `94237bb5-681f-4bad-9fa6-88e7b2cd7590` | `legacy_ticks:26bb2a9c46ad` | 49 | **удалить** | `full:legacy_ticks` | 2 |
| 20 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `20d54a89-fb14-4fa2-a87b-fee5f106d417` | `legacy_ticks:34` | 70 | оставить | `full:legacy_ticks` | 2 |
| 21 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `5341c1b0-898e-427f-b605-604cb558fa3c` | `legacy_ticks:15` | 25 | оставить | `full:legacy_ticks` | 2 |
| 21 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `1c8356e5-e648-42c0-86fb-33e1caf3254a` | `legacy_ticks:3cfd91f0df8a` | 82 | **удалить** | `full:legacy_ticks` | 2 |
| 22 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `956de46f-da5c-4a8e-83a2-2b077a72ed3a` | `legacy_ticks:49` | 100 | оставить | `full:legacy_ticks` | 2 |
| 22 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `c0e28062-2a07-486a-b7ff-6051e4940fde` | `legacy_ticks:82639de091ec` | 157 | **удалить** | `full:legacy_ticks` | 2 |
| 23 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `f573dd39-1a95-410d-b11c-f3d56a2227be` | `legacy_ticks:38` | 75 | оставить | `full:legacy_ticks` | 2 |
| 23 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `4c329e08-2c48-431a-9cd4-84246fa2b376` | `legacy_ticks:82d81e46737c` | 158 | **удалить** | `full:legacy_ticks` | 2 |
| 24 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `be8e1cfb-8e5f-47e6-a7e3-f60f5c34c7f0` | `legacy_ticks:11` | 15 | оставить | `full:legacy_ticks` | 2 |
| 24 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `cbed0591-d5b2-47b1-979f-787c2843826b` | `legacy_ticks:592d35b11796` | 123 | **удалить** | `full:legacy_ticks` | 2 |
| 25 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `40b53a8c-8fc6-40e5-baff-a5c374ee2350` | `legacy_ticks:2c31e97542bf` | 60 | **удалить** | `full:legacy_ticks` | 2 |
| 25 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `87022f9c-b3be-440c-8d6d-0d9d561791fc` | `legacy_ticks:42` | 89 | оставить | `full:legacy_ticks` | 2 |
| 26 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `a288d7e0-9334-44e6-a677-713c26a4b42e` | `legacy_ticks:31` | 65 | оставить | `full:legacy_ticks` | 2 |
| 26 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1` | `legacy_ticks:5dc263c9328c` | 127 | **удалить** | `full:legacy_ticks` | 2 |
| 27 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `38f45695-7768-4935-b743-33bc6742c2e9` | `legacy_ticks:19` | 31 | оставить | `full:legacy_ticks` | 2 |
| 27 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `5b059dbc-c23f-46ea-b007-8e6669723177` | `legacy_ticks:3b818e16c559` | 78 | **удалить** | `full:legacy_ticks` | 2 |
| 28 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `867c1466-ae67-4ae3-9853-9697f025f642` | `legacy_ticks:23` | 41 | оставить | `full:legacy_ticks` | 2 |
| 28 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `b0ac6074-4c1f-44d5-a114-b6fc70b012b2` | `legacy_ticks:b63ebb666af2` | 204 | **удалить** | `full:legacy_ticks` | 2 |
| 29 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `c6e5e2e1-7dae-42e6-9d57-115276ff351a` | `legacy_ticks:11b084e42ed5` | 18 | **удалить** | `full:legacy_ticks` | 2 |
| 29 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `77c2672f-adff-492f-b0a8-abf3f20f1760` | `legacy_ticks:54` | 115 | оставить | `full:legacy_ticks` | 2 |
| 30 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `d595cf4d-019d-4562-9a05-76bdd2b2d121` | `manual:chemistry-alcohols-phenols-ethers:q03` | 2 | оставить | `manual:chemistry-alcohols-phenols-ethers:full-80` | 2 |
| 30 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `c6a7b32b-dbfa-4434-aee1-9f9064217bc4` | `manual:chemistry-alcohols-phenols-ethers:q15` | 12 | **удалить** | `manual:chemistry-alcohols-phenols-ethers:full-80` | 2 |
| 31 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `a56bf6a4-5d3b-4972-aa8b-5635836b1b5e` | `manual:chemistry-alcohols-phenols-ethers:q43` | 39 | оставить | `manual:chemistry-alcohols-phenols-ethers:full-80` | 2 |
| 31 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `616e6343-35e7-417d-be36-587a5bb627de` | `manual:chemistry-alcohols-phenols-ethers:q55` | 50 | **удалить** | `manual:chemistry-alcohols-phenols-ethers:full-80` | 2 |
| 32 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `c86952b5-b18a-48f8-9d8a-50dec0ea31c8` | `manual:chemistry-alcohols-phenols-ethers:q45` | 41 | оставить | `manual:chemistry-alcohols-phenols-ethers:full-80` | 2 |
| 32 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `1818a89b-8d4a-456f-857e-43c36eae2079` | `manual:chemistry-alcohols-phenols-ethers:q53` | 49 | **удалить** | `manual:chemistry-alcohols-phenols-ethers:full-80` | 2 |
| 33 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `3c7d2932-440a-4737-b20d-a20579270b4b` | `manual:chemistry-alcohols-phenols-ethers:q46` | 42 | оставить | `manual:chemistry-alcohols-phenols-ethers:full-80` | 2 |
| 33 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `97d778c4-f741-4db2-9ce1-cdfcf4adc1a6` | `manual:chemistry-alcohols-phenols-ethers:q50` | 46 | **удалить** | `manual:chemistry-alcohols-phenols-ethers:full-80` | 2 |
| 34 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `5fe492e8-9edd-4c27-89eb-0836bf887558` | `manual:chemistry-alcohols-phenols-ethers:q47` | 43 | оставить | `manual:chemistry-alcohols-phenols-ethers:full-80` | 2 |
| 34 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `3de0914e-2667-4c2c-9fce-2d58c96d2d15` | `manual:chemistry-alcohols-phenols-ethers:q49` | 45 | **удалить** | `manual:chemistry-alcohols-phenols-ethers:full-80` | 2 |

## 4. 39 пар к DELETE

Список сгенерирован запросом (не руками); совпадает с VALUES в SQL.

| № | test_id | question_id | source_key удаляемого | order_index | тест |
|---|---|---|---|---|---|
| 1 | `d7982947-8fe3-558c-bdf8-2f892ad8bd47` | `d037789b-3e90-4dc1-98fb-aac61f5fa7ec` | `dvgmu-2016-p1-1.4:29` | 28 | Оргхимия: 1.4. Кислотность и основность |
| 2 | `d7982947-8fe3-558c-bdf8-2f892ad8bd47` | `b258398b-ca9e-412e-ad53-51b9d3114484` | `dvgmu-2016-p1-1.4:30` | 29 | Оргхимия: 1.4. Кислотность и основность |
| 3 | `d7982947-8fe3-558c-bdf8-2f892ad8bd47` | `e70b9069-bc52-431a-9fb5-94b433721e12` | `dvgmu-2016-p1-1.4:32` | 31 | Оргхимия: 1.4. Кислотность и основность |
| 4 | `b56cc441-ec2b-581a-928b-c81e3ada0ff9` | `b6819acb-f56f-4b68-8479-ba4b07e3e968` | `dvgmu-2016-p1-3.5:68` | 67 | Оргхимия: 3.5. Спирты. Фенолы. Простые эфиры |
| 5 | `b56cc441-ec2b-581a-928b-c81e3ada0ff9` | `7b4af576-ff57-4b7c-b58c-3596919e2a95` | `dvgmu-2016-p1-3.5:70` | 69 | Оргхимия: 3.5. Спирты. Фенолы. Простые эфиры |
| 6 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `ea09175b-4da1-4dc9-ad68-9347379e8ea8` | `manual:chemistry-alcohols-phenols-ethers:q67` | 62 | Спирты. Фенолы. Простые эфиры — полный тест |
| 7 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `1759372b-0bfe-422b-bca4-7afde6a31463` | `manual:chemistry-alcohols-phenols-ethers:q71` | 66 | Спирты. Фенолы. Простые эфиры — полный тест |
| 8 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `e1864c66-77b8-4e52-af6a-9846e1d10eb5` | `manual:chemistry-alcohols-phenols-ethers:q68` | 63 | Спирты. Фенолы. Простые эфиры — полный тест |
| 9 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `83f032ca-15a3-4516-a64b-29ad38b6c3e8` | `manual:chemistry-alcohols-phenols-ethers:q70` | 65 | Спирты. Фенолы. Простые эфиры — полный тест |
| 10 | `35497f1c-f440-48e9-bbfd-442c9c69a812` | `6130a1a2-c5b9-41e8-8d73-678e28b6929d` | `chem-archive:t-aminy-i-azokrasiteli:42` | 41 | Архив заданий · Амины и азокрасители |
| 11 | `6d0e1125-e6db-4ca7-ac64-25d26308ec2a` | `accd91f4-7b28-4911-8850-0501ac83fd93` | `portal_mc:chem-archive-l8:II-166` | 15 | Архив заданий · Занятие 8. Арены |
| 12 | `5955f3b2-df10-4878-bf48-68e54de13839` | `68cbe527-0558-46c8-9c33-f01e423203ca` | `phys_mcq:4c76e79a3300` | 154 | Все тесты физиологии · мега-микс |
| 13 | `5955f3b2-df10-4878-bf48-68e54de13839` | `9936af87-cae2-4e1a-ae8a-6baf48c21d98` | `phys_mcq:2dd47ec9678e` | 155 | Все тесты физиологии · мега-микс |
| 14 | `69084157-c97f-4244-b15f-79604be0ac44` | `00b7ca51-01e1-4f63-bbe6-706c2109e397` | `portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:8` | 7 | Кислотность и основность органических соединений … |
| 15 | `03b0082e-1587-5245-ac3d-a15694d7649f` | `1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb` | `methodichka:3.1:34` | 0 | Оргхимия: 3.1. Алканы. Циклоалканы |
| 16 | `302d4d63-99be-5415-ac22-799d29485d0a` | `b9eb31dd-3f3e-49e2-a693-167b047cd697` | `dvgmu-2016-p1-3.3:22` | 21 | Оргхимия: 3.3. Моноядерные арены |
| 17 | `302d4d63-99be-5415-ac22-799d29485d0a` | `84af36c6-576e-4c2b-8127-a0cb9c3f5091` | `dvgmu-2016-p1-3.3:24` | 23 | Оргхимия: 3.3. Моноядерные арены |
| 18 | `b56cc441-ec2b-581a-928b-c81e3ada0ff9` | `4e2cfa45-8679-44a3-9545-f7c7250ad601` | `dvgmu-2016-p1-3.5:71` | 70 | Оргхимия: 3.5. Спирты. Фенолы. Простые эфиры |
| 19 | `b56cc441-ec2b-581a-928b-c81e3ada0ff9` | `0aa2e0a0-fe03-4d7f-884f-bde36b39337e` | `dvgmu-2016-p1-3.5:51` | 0 | Оргхимия: 3.5. Спирты. Фенолы. Простые эфиры |
| 20 | `0556a114-e018-5fee-b09c-177a40e85919` | `ab69d05c-985b-44aa-9931-b1b04912765a` | `methodichka:3.6:34` | 0 | Оргхимия: 3.6. Амины |
| 21 | `0556a114-e018-5fee-b09c-177a40e85919` | `11155fe7-5439-403a-94c8-88a77b8983ed` | `methodichka:3.6:40` | 0 | Оргхимия: 3.6. Амины |
| 22 | `376a562f-d515-5545-9357-530cd766fc70` | `d164b793-92b3-4d55-8d76-ea500068a4aa` | `dvgmu-2016-p1-3.8:63` | 0 | Оргхимия: 3.8. Альдегиды и кетоны |
| 23 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `0ef9c7bb-6341-407a-97be-e0bb50b2e2b7` | `legacy_ticks:2a3994e0c1fe` | 57 | Паразитология — полный тест |
| 24 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2` | `legacy_ticks:ef86e9086564` | 235 | Паразитология — полный тест |
| 25 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `94237bb5-681f-4bad-9fa6-88e7b2cd7590` | `legacy_ticks:26bb2a9c46ad` | 49 | Паразитология — полный тест |
| 26 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `1c8356e5-e648-42c0-86fb-33e1caf3254a` | `legacy_ticks:3cfd91f0df8a` | 82 | Паразитология — полный тест |
| 27 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `c0e28062-2a07-486a-b7ff-6051e4940fde` | `legacy_ticks:82639de091ec` | 157 | Паразитология — полный тест |
| 28 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `4c329e08-2c48-431a-9cd4-84246fa2b376` | `legacy_ticks:82d81e46737c` | 158 | Паразитология — полный тест |
| 29 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `cbed0591-d5b2-47b1-979f-787c2843826b` | `legacy_ticks:592d35b11796` | 123 | Паразитология — полный тест |
| 30 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `40b53a8c-8fc6-40e5-baff-a5c374ee2350` | `legacy_ticks:2c31e97542bf` | 60 | Паразитология — полный тест |
| 31 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1` | `legacy_ticks:5dc263c9328c` | 127 | Паразитология — полный тест |
| 32 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `5b059dbc-c23f-46ea-b007-8e6669723177` | `legacy_ticks:3b818e16c559` | 78 | Паразитология — полный тест |
| 33 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `b0ac6074-4c1f-44d5-a114-b6fc70b012b2` | `legacy_ticks:b63ebb666af2` | 204 | Паразитология — полный тест |
| 34 | `6d862f40-8c3e-4570-ab53-cdfd28f7ff66` | `c6e5e2e1-7dae-42e6-9d57-115276ff351a` | `legacy_ticks:11b084e42ed5` | 18 | Паразитология — полный тест |
| 35 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `c6a7b32b-dbfa-4434-aee1-9f9064217bc4` | `manual:chemistry-alcohols-phenols-ethers:q15` | 12 | Спирты. Фенолы. Простые эфиры — полный тест |
| 36 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `616e6343-35e7-417d-be36-587a5bb627de` | `manual:chemistry-alcohols-phenols-ethers:q55` | 50 | Спирты. Фенолы. Простые эфиры — полный тест |
| 37 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `1818a89b-8d4a-456f-857e-43c36eae2079` | `manual:chemistry-alcohols-phenols-ethers:q53` | 49 | Спирты. Фенолы. Простые эфиры — полный тест |
| 38 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `97d778c4-f741-4db2-9ce1-cdfcf4adc1a6` | `manual:chemistry-alcohols-phenols-ethers:q50` | 46 | Спирты. Фенолы. Простые эфиры — полный тест |
| 39 | `3099bcdb-8f19-4d46-b952-6852a8261a9c` | `3de0914e-2667-4c2c-9fce-2d58c96d2d15` | `manual:chemistry-alcohols-phenols-ethers:q49` | 45 | Спирты. Фенолы. Простые эфиры — полный тест |

## 5. Раскладка по тестам (топ-3 и «сколько лишних на тест»)

| № | тест | id | групп | «лишних» | живых связей до | станет | доля дублей |
|---|---|---|---|---|---|---|---|
| 1 | «Паразитология — полный тест» | `6d862f40…` | 12 | 12 | 216 | 204 | 5.6% |
| 2 | «Спирты. Фенолы. Простые эфиры — полный тест» | `3099bcdb…` | 7 | 9 | 73 | 64 | 12.3% |
| 3 | «Оргхимия: 3.5. Спирты. Фенолы. Простые эфиры» | `b56cc441…` | 3 | 4 | 51 | 47 | 7.8% |
| 4 | «Оргхимия: 1.4. Кислотность и основность» | `d7982947…` | 1 | 3 | 30 | 27 | 10.0% |
| 5 | «Все тесты физиологии · мега-микс» | `5955f3b2…` | 2 | 2 | 2243 | 2241 | 0.1% |
| 6 | «Оргхимия: 3.3. Моноядерные арены» | `302d4d63…` | 2 | 2 | 24 | 22 | 8.3% |
| 7 | «Оргхимия: 3.6. Амины» | `0556a114…` | 2 | 2 | 49 | 47 | 4.1% |
| 8 | «Архив заданий · Амины и азокрасители» | `35497f1c…` | 1 | 1 | 62 | 61 | 1.6% |
| 9 | «Архив заданий · Занятие 8. Арены» | `6d0e1125…` | 1 | 1 | 23 | 22 | 4.3% |
| 10 | «Кислотность и основность органических соединений — тесты (сборник, часть I)» | `69084157…` | 1 | 1 | 27 | 26 | 3.7% |
| 11 | «Оргхимия: 3.1. Алканы. Циклоалканы» | `03b0082e…` | 1 | 1 | 35 | 34 | 2.9% |
| 12 | «Оргхимия: 3.8. Альдегиды и кетоны» | `376a562f…` | 1 | 1 | 75 | 74 | 1.3% |

**Топ-3 по абсолютному числу лишних:** «Паразитология — полный тест» (12 из 216, 5.6%), «Спирты. Фенолы. Простые эфиры — полный тест» (9 из 73, 12.3%), «Оргхимия: 3.5. Спирты. Фенолы. Простые эфиры» (4 из 51, 7.8%). **Топ-3 по доле:** «Спирты… — полный тест» 12.3%, «Оргхимия: 1.4» 10.0% (3 из 30), «Оргхимия: 3.5» 7.8%. Дубли размазаны по 12 тестам; для код-дедупа на чтении это аргумент за правило «не более одного вопроса на (text_key, answer, media) в попытке/банке», а не за точечные правки.

## 6. Откуда дубли взялись (seeds / источники)

### 6.1. `histology-mbh-card-feed-prep-*` — в `seeds/content` исходников нет

```
$ rg -l "histology-mbh-card-feed" seeds/content
(пусто; ни одного файла)
```

Ключи `histology-mbh-card-feed-prep-*` живут только в БД и в миграциях/инструментах (`database/migrations/20261006_full_content_sync.sql:17`, `tools/content/restore_histology_photos.mjs:49,51,59`); сопоставление id карточки и подписи — в `database/migrations/20261008_histology_lecture_template_blocks.sql:895` (`{"trainerId":"feed-prep-5ad85c038c","caption":"Сосочки языка"}`). Картинки — `public/library/histology/prep-*.jpg`. Как показано в §2.2, «дубликаты» здесь — разные изображения с одинаковым ответом; править в `seeds/content` нечего (файлов нет). Если решать в источнике — это миграция/скрипт генерации карточек тренировочного фида (`tools/content/restore_histology_photos.mjs` + таблица `trainer_feed_cards`), а не seeds-файл.

### 6.2. `manual:chemistry-alcohols-phenols-ethers:q65..q72` — дефект банка в seeds, подтверждён

Файл: `seeds/content/portals/mc-chemistry-alcohols-phenols-ethers.json` (80 вопросов; `manual:…:qNN` = вопрос с `id` = NN). Проверка по файлу:

- `q65`, `q67`, `q71`: одинаковый `text` «Какой заместитель является орто-, пара-ориентантом в бензольном ядре?», одинаковый `correct=0` (ответ `–OCH₃`), **разные** `options` (меняются дистракторы);
- `q66`, `q68`, `q70`: тот же `text`, `correct=1` (ответ `–OH`), разные `options`;
- также в файле повторяются: `q70/q72` (`correct=2`), `q57,q58,q64` («электронодонором»), `q03/q15`, `q43/q55`, `q45/q53`, `q46,q48,q50,q54`, `q47/q49`, `q04/q06`, `q37/q38`.

Значит, в БД эти пары — **точная копия seeds** (одинаковый `text` + `answer`), а не ошибка импорта. Если решать в источнике — править `seeds/content/portals/mc-chemistry-alcohols-phenols-ethers.json` (убрать/переформулировать дублирующиеся вопросы; учесть `seeds/content/portals/mc-index.json` и `seeds/content/knowledge/manifest.json`, где портал упоминается). В SQL-черновике правится только слой связей `test_questions` конкретного теста `3099bcdb…`.

### 6.3. `dvgmu-2016-p1-1.4:28..32` — дефект исходной методички, подтверждён

Исходники (не `seeds/content`): `data/chemistry/methodichka-2026-12-14.json` (вопросы 28, 29, 30, 32: `text` «Укажите ряд соединений в порядке увеличения основности», разные `options`, `answer` «312»; вопрос 31 — `answer` «321») и `data/chemistry/book-part1.json` (topic «1.4 Кислотность и основность…», number 28–32; в `stem` варианты перечислены, `answer_raw` «3 1 2» / «3 2 1»). `rg -l "dvgmu-2016-p1-1.4" seeds` — пусто. То есть одинаковый `text` + одинаковый эталон «312» у 4 вопросов — свойство самой методички/импорта; `answer` 31 («321») отличается. Если решать в источнике — править `data/chemistry/methodichka-2026-12-14.json` (и `book-part1.json`) либо импорт-скрипт, который склеивает «stem без вариантов» в общий `text`/`text_key`: `data/chemistry/methodichki-2026-12-09/inventory.json` и `report.md` уже фиксируют эти номера. Отдельно замечено: у 11 вопросов (5 «ложных» групп) `text_key IS NULL` (`portal_mc:chem-book-3-4:B34-33/34`, `:3-10:30/33`, `:3-11:39/40`, `:3-12:21/22/23`, `:3-13:48/51`) — это дефект `text_key`-бэкфила, не дубль; в SQL не входит, но стоит завести отдельно.

## 7. Пути чтения: где список вопросов формируется для студента и где возможна дедупликация на чтении (рекомендация, код не менялся)

| поток | файл:строка | что делает | где возможен дедуп |
|---|---|---|---|
| Банк/страница теста `GET /tests/:id?view=bank` (то, что видит студент) | `workers/api/src/routes/tests/03-banks.ts:156,166,201,206-263` | `loadBankQuestionLinks(readDb, id)` → `flatMap` по связям, без дедупа | после `:201` (до `:206`): отфильтровать связи по `md5(text_key)|btrim(answer)|media`; либо внутри `loadBankQuestionLinks` (`workers/api/src/routes/tests/shared.ts:19-38`) после загрузки `rows` |
| Авторское превью теста | `workers/api/src/routes/tests/03-banks.ts:45,63-93` | тот же `loadBankQuestionLinks`, без дедупа | тот же `shared.ts:19-38` (тогда чинит оба маршрута сразу) |
| Хелпер списка связей | `workers/api/src/routes/tests/shared.ts:19-38` | пагинация `test_questions` по `order_index, question_id`; фильтры `is_published/archived_at` | тут же: `Set` по ключу `(text_key, btrim(answer), media)`, оставляя первую по `order_index` |
| Готовый образец дедупа карточек в каталоге | `workers/api/src/routes/tests/catalog-snapshot.ts:69-95` (особенно `:94`), `shared.ts:40-62` (`testQuestionFingerprint`), `catalog-dedupe.ts:45-82` (`findDuplicateTests`) | `questionSets` собирает `Set` отпечатков вопросов; `testQuestionFingerprint` нормализует `text/options/answer` | приём уже есть: можно добавить рядом `questionContentFingerprint(question)` (text_key + btrim(answer) + media) и использовать его в `03-banks.ts`/`shared.ts`; `testQuestionFingerprint` сейчас включает options и не годится для «одного стема с разными дистракторами» |
| Cloudflare API: банк/деталь теста | `integrations/cloudflare-api/src/test-attempts.js:242-250` (`loadTestQuestions` → `snapshotFromRows` `:43-64`), вызовы `:263`, `:283-285` | читает `test_questions` с `questions(...)`, фильтр `questions.is_published=eq.true`; дедупа нет | в `loadTestQuestions` (`:242-250`) или в `snapshotFromRows` (`:43-64`) — по тому же ключу |
| Cloudflare API: прогресс банка | `integrations/cloudflare-api/src/test-attempts.js:454-462` | считает `links.length`; дубли завышают счётчик прогресса | после `:461` те же `question_id` из `links`; дедуп по ключу (нужен `questions(text_key,answer,media)` в select) |
| Cloudflare API: прохождение банка/теста | `integrations/cloudflare-api/src/planner.js:1185`, `:920-956` (`dedupeBankQuestions`), `:1191-1192` | `dedupeBankQuestions` уже есть для `scope=bank` (по `text`, фото-вопросы не склеивает); но ветка теста `:1191` берёт `test_questions` и делает только `new Set` по `question_id` — дубли по контенту проходят | расширить `:1191-1192` (или использовать `dedupeBankQuestions` после чтения вопросов `:1244-1245`) |
| RPC старта попытки (источник `question_snapshot`) | `database/migrations/20261216070000_question_snapshot_criteria.sql:10` (текущая в проде функция `medbiohim_start_test_attempt(uuid,uuid)`: 9386 символов, `test_questions`+ `jsonb_agg`, без `distinct on`/`row_number`); свежий черновик — `database/migrations/20261220draft_fix_start_test_attempt.sql:264-288` | `jsonb_agg(... ORDER BY tq.order_index, q.id)` по `test_questions × questions`, фильтр `is_published/archived_at`, **без дедупликации** | в `:264-288` заменить прямой `SELECT … FROM test_questions` на `SELECT DISTINCT ON (md5(q.text_key), btrim(q.answer), q.media::text) … ORDER BY md5(…), tq.order_index, q.id` (или `row_number() over (partition by … order by tq.order_index, q.id) = 1`). Это барьер, который реально закрывает дубли в попытке (волна 42 это уже фиксировала) |

**Вывод по коду:** точечная рекомендация — (1) `shared.ts:19-38` + `03-banks.ts:201` (единая точка для студента и превью), (2) `test-attempts.js:242-250/43-64` (CF API), (3) `20261220draft_fix_start_test_attempt.sql:264-288`/`20261216070000_question_snapshot_criteria.sql:150-175` (RPC). Код в этом пакете не менялся.

## 8. Черновик SQL

Файл: `database/migrations/20261225draft_unlink_dup_in_test_questions.sql` (911 строк; **НЕ применён**, `begin … rollback;`).

Что внутри:
1. **Бэкап** `public._backup_test_questions_dup_in_test_332 (test_id, question_id, order_index, backed_up_at)` — `create table if not exists`, RLS + `revoke all from anon, authenticated`, `insert … where (test_id, question_id) in (39 пар) and not exists`.
2. **PREFLIGHT 1** — счётчики до: `pairs_now = 39`, `dup_groups = 34`, `links_in_dup_groups = 73`, `dup_tests = 12`, `total_links_before = 15986`.
3. **PREFLIGHT 2** — сверка 39 пар «удаляем → оставляем»: `same_text_key`, `same_answer`, `same_media`, `drop_present`, `keep_present` (ожидается 39 × true).
4. **PREFLIGHT 3** — связи удаляемых вопросов по всем тестам: у части вопросов есть связи и в других тестах (`links_total` до 3), `links_in_target_tests = 1`; их не трогаем.
5. **PREFLIGHT 4 / guard** — `do $$`: `n_pairs = 39` (первый прогон) или `0` (идемпотентный повтор: тогда проверяет `dup_groups = 0`, `total = 15947` и выходит по `raise notice`); иначе `raise exception` до DELETE. Плюс проверяет `n_groups = 34`, `n_links_in_groups = 73`, `n_total = 15986` и инвариант `md5(text_key)+btrim(answer)+media` для всех 39 пар (`n_invariant = 39`). **Guard: `39|0`.**
6. **DELETE** — ровно 39 пар `(test_id, question_id)` с комментариями `source_key | тест | order_index | что оставляем`.
7. **POSTFLIGHT 1** — `pairs_left = 0`, `dup_groups_after = 0`, `links_in_dup_groups_after = 0`, `total_links_after = 15947`.
8. **POSTFLIGHT 2** — `kept_present = 34` и `groups_with_not_one = 0`.
9. **POSTFLIGHT 3** — `backup_rows = 39`.
10. **`rollback;`** и внизу закомментированный ROLLBACK (из бэкап-таблицы с `order_index`, `on conflict do nothing`, ожидается INSERT 0 39 / всего 15986; либо вручную 39 парами).

**Проверки черновика (без применения):**
- `python3.13 -c "import pglast, pathlib; print(len(pglast.parse_sql(...)))"` → **14** (синтаксис PostgreSQL валиден).
- Read-only прогон SELECT-частей и симуляция postflight запросом с `not exists` по 39 парам (скрипт `verify.mjs` / `verify_sqlparts.mjs`): PREFLIGHT 1 → `{pairs_now:39, dup_groups:34, links_in_dup_groups:73, dup_tests:12, total_links_before:15986}`; PREFLIGHT 2 → `{n:39, same_tk:39, same_ans:39, same_med:39, both_present:39}`; бэкап выбрал бы 39 строк; симуляция после удаления → `{total_after:15947, dup_groups_after:0, links_in_dup_after:0, kept_present:34}`; POSTFLIGHT 2 → `{kept_present:34, groups_with_not_one:0}`; PREFLIGHT 3 — 39 строк, `links_total` до 3, `links_in_target_tests = 1`.
- `INSERT`/preflight-запросы SQL на прод-БД **не выполнялись**; DELETE не выполнялся; прод-БД не менялась.

## 9. Осталось / ограничения

- SQL-черновик **не применён** — ждёт слова владельца (DELETE не additive).
- Гистология `b6d1e6b5…`: 32 группы / 63 «лишних» по `(text_key, answer)` (разные фото) — в этот SQL не входят; нужна отдельная задача/решение.
- 5 групп с `text_key IS NULL` — не дубли, но `text_key` стоит дозаполнить отдельно.
- Дедуп на чтении (код) — только рекомендации в §7; код не менялся.
- Всё сверено SELECT-ами 25.12.2026; при применении SQL перепроверяет счётчики сам (guard).
