-- =============================================================================
-- DUP-IN-TEST-Q / pack-332 (волна 47, 25.12.2026):
-- убрать из public.test_questions «лишние» живые связи-дубли ВНУТРИ одного
-- опубликованного теста: одинаковые (md5(text_key), btrim(answer), q.media).
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ. DELETE не additive — ждёт слова владельца.
-- Файл обёрнут в begin … rollback; — при применении заменить последний
-- rollback на commit. Применяет координатор после ревью и сверки
-- preflight/postflight. Прод-БД в рамках pack-332 НЕ менялась (только SELECT).
--
-- Замер по прод-БД 25.12.2026 (SELECT):
--   * 34 группы, 73 живые связи в группах, 39 «лишних» вхождений (73−34),
--     12 опубликованных тестов;
--   * критерий группы: md5(q.text_key) + btrim(q.answer) + q.media::text,
--     среди q.is_published and q.archived_at is null в t.is_published and
--     t.archived_at is null; q.text_key is not null;
--   * из каждой группы остаётся ОДИН вопрос — самый ранний (q.created_at,
--     затем source_key, затем question_id); остальные связи (test_id,
--     question_id) удаляются;
--   * всего public.test_questions: 15986 → 15947.
--
-- Почему НЕ «прямой» group by без text_key is not null: у 63 живых вопросов
-- text_key IS NULL, и md5(NULL) = NULL склеивает 5 групп (11 связей) из разных
-- вопросов с РАЗНЫМ текстом (например portal_mc:chem-book-3-10:30 «фенол,
-- этанол…» и :33 «бензойная кислота…» при одинаковом ответе «213»). Это НЕ
-- дубли; фильтр text_key is not null их исключает. Проверено: 34 группы / 73
-- связи совпадают с замером брифа.
--
-- Уточнения живой QA (pack-333, docs/QA-DUP-LIVE-2026-12-25.md):
--   * d7982947 «Оргхимия: 1.4. Кислотность и основность»: одинаковый стем
--     «Укажите ряд соединений в порядке увеличения основности» встречается
--     5 раз (94844ec5…:28, d037789b…:29, b258398b…:30, b34dd376…:31,
--     e70b9069…:32), но точная группа по (text_key+answer+media) — 4 вопроса
--     (:28, :29, :30, :32) с эталоном «312»; у :31 (b34dd376…) эталон «321»
--     (метанамин/анилин/этанол) — это другой вариант, он НЕ удаляется.
--     В API банка поле answer у MCQ пустое (QA видела answer:""), в БД эталон
--     заполнен: 312/312/312/321/312 — поэтому критерий работает по БД.
--   * b6d1e6b5 «Гистология МБХ — препараты и электронограммы»: 32 группы
--     повторов по (text_key, answer) (Сосочки языка ×6, Дно желудка ×6,
--     Околоушная железа ×5, Кровь мазок ×5 …) — это НЕ точные дубли: у
--     вопросов разные файлы картинок в media (у 6 «Сосочки языка» —
--     prep-8d009d3b479b1b.jpg, prep-4cad986dfd1dfe.jpg, prep-dfdb20854a57ca.jpg,
--     prep-4ad8cd48b65c49.jpg, prep-602d9762f1af16.jpg, prep-8c1a09e5b11790.jpg;
--     md5 файлов в public/library/histology различаются) и разный порядок
--     вариантов. По (text_key, answer, media) — 0 групп. В этот DELETE не входят;
--     это отдельный класс «один ответ на разные фото» (кандидат на задачу).
--
-- Что НЕ трогается:
--   * public.questions не меняется (ни text, ни answer, ни is_published, ни
--     archived_at) — правится только слой связей public.test_questions;
--   * остальные связи удаляемых вопросов в других тестах не затрагиваются:
--     DELETE идёт по паре (test_id, question_id);
--   * order_index остальных связей не перенумеровывается (на месте удалённой
--     связи остаётся близнец из той же группы);
--   * 5 групп с text_key IS NULL (11 связей) — не дубли (разный текст);
--   * гистология с разными media — отдельный класс, не трогаем.
--
-- Группы (34; подробно — размер и что удаляется/остаётся):
--    1. 4× [local:t-orgchem-1.4] «Оргхимия: 1.4. Кислотность и основность»
--        текст: «Укажите ряд соединений в порядке увеличения основности»; эталон: «312»; media: []
--        оставить dvgmu-2016-p1-1.4:28 (94844ec5-b269-493d-92de-365fc35143a5)
--        удалить  dvgmu-2016-p1-1.4:29 (d037789b-3e90-4dc1-98fb-aac61f5fa7ec); dvgmu-2016-p1-1.4:30 (b258398b-ca9e-412e-ad53-51b9d3114484); dvgmu-2016-p1-1.4:32 (e70b9069-bc52-431a-9fb5-94b433721e12)
--    2. 3× [local:t-orgchem-3.5] «Оргхимия: 3.5. Спирты. Фенолы. Простые эфиры»
--        текст: «Орто-, параориентантом в бензольном ядре является»; эталон: «-OH»; media: []
--        оставить dvgmu-2016-p1-3.5:66 (ccd46595-e456-4420-b199-4e249e1ade78)
--        удалить  dvgmu-2016-p1-3.5:68 (b6819acb-f56f-4b68-8479-ba4b07e3e968); dvgmu-2016-p1-3.5:70 (7b4af576-ff57-4b7c-b58c-3596919e2a95)
--    3. 3× [manual:chemistry-alcohols-phenols-ethers:full-80] «Спирты. Фенолы. Простые эфиры — полный тест»
--        текст: «Какой заместитель является орто-, пара-ориентантом в бензольном ядре?»; эталон: «–OCH₃»; media: []
--        оставить manual:chemistry-alcohols-phenols-ethers:q65 (c4c4f192-d85e-4d90-acad-0d3239790bef)
--        удалить  manual:chemistry-alcohols-phenols-ethers:q67 (ea09175b-4da1-4dc9-ad68-9347379e8ea8); manual:chemistry-alcohols-phenols-ethers:q71 (1759372b-0bfe-422b-bca4-7afde6a31463)
--    4. 3× [manual:chemistry-alcohols-phenols-ethers:full-80] «Спирты. Фенолы. Простые эфиры — полный тест»
--        текст: «Какой заместитель является орто-, пара-ориентантом в бензольном ядре?»; эталон: «–OH»; media: []
--        оставить manual:chemistry-alcohols-phenols-ethers:q66 (42fab547-f0e9-4248-9846-d8b479b775d8)
--        удалить  manual:chemistry-alcohols-phenols-ethers:q68 (e1864c66-77b8-4e52-af6a-9846e1d10eb5); manual:chemistry-alcohols-phenols-ethers:q70 (83f032ca-15a3-4516-a64b-29ad38b6c3e8)
--    5. 2× [chem-archive:t-aminy-i-azokrasiteli] «Архив заданий · Амины и азокрасители»
--        текст: «Амин вторичный жирноароматический:»; эталон: «N-метиланилин»; media: []
--        оставить chem-archive:t-aminy-i-azokrasiteli:40 (43b540ca-e9e0-4159-885e-163a490a5e54)
--        удалить  chem-archive:t-aminy-i-azokrasiteli:42 (6130a1a2-c5b9-41e8-8d73-678e28b6929d)
--    6. 2× [portal_mc_test:chem-archive-l8] «Архив заданий · Занятие 8. Арены»
--        текст: «Укажите ряд возрастания активности соединений в реакциях Sₑ:»; эталон: «1 (нитробензол) < 2 (бензол) < 3 (фенол…»; media: []
--        оставить portal_mc:chem-archive-l8:II-140 (3ab79a4a-4cdf-46ae-b92e-b826b52f0032)
--        удалить  portal_mc:chem-archive-l8:II-166 (accd91f4-7b28-4911-8850-0501ac83fd93)
--    7. 2× [phys_full:physiology] «Все тесты физиологии · мега-микс»
--        текст: «Распространение возбуждения от одной клетки к нескольким называ-ется ____.»; эталон: «дивергенцией»; media: []
--        оставить phys_mcq:f72362ae8412 (50df7b2b-664f-4b1f-8791-41cf78f532a5)
--        удалить  phys_mcq:4c76e79a3300 (68cbe527-0558-46c8-9c33-f01e423203ca)
--    8. 2× [phys_full:physiology] «Все тесты физиологии · мега-микс»
--        текст: «Поступление возбуждения от нескольких нейронов к одному называ-ется ____.»; эталон: «конвергенцией»; media: []
--        оставить phys_mcq:21d85bf14d64 (01da2243-87f2-46ba-b4a4-28dffe20c9cc)
--        удалить  phys_mcq:2dd47ec9678e (9936af87-cae2-4e1a-ae8a-6baf48c21d98)
--    9. 2× [portal_mc_test:organic-part1-kislotnost-i-osnovnost-organiche] «Кислотность и основность органических соединений — тесты (сборник, ча…»
--        текст: «р-Основание»; эталон: «CH3OCH3»; media: []
--        оставить portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:12 (f370d779-393d-41b1-ba3f-c2d675677254)
--        удалить  portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:8 (00b7ca51-01e1-4f63-bbe6-706c2109e397)
--   10. 2× [local:t-orgchem-3.1] «Оргхимия: 3.1. Алканы. Циклоалканы»
--        текст: «Циклобутан и бутен — это»; эталон: «межклассовые изомеры»; media: []
--        оставить dvgmu-2016-p1-1.1:50 (28ebe4f7-ed8c-4258-b143-4de2edd98f7b)
--        удалить  methodichka:3.1:34 (1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb)
--   11. 2× [local:t-orgchem-3.3] «Оргхимия: 3.3. Моноядерные арены»
--        текст: «Укажите ряд возрастания активности соединений в реакциях S<sub>E</sub>»; эталон: «231»; media: []
--        оставить dvgmu-2016-p1-3.3:21 (459b7cb6-47f8-4c8d-b05d-a2a53eeb392b)
--        удалить  dvgmu-2016-p1-3.3:22 (b9eb31dd-3f3e-49e2-a693-167b047cd697)
--   12. 2× [local:t-orgchem-3.3] «Оргхимия: 3.3. Моноядерные арены»
--        текст: «Укажите ряд возрастания активности соединений в реакциях S<sub>E</sub>»; эталон: «321»; media: []
--        оставить dvgmu-2016-p1-3.3:23 (cb7a00ee-9b28-4a66-b9ba-488fb3e831b7)
--        удалить  dvgmu-2016-p1-3.3:24 (84af36c6-576e-4c2b-8127-a0cb9c3f5091)
--   13. 2× [local:t-orgchem-3.5] «Оргхимия: 3.5. Спирты. Фенолы. Простые эфиры»
--        текст: «Орто-, параориентантом в бензольном ядре является»; эталон: «-OCH₃»; media: []
--        оставить dvgmu-2016-p1-3.5:67 (19b160c1-f4e4-4577-a5ad-e394b9b777da)
--        удалить  dvgmu-2016-p1-3.5:71 (4e2cfa45-8679-44a3-9545-f7c7250ad601)
--   14. 2× [local:t-orgchem-3.5] «Оргхимия: 3.5. Спирты. Фенолы. Простые эфиры»
--        текст: «Установите соответствие: Соединения → Реагенты для идентификации»; эталон: «J₂+NaOH|FeCl₃»; media: []
--        оставить dvgmu-2016-p1-3.5:47 (1ba57caa-24d6-4760-8abd-20fbe6f2da9f)
--        удалить  dvgmu-2016-p1-3.5:51 (0aa2e0a0-fe03-4d7f-884f-bde36b39337e)
--   15. 2× [local:t-orgchem-3.6] «Оргхимия: 3.6. Амины»
--        текст: «Укажите последовательность возрастания основных свойств аминов»; эталон: «312»; media: []
--        оставить methodichka:3.6:33 (b8d1e64c-dce3-4e6e-a8ef-510117d8e224)
--        удалить  methodichka:3.6:34 (ab69d05c-985b-44aa-9931-b1b04912765a)
--   16. 2× [local:t-orgchem-3.6] «Оргхимия: 3.6. Амины»
--        текст: «Аналитический эффект взаимодействия аминоэтанола с азотистой кислотой …»; эталон: «азот»; media: []
--        оставить dvgmu-2016-p1-3.6:40 (382c79a5-84a9-4bb5-a982-3b0217e599bf)
--        удалить  methodichka:3.6:40 (11155fe7-5439-403a-94c8-88a77b8983ed)
--   17. 2× [local:t-orgchem-3.8] «Оргхимия: 3.8. Альдегиды и кетоны»
--        текст: «Установите соответствие: Формула → Класс»; эталон: «Кетон|Альдегид»; media: []
--        оставить dvgmu-2016-p1-3.8:61 (e3465a60-28eb-4c67-82d8-14f3943c7a8f)
--        удалить  dvgmu-2016-p1-3.8:63 (d164b793-92b3-4d55-8d76-ea500068a4aa)
--   18. 2× [full:legacy_ticks] «Паразитология — полный тест»
--        текст: «Где происходит выплод мокрецов (места обитания личинок)?»; эталон: «В озёрах, болотах, влажной лесной подст…»; media: []
--        оставить legacy_ticks:45 (262eb580-e395-4cea-9837-1204ff2f45b2)
--        удалить  legacy_ticks:2a3994e0c1fe (0ef9c7bb-6341-407a-97be-e0bb50b2e2b7)
--   19. 2× [full:legacy_ticks] «Паразитология — полный тест»
--        текст: «Какая профилактика чумы проводится по эпидемическим показаниям?»; эталон: «Вакцинация»; media: []
--        оставить legacy_ticks:27 (639e9744-18f5-4da2-8388-22bad0adb436)
--        удалить  legacy_ticks:ef86e9086564 (e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2)
--   20. 2× [full:legacy_ticks] «Паразитология — полный тест»
--        текст: «Какая специфическая профилактика существует против жёлтой лихорадки?»; эталон: «Вакцинация»; media: []
--        оставить legacy_ticks:34 (20d54a89-fb14-4fa2-a87b-fee5f106d417)
--        удалить  legacy_ticks:26bb2a9c46ad (94237bb5-681f-4bad-9fa6-88e7b2cd7590)
--   21. 2× [full:legacy_ticks] «Паразитология — полный тест»
--        текст: «Какая основная мера профилактики против гамазовых клещей?»; эталон: «Дератизация (уничтожение грызунов) и пр…»; media: []
--        оставить legacy_ticks:15 (5341c1b0-898e-427f-b605-604cb558fa3c)
--        удалить  legacy_ticks:3cfd91f0df8a (1c8356e5-e648-42c0-86fb-33e1caf3254a)
--   22. 2× [full:legacy_ticks] «Паразитология — полный тест»
--        текст: «Какая профилактика эффективна против слепней?»; эталон: «Защита от укусов (одежда, репелленты), …»; media: []
--        оставить legacy_ticks:49 (956de46f-da5c-4a8e-83a2-2b077a72ed3a)
--        удалить  legacy_ticks:82639de091ec (c0e28062-2a07-486a-b7ff-6051e4940fde)
--   23. 2× [full:legacy_ticks] «Паразитология — полный тест»
--        текст: «Какая мера профилактики лейшманиозов направлена на разрыв трансмиссивного пути?»; эталон: «Защита от укусов москитов (сетки, репел…»; media: []
--        оставить legacy_ticks:38 (f573dd39-1a95-410d-b11c-f3d56a2227be)
--        удалить  legacy_ticks:82d81e46737c (4c329e08-2c48-431a-9cd4-84246fa2b376)
--   24. 2× [full:legacy_ticks] «Паразитология — полный тест»
--        текст: «Где преимущественно распространён Dermacentor silvarum?»; эталон: «Лесостепная зона, речные долины, места …»; media: []
--        оставить legacy_ticks:11 (be8e1cfb-8e5f-47e6-a7e3-f60f5c34c7f0)
--        удалить  legacy_ticks:592d35b11796 (cbed0591-d5b2-47b1-979f-787c2843826b)
--   25. 2× [full:legacy_ticks] «Паразитология — полный тест»
--        текст: «Какая мера профилактики онхоцеркоза направлена на уничтожение личинок мошек?»; эталон: «Обработка рек ларвицидами»; media: []
--        оставить legacy_ticks:42 (87022f9c-b3be-440c-8d6d-0d9d561791fc)
--        удалить  legacy_ticks:2c31e97542bf (40b53a8c-8fc6-40e5-baff-a5c374ee2350)
--   26. 2× [full:legacy_ticks] «Паразитология — полный тест»
--        текст: «Какова основная мера общественной профилактики малярии?»; эталон: «Осушение или обработка водоёмов (уничто…»; media: []
--        оставить legacy_ticks:31 (a288d7e0-9334-44e6-a677-713c26a4b42e)
--        удалить  legacy_ticks:5dc263c9328c (ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1)
--   27. 2× [full:legacy_ticks] «Паразитология — полный тест»
--        текст: «Где встречаются краснотелковые клещи – переносчики лихорадки цуцугамуши в Росси…»; эталон: «Приморский край»; media: []
--        оставить legacy_ticks:19 (38f45695-7768-4935-b743-33bc6742c2e9)
--        удалить  legacy_ticks:3b818e16c559 (5b059dbc-c23f-46ea-b007-8e6669723177)
--   28. 2× [full:legacy_ticks] «Паразитология — полный тест»
--        текст: «Какая профилактика наиболее эффективна против педикулёза?»; эталон: «Соблюдение личной гигиены, дезинсекция …»; media: []
--        оставить legacy_ticks:23 (867c1466-ae67-4ae3-9853-9697f025f642)
--        удалить  legacy_ticks:b63ebb666af2 (b0ac6074-4c1f-44d5-a114-b6fc70b012b2)
--   29. 2× [full:legacy_ticks] «Паразитология — полный тест»
--        текст: «Какая мера профилактики сонной болезни включает вырубку кустарников?»; эталон: «Уничтожение мест обитания мухи це-це»; media: []
--        оставить legacy_ticks:54 (77c2672f-adff-492f-b0a8-abf3f20f1760)
--        удалить  legacy_ticks:11b084e42ed5 (c6e5e2e1-7dae-42e6-9d57-115276ff351a)
--   30. 2× [manual:chemistry-alcohols-phenols-ethers:full-80] «Спирты. Фенолы. Простые эфиры — полный тест»
--        текст: «Установите соответствие. Класс: ароматический спирт. Формула представителя клас…»; эталон: «Г. C₆H₅–CH₂OH»; media: []
--        оставить manual:chemistry-alcohols-phenols-ethers:q03 (d595cf4d-019d-4562-9a05-76bdd2b2d121)
--        удалить  manual:chemistry-alcohols-phenols-ethers:q15 (c6a7b32b-dbfa-4434-aee1-9f9064217bc4)
--   31. 2× [manual:chemistry-alcohols-phenols-ethers:full-80] «Спирты. Фенолы. Простые эфиры — полный тест»
--        текст: «Установите соответствие. Глицерин при дегидратации KHSO₄ даёт:»; эталон: «Пропеналь (акролеин)»; media: []
--        оставить manual:chemistry-alcohols-phenols-ethers:q43 (a56bf6a4-5d3b-4972-aa8b-5635836b1b5e)
--        удалить  manual:chemistry-alcohols-phenols-ethers:q55 (616e6343-35e7-417d-be36-587a5bb627de)
--   32. 2× [manual:chemistry-alcohols-phenols-ethers:full-80] «Спирты. Фенолы. Простые эфиры — полный тест»
--        текст: «Установите соответствие. Реагент для идентификации глицерина:»; эталон: «Cu(OH)₂»; media: []
--        оставить manual:chemistry-alcohols-phenols-ethers:q45 (c86952b5-b18a-48f8-9d8a-50dec0ea31c8)
--        удалить  manual:chemistry-alcohols-phenols-ethers:q53 (1818a89b-8d4a-456f-857e-43c36eae2079)
--   33. 2× [manual:chemistry-alcohols-phenols-ethers:full-80] «Спирты. Фенолы. Простые эфиры — полный тест»
--        текст: «Установите соответствие. Реагент для идентификации фенола:»; эталон: «FeCl₃»; media: []
--        оставить manual:chemistry-alcohols-phenols-ethers:q46 (3c7d2932-440a-4737-b20d-a20579270b4b)
--        удалить  manual:chemistry-alcohols-phenols-ethers:q50 (97d778c4-f741-4db2-9ce1-cdfcf4adc1a6)
--   34. 2× [manual:chemistry-alcohols-phenols-ethers:full-80] «Спирты. Фенолы. Простые эфиры — полный тест»
--        текст: «Установите соответствие. Реагент для идентификации этанола:»; эталон: «I₂ + NaOH»; media: []
--        оставить manual:chemistry-alcohols-phenols-ethers:q47 (5fe492e8-9edd-4c27-89eb-0836bf887558)
--        удалить  manual:chemistry-alcohols-phenols-ethers:q49 (3de0914e-2667-4c2c-9fce-2d58c96d2d15)
-- Идемпотентность: guard допускает 39 (первый прогон) и 0 (уже
-- применено); delete перечисляет ровно 39 пар; бэкап-таблица создаётся
-- с if not exists, повторный insert не дублирует строки (not exists).
-- Счётчики сверены SELECT'ом 25.12.2026; прод-БД не менялась.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. БЭКАП (до любых изменений). Точный снимок удаляемых строк, включая
--    order_index, — основа точного отката. Ожидается: CREATE TABLE /
--    INSERT 0 39 (при повторном прогоне — INSERT 0 0).
--    RLS + revoke как в 20261222draft_subjects_merge_physiology.sql:211.
-- -----------------------------------------------------------------------------
create table if not exists public._backup_test_questions_dup_in_test_332 (
  test_id uuid not null,
  question_id uuid not null,
  order_index integer not null,
  backed_up_at timestamptz not null default now()
);

alter table public._backup_test_questions_dup_in_test_332 enable row level security;
revoke all on public._backup_test_questions_dup_in_test_332 from anon, authenticated;

insert into public._backup_test_questions_dup_in_test_332 (test_id, question_id, order_index)
select tq.test_id,
       tq.question_id,
       tq.order_index
  from public.test_questions tq
 where (tq.test_id, tq.question_id) in (
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'd037789b-3e90-4dc1-98fb-aac61f5fa7ec'::uuid)  /* dvgmu-2016-p1-1.4:29 | тест local:t-orgchem-1.4 | order_index 28; оставляем dvgmu-2016-p1-1.4:28 (94844ec5-b269-493d-92de-365fc35143a5) */,
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'b258398b-ca9e-412e-ad53-51b9d3114484'::uuid)  /* dvgmu-2016-p1-1.4:30 | тест local:t-orgchem-1.4 | order_index 29; оставляем dvgmu-2016-p1-1.4:28 (94844ec5-b269-493d-92de-365fc35143a5) */,
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'e70b9069-bc52-431a-9fb5-94b433721e12'::uuid)  /* dvgmu-2016-p1-1.4:32 | тест local:t-orgchem-1.4 | order_index 31; оставляем dvgmu-2016-p1-1.4:28 (94844ec5-b269-493d-92de-365fc35143a5) */,
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, 'b6819acb-f56f-4b68-8479-ba4b07e3e968'::uuid)  /* dvgmu-2016-p1-3.5:68 | тест local:t-orgchem-3.5 | order_index 67; оставляем dvgmu-2016-p1-3.5:66 (ccd46595-e456-4420-b199-4e249e1ade78) */,
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '7b4af576-ff57-4b7c-b58c-3596919e2a95'::uuid)  /* dvgmu-2016-p1-3.5:70 | тест local:t-orgchem-3.5 | order_index 69; оставляем dvgmu-2016-p1-3.5:66 (ccd46595-e456-4420-b199-4e249e1ade78) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'ea09175b-4da1-4dc9-ad68-9347379e8ea8'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q67 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 62; оставляем manual:chemistry-alcohols-phenols-ethers:q65 (c4c4f192-d85e-4d90-acad-0d3239790bef) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1759372b-0bfe-422b-bca4-7afde6a31463'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q71 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 66; оставляем manual:chemistry-alcohols-phenols-ethers:q65 (c4c4f192-d85e-4d90-acad-0d3239790bef) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'e1864c66-77b8-4e52-af6a-9846e1d10eb5'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q68 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 63; оставляем manual:chemistry-alcohols-phenols-ethers:q66 (42fab547-f0e9-4248-9846-d8b479b775d8) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '83f032ca-15a3-4516-a64b-29ad38b6c3e8'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q70 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 65; оставляем manual:chemistry-alcohols-phenols-ethers:q66 (42fab547-f0e9-4248-9846-d8b479b775d8) */,
  ('35497f1c-f440-48e9-bbfd-442c9c69a812'::uuid, '6130a1a2-c5b9-41e8-8d73-678e28b6929d'::uuid)  /* chem-archive:t-aminy-i-azokrasiteli:42 | тест chem-archive:t-aminy-i-azokrasiteli | order_index 41; оставляем chem-archive:t-aminy-i-azokrasiteli:40 (43b540ca-e9e0-4159-885e-163a490a5e54) */,
  ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a'::uuid, 'accd91f4-7b28-4911-8850-0501ac83fd93'::uuid)  /* portal_mc:chem-archive-l8:II-166 | тест portal_mc_test:chem-archive-l8 | order_index 15; оставляем portal_mc:chem-archive-l8:II-140 (3ab79a4a-4cdf-46ae-b92e-b826b52f0032) */,
  ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '68cbe527-0558-46c8-9c33-f01e423203ca'::uuid)  /* phys_mcq:4c76e79a3300 | тест phys_full:physiology | order_index 154; оставляем phys_mcq:f72362ae8412 (50df7b2b-664f-4b1f-8791-41cf78f532a5) */,
  ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '9936af87-cae2-4e1a-ae8a-6baf48c21d98'::uuid)  /* phys_mcq:2dd47ec9678e | тест phys_full:physiology | order_index 155; оставляем phys_mcq:21d85bf14d64 (01da2243-87f2-46ba-b4a4-28dffe20c9cc) */,
  ('69084157-c97f-4244-b15f-79604be0ac44'::uuid, '00b7ca51-01e1-4f63-bbe6-706c2109e397'::uuid)  /* portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:8 | тест portal_mc_test:organic-part1-kislotnost-i-osnovnost-organiche | order_index 7; оставляем portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:12 (f370d779-393d-41b1-ba3f-c2d675677254) */,
  ('03b0082e-1587-5245-ac3d-a15694d7649f'::uuid, '1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb'::uuid)  /* methodichka:3.1:34 | тест local:t-orgchem-3.1 | order_index 0; оставляем dvgmu-2016-p1-1.1:50 (28ebe4f7-ed8c-4258-b143-4de2edd98f7b) */,
  ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, 'b9eb31dd-3f3e-49e2-a693-167b047cd697'::uuid)  /* dvgmu-2016-p1-3.3:22 | тест local:t-orgchem-3.3 | order_index 21; оставляем dvgmu-2016-p1-3.3:21 (459b7cb6-47f8-4c8d-b05d-a2a53eeb392b) */,
  ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, '84af36c6-576e-4c2b-8127-a0cb9c3f5091'::uuid)  /* dvgmu-2016-p1-3.3:24 | тест local:t-orgchem-3.3 | order_index 23; оставляем dvgmu-2016-p1-3.3:23 (cb7a00ee-9b28-4a66-b9ba-488fb3e831b7) */,
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '4e2cfa45-8679-44a3-9545-f7c7250ad601'::uuid)  /* dvgmu-2016-p1-3.5:71 | тест local:t-orgchem-3.5 | order_index 70; оставляем dvgmu-2016-p1-3.5:67 (19b160c1-f4e4-4577-a5ad-e394b9b777da) */,
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '0aa2e0a0-fe03-4d7f-884f-bde36b39337e'::uuid)  /* dvgmu-2016-p1-3.5:51 | тест local:t-orgchem-3.5 | order_index 0; оставляем dvgmu-2016-p1-3.5:47 (1ba57caa-24d6-4760-8abd-20fbe6f2da9f) */,
  ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, 'ab69d05c-985b-44aa-9931-b1b04912765a'::uuid)  /* methodichka:3.6:34 | тест local:t-orgchem-3.6 | order_index 0; оставляем methodichka:3.6:33 (b8d1e64c-dce3-4e6e-a8ef-510117d8e224) */,
  ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, '11155fe7-5439-403a-94c8-88a77b8983ed'::uuid)  /* methodichka:3.6:40 | тест local:t-orgchem-3.6 | order_index 0; оставляем dvgmu-2016-p1-3.6:40 (382c79a5-84a9-4bb5-a982-3b0217e599bf) */,
  ('376a562f-d515-5545-9357-530cd766fc70'::uuid, 'd164b793-92b3-4d55-8d76-ea500068a4aa'::uuid)  /* dvgmu-2016-p1-3.8:63 | тест local:t-orgchem-3.8 | order_index 0; оставляем dvgmu-2016-p1-3.8:61 (e3465a60-28eb-4c67-82d8-14f3943c7a8f) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '0ef9c7bb-6341-407a-97be-e0bb50b2e2b7'::uuid)  /* legacy_ticks:2a3994e0c1fe | тест full:legacy_ticks | order_index 57; оставляем legacy_ticks:45 (262eb580-e395-4cea-9837-1204ff2f45b2) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2'::uuid)  /* legacy_ticks:ef86e9086564 | тест full:legacy_ticks | order_index 235; оставляем legacy_ticks:27 (639e9744-18f5-4da2-8388-22bad0adb436) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '94237bb5-681f-4bad-9fa6-88e7b2cd7590'::uuid)  /* legacy_ticks:26bb2a9c46ad | тест full:legacy_ticks | order_index 49; оставляем legacy_ticks:34 (20d54a89-fb14-4fa2-a87b-fee5f106d417) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '1c8356e5-e648-42c0-86fb-33e1caf3254a'::uuid)  /* legacy_ticks:3cfd91f0df8a | тест full:legacy_ticks | order_index 82; оставляем legacy_ticks:15 (5341c1b0-898e-427f-b605-604cb558fa3c) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c0e28062-2a07-486a-b7ff-6051e4940fde'::uuid)  /* legacy_ticks:82639de091ec | тест full:legacy_ticks | order_index 157; оставляем legacy_ticks:49 (956de46f-da5c-4a8e-83a2-2b077a72ed3a) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '4c329e08-2c48-431a-9cd4-84246fa2b376'::uuid)  /* legacy_ticks:82d81e46737c | тест full:legacy_ticks | order_index 158; оставляем legacy_ticks:38 (f573dd39-1a95-410d-b11c-f3d56a2227be) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'cbed0591-d5b2-47b1-979f-787c2843826b'::uuid)  /* legacy_ticks:592d35b11796 | тест full:legacy_ticks | order_index 123; оставляем legacy_ticks:11 (be8e1cfb-8e5f-47e6-a7e3-f60f5c34c7f0) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '40b53a8c-8fc6-40e5-baff-a5c374ee2350'::uuid)  /* legacy_ticks:2c31e97542bf | тест full:legacy_ticks | order_index 60; оставляем legacy_ticks:42 (87022f9c-b3be-440c-8d6d-0d9d561791fc) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1'::uuid)  /* legacy_ticks:5dc263c9328c | тест full:legacy_ticks | order_index 127; оставляем legacy_ticks:31 (a288d7e0-9334-44e6-a677-713c26a4b42e) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '5b059dbc-c23f-46ea-b007-8e6669723177'::uuid)  /* legacy_ticks:3b818e16c559 | тест full:legacy_ticks | order_index 78; оставляем legacy_ticks:19 (38f45695-7768-4935-b743-33bc6742c2e9) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'b0ac6074-4c1f-44d5-a114-b6fc70b012b2'::uuid)  /* legacy_ticks:b63ebb666af2 | тест full:legacy_ticks | order_index 204; оставляем legacy_ticks:23 (867c1466-ae67-4ae3-9853-9697f025f642) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c6e5e2e1-7dae-42e6-9d57-115276ff351a'::uuid)  /* legacy_ticks:11b084e42ed5 | тест full:legacy_ticks | order_index 18; оставляем legacy_ticks:54 (77c2672f-adff-492f-b0a8-abf3f20f1760) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'c6a7b32b-dbfa-4434-aee1-9f9064217bc4'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q15 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 12; оставляем manual:chemistry-alcohols-phenols-ethers:q03 (d595cf4d-019d-4562-9a05-76bdd2b2d121) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '616e6343-35e7-417d-be36-587a5bb627de'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q55 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 50; оставляем manual:chemistry-alcohols-phenols-ethers:q43 (a56bf6a4-5d3b-4972-aa8b-5635836b1b5e) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1818a89b-8d4a-456f-857e-43c36eae2079'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q53 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 49; оставляем manual:chemistry-alcohols-phenols-ethers:q45 (c86952b5-b18a-48f8-9d8a-50dec0ea31c8) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '97d778c4-f741-4db2-9ce1-cdfcf4adc1a6'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q50 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 46; оставляем manual:chemistry-alcohols-phenols-ethers:q46 (3c7d2932-440a-4737-b20d-a20579270b4b) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '3de0914e-2667-4c2c-9fce-2d58c96d2d15'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q49 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 45; оставляем manual:chemistry-alcohols-phenols-ethers:q47 (5fe492e8-9edd-4c27-89eb-0836bf887558) */
       )
   and not exists (
         select 1
           from public._backup_test_questions_dup_in_test_332 b
          where b.test_id = tq.test_id
            and b.question_id = tq.question_id
       );

-- -----------------------------------------------------------------------------
-- PREFLIGHT 1 (только чтение): счётчики до изменений.
-- Ожидается:
--   pairs_now = 39;
--   dup_groups = 34; links_in_dup_groups = 73;
--   total_links_before = 15986 — запомнить: после delete должно стать
--   15986 - 39 = 15947.
-- -----------------------------------------------------------------------------
with pair_ids(test_id, question_id) as (values
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'd037789b-3e90-4dc1-98fb-aac61f5fa7ec'::uuid),
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'b258398b-ca9e-412e-ad53-51b9d3114484'::uuid),
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'e70b9069-bc52-431a-9fb5-94b433721e12'::uuid),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, 'b6819acb-f56f-4b68-8479-ba4b07e3e968'::uuid),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '7b4af576-ff57-4b7c-b58c-3596919e2a95'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'ea09175b-4da1-4dc9-ad68-9347379e8ea8'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1759372b-0bfe-422b-bca4-7afde6a31463'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'e1864c66-77b8-4e52-af6a-9846e1d10eb5'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '83f032ca-15a3-4516-a64b-29ad38b6c3e8'::uuid),
  ('35497f1c-f440-48e9-bbfd-442c9c69a812'::uuid, '6130a1a2-c5b9-41e8-8d73-678e28b6929d'::uuid),
  ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a'::uuid, 'accd91f4-7b28-4911-8850-0501ac83fd93'::uuid),
  ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '68cbe527-0558-46c8-9c33-f01e423203ca'::uuid),
  ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '9936af87-cae2-4e1a-ae8a-6baf48c21d98'::uuid),
  ('69084157-c97f-4244-b15f-79604be0ac44'::uuid, '00b7ca51-01e1-4f63-bbe6-706c2109e397'::uuid),
  ('03b0082e-1587-5245-ac3d-a15694d7649f'::uuid, '1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb'::uuid),
  ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, 'b9eb31dd-3f3e-49e2-a693-167b047cd697'::uuid),
  ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, '84af36c6-576e-4c2b-8127-a0cb9c3f5091'::uuid),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '4e2cfa45-8679-44a3-9545-f7c7250ad601'::uuid),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '0aa2e0a0-fe03-4d7f-884f-bde36b39337e'::uuid),
  ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, 'ab69d05c-985b-44aa-9931-b1b04912765a'::uuid),
  ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, '11155fe7-5439-403a-94c8-88a77b8983ed'::uuid),
  ('376a562f-d515-5545-9357-530cd766fc70'::uuid, 'd164b793-92b3-4d55-8d76-ea500068a4aa'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '0ef9c7bb-6341-407a-97be-e0bb50b2e2b7'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '94237bb5-681f-4bad-9fa6-88e7b2cd7590'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '1c8356e5-e648-42c0-86fb-33e1caf3254a'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c0e28062-2a07-486a-b7ff-6051e4940fde'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '4c329e08-2c48-431a-9cd4-84246fa2b376'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'cbed0591-d5b2-47b1-979f-787c2843826b'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '40b53a8c-8fc6-40e5-baff-a5c374ee2350'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '5b059dbc-c23f-46ea-b007-8e6669723177'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'b0ac6074-4c1f-44d5-a114-b6fc70b012b2'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c6e5e2e1-7dae-42e6-9d57-115276ff351a'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'c6a7b32b-dbfa-4434-aee1-9f9064217bc4'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '616e6343-35e7-417d-be36-587a5bb627de'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1818a89b-8d4a-456f-857e-43c36eae2079'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '97d778c4-f741-4db2-9ce1-cdfcf4adc1a6'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '3de0914e-2667-4c2c-9fce-2d58c96d2d15'::uuid)
),
dup_groups as (
  select t.id as test_id, md5(q.text_key) as tk, btrim(q.answer) as ans, q.media::text as med, count(*) as c
    from public.test_questions tq
    join public.tests t on t.id = tq.test_id
    join public.questions q on q.id = tq.question_id
   where t.is_published and t.archived_at is null
     and q.is_published and q.archived_at is null
     and q.text_key is not null
   group by t.id, md5(q.text_key), btrim(q.answer), q.media::text
  having count(*) > 1
)
select (select count(*)::int from public.test_questions tq join pair_ids p on p.test_id = tq.test_id and p.question_id = tq.question_id) as pairs_now,
       (select count(*)::int from dup_groups)                     as dup_groups,
       (select coalesce(sum(c), 0)::int from dup_groups)          as links_in_dup_groups,
       (select count(distinct test_id)::int from dup_groups)      as dup_tests,
       (select count(*)::int from public.test_questions)          as total_links_before;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 2 (только чтение): сверка 39 пар «удаляем → оставляем».
-- Ожидается 39 строк: у каждой пары same_text_key = true,
-- same_answer = true, same_media = true, drop_present = true,
-- keep_present = true. Если любой флаг false — остановиться и разобраться
-- (guard ниже это тоже ловит).
-- -----------------------------------------------------------------------------
with pairs(test_id, drop_id, drop_key, keep_id, keep_key) as (values
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'd037789b-3e90-4dc1-98fb-aac61f5fa7ec'::uuid, 'dvgmu-2016-p1-1.4:29', '94844ec5-b269-493d-92de-365fc35143a5'::uuid, 'dvgmu-2016-p1-1.4:28'),
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'b258398b-ca9e-412e-ad53-51b9d3114484'::uuid, 'dvgmu-2016-p1-1.4:30', '94844ec5-b269-493d-92de-365fc35143a5'::uuid, 'dvgmu-2016-p1-1.4:28'),
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'e70b9069-bc52-431a-9fb5-94b433721e12'::uuid, 'dvgmu-2016-p1-1.4:32', '94844ec5-b269-493d-92de-365fc35143a5'::uuid, 'dvgmu-2016-p1-1.4:28'),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, 'b6819acb-f56f-4b68-8479-ba4b07e3e968'::uuid, 'dvgmu-2016-p1-3.5:68', 'ccd46595-e456-4420-b199-4e249e1ade78'::uuid, 'dvgmu-2016-p1-3.5:66'),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '7b4af576-ff57-4b7c-b58c-3596919e2a95'::uuid, 'dvgmu-2016-p1-3.5:70', 'ccd46595-e456-4420-b199-4e249e1ade78'::uuid, 'dvgmu-2016-p1-3.5:66'),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'ea09175b-4da1-4dc9-ad68-9347379e8ea8'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q67', 'c4c4f192-d85e-4d90-acad-0d3239790bef'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q65'),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1759372b-0bfe-422b-bca4-7afde6a31463'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q71', 'c4c4f192-d85e-4d90-acad-0d3239790bef'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q65'),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'e1864c66-77b8-4e52-af6a-9846e1d10eb5'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q68', '42fab547-f0e9-4248-9846-d8b479b775d8'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q66'),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '83f032ca-15a3-4516-a64b-29ad38b6c3e8'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q70', '42fab547-f0e9-4248-9846-d8b479b775d8'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q66'),
  ('35497f1c-f440-48e9-bbfd-442c9c69a812'::uuid, '6130a1a2-c5b9-41e8-8d73-678e28b6929d'::uuid, 'chem-archive:t-aminy-i-azokrasiteli:42', '43b540ca-e9e0-4159-885e-163a490a5e54'::uuid, 'chem-archive:t-aminy-i-azokrasiteli:40'),
  ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a'::uuid, 'accd91f4-7b28-4911-8850-0501ac83fd93'::uuid, 'portal_mc:chem-archive-l8:II-166', '3ab79a4a-4cdf-46ae-b92e-b826b52f0032'::uuid, 'portal_mc:chem-archive-l8:II-140'),
  ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '68cbe527-0558-46c8-9c33-f01e423203ca'::uuid, 'phys_mcq:4c76e79a3300', '50df7b2b-664f-4b1f-8791-41cf78f532a5'::uuid, 'phys_mcq:f72362ae8412'),
  ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '9936af87-cae2-4e1a-ae8a-6baf48c21d98'::uuid, 'phys_mcq:2dd47ec9678e', '01da2243-87f2-46ba-b4a4-28dffe20c9cc'::uuid, 'phys_mcq:21d85bf14d64'),
  ('69084157-c97f-4244-b15f-79604be0ac44'::uuid, '00b7ca51-01e1-4f63-bbe6-706c2109e397'::uuid, 'portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:8', 'f370d779-393d-41b1-ba3f-c2d675677254'::uuid, 'portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:12'),
  ('03b0082e-1587-5245-ac3d-a15694d7649f'::uuid, '1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb'::uuid, 'methodichka:3.1:34', '28ebe4f7-ed8c-4258-b143-4de2edd98f7b'::uuid, 'dvgmu-2016-p1-1.1:50'),
  ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, 'b9eb31dd-3f3e-49e2-a693-167b047cd697'::uuid, 'dvgmu-2016-p1-3.3:22', '459b7cb6-47f8-4c8d-b05d-a2a53eeb392b'::uuid, 'dvgmu-2016-p1-3.3:21'),
  ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, '84af36c6-576e-4c2b-8127-a0cb9c3f5091'::uuid, 'dvgmu-2016-p1-3.3:24', 'cb7a00ee-9b28-4a66-b9ba-488fb3e831b7'::uuid, 'dvgmu-2016-p1-3.3:23'),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '4e2cfa45-8679-44a3-9545-f7c7250ad601'::uuid, 'dvgmu-2016-p1-3.5:71', '19b160c1-f4e4-4577-a5ad-e394b9b777da'::uuid, 'dvgmu-2016-p1-3.5:67'),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '0aa2e0a0-fe03-4d7f-884f-bde36b39337e'::uuid, 'dvgmu-2016-p1-3.5:51', '1ba57caa-24d6-4760-8abd-20fbe6f2da9f'::uuid, 'dvgmu-2016-p1-3.5:47'),
  ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, 'ab69d05c-985b-44aa-9931-b1b04912765a'::uuid, 'methodichka:3.6:34', 'b8d1e64c-dce3-4e6e-a8ef-510117d8e224'::uuid, 'methodichka:3.6:33'),
  ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, '11155fe7-5439-403a-94c8-88a77b8983ed'::uuid, 'methodichka:3.6:40', '382c79a5-84a9-4bb5-a982-3b0217e599bf'::uuid, 'dvgmu-2016-p1-3.6:40'),
  ('376a562f-d515-5545-9357-530cd766fc70'::uuid, 'd164b793-92b3-4d55-8d76-ea500068a4aa'::uuid, 'dvgmu-2016-p1-3.8:63', 'e3465a60-28eb-4c67-82d8-14f3943c7a8f'::uuid, 'dvgmu-2016-p1-3.8:61'),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '0ef9c7bb-6341-407a-97be-e0bb50b2e2b7'::uuid, 'legacy_ticks:2a3994e0c1fe', '262eb580-e395-4cea-9837-1204ff2f45b2'::uuid, 'legacy_ticks:45'),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2'::uuid, 'legacy_ticks:ef86e9086564', '639e9744-18f5-4da2-8388-22bad0adb436'::uuid, 'legacy_ticks:27'),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '94237bb5-681f-4bad-9fa6-88e7b2cd7590'::uuid, 'legacy_ticks:26bb2a9c46ad', '20d54a89-fb14-4fa2-a87b-fee5f106d417'::uuid, 'legacy_ticks:34'),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '1c8356e5-e648-42c0-86fb-33e1caf3254a'::uuid, 'legacy_ticks:3cfd91f0df8a', '5341c1b0-898e-427f-b605-604cb558fa3c'::uuid, 'legacy_ticks:15'),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c0e28062-2a07-486a-b7ff-6051e4940fde'::uuid, 'legacy_ticks:82639de091ec', '956de46f-da5c-4a8e-83a2-2b077a72ed3a'::uuid, 'legacy_ticks:49'),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '4c329e08-2c48-431a-9cd4-84246fa2b376'::uuid, 'legacy_ticks:82d81e46737c', 'f573dd39-1a95-410d-b11c-f3d56a2227be'::uuid, 'legacy_ticks:38'),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'cbed0591-d5b2-47b1-979f-787c2843826b'::uuid, 'legacy_ticks:592d35b11796', 'be8e1cfb-8e5f-47e6-a7e3-f60f5c34c7f0'::uuid, 'legacy_ticks:11'),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '40b53a8c-8fc6-40e5-baff-a5c374ee2350'::uuid, 'legacy_ticks:2c31e97542bf', '87022f9c-b3be-440c-8d6d-0d9d561791fc'::uuid, 'legacy_ticks:42'),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1'::uuid, 'legacy_ticks:5dc263c9328c', 'a288d7e0-9334-44e6-a677-713c26a4b42e'::uuid, 'legacy_ticks:31'),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '5b059dbc-c23f-46ea-b007-8e6669723177'::uuid, 'legacy_ticks:3b818e16c559', '38f45695-7768-4935-b743-33bc6742c2e9'::uuid, 'legacy_ticks:19'),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'b0ac6074-4c1f-44d5-a114-b6fc70b012b2'::uuid, 'legacy_ticks:b63ebb666af2', '867c1466-ae67-4ae3-9853-9697f025f642'::uuid, 'legacy_ticks:23'),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c6e5e2e1-7dae-42e6-9d57-115276ff351a'::uuid, 'legacy_ticks:11b084e42ed5', '77c2672f-adff-492f-b0a8-abf3f20f1760'::uuid, 'legacy_ticks:54'),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'c6a7b32b-dbfa-4434-aee1-9f9064217bc4'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q15', 'd595cf4d-019d-4562-9a05-76bdd2b2d121'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q03'),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '616e6343-35e7-417d-be36-587a5bb627de'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q55', 'a56bf6a4-5d3b-4972-aa8b-5635836b1b5e'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q43'),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1818a89b-8d4a-456f-857e-43c36eae2079'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q53', 'c86952b5-b18a-48f8-9d8a-50dec0ea31c8'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q45'),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '97d778c4-f741-4db2-9ce1-cdfcf4adc1a6'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q50', '3c7d2932-440a-4737-b20d-a20579270b4b'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q46'),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '3de0914e-2667-4c2c-9fce-2d58c96d2d15'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q49', '5fe492e8-9edd-4c27-89eb-0836bf887558'::uuid, 'manual:chemistry-alcohols-phenols-ethers:q47')
)
select p.test_id,
       p.drop_key,
       qd.source_key                                              as drop_source_key,
       p.keep_key,
       qk.source_key                                              as keep_source_key,
       tq_d.order_index                                           as drop_order_index,
       tq_k.order_index                                           as keep_order_index,
       (md5(qd.text_key) = md5(qk.text_key))                      as same_text_key,
       (btrim(qd.answer) = btrim(qk.answer))                      as same_answer,
       (qd.media::text = qk.media::text)                          as same_media,
       (tq_d.question_id is not null)                             as drop_present,
       (tq_k.question_id is not null)                             as keep_present
  from pairs p
  join public.tests t on t.id = p.test_id
  join public.questions qd on qd.id = p.drop_id
  join public.questions qk on qk.id = p.keep_id
  left join public.test_questions tq_d on tq_d.test_id = p.test_id and tq_d.question_id = p.drop_id
  left join public.test_questions tq_k on tq_k.test_id = p.test_id and tq_k.question_id = p.keep_id
 order by t.title, p.keep_key, p.drop_key;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 3 (только чтение): сколько связей у 39 удаляемых вопросов
-- всего и в скольких из 12 затронутых тестов. Ожидается: у части вопросов
-- есть и другие связи (другие тесты/варианты) — они НЕ удаляются, DELETE идёт
-- по паре (test_id, question_id).
-- -----------------------------------------------------------------------------
with drops(question_id) as (values
  ('d037789b-3e90-4dc1-98fb-aac61f5fa7ec'::uuid),
  ('b258398b-ca9e-412e-ad53-51b9d3114484'::uuid),
  ('e70b9069-bc52-431a-9fb5-94b433721e12'::uuid),
  ('b6819acb-f56f-4b68-8479-ba4b07e3e968'::uuid),
  ('7b4af576-ff57-4b7c-b58c-3596919e2a95'::uuid),
  ('ea09175b-4da1-4dc9-ad68-9347379e8ea8'::uuid),
  ('1759372b-0bfe-422b-bca4-7afde6a31463'::uuid),
  ('e1864c66-77b8-4e52-af6a-9846e1d10eb5'::uuid),
  ('83f032ca-15a3-4516-a64b-29ad38b6c3e8'::uuid),
  ('6130a1a2-c5b9-41e8-8d73-678e28b6929d'::uuid),
  ('accd91f4-7b28-4911-8850-0501ac83fd93'::uuid),
  ('68cbe527-0558-46c8-9c33-f01e423203ca'::uuid),
  ('9936af87-cae2-4e1a-ae8a-6baf48c21d98'::uuid),
  ('00b7ca51-01e1-4f63-bbe6-706c2109e397'::uuid),
  ('1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb'::uuid),
  ('b9eb31dd-3f3e-49e2-a693-167b047cd697'::uuid),
  ('84af36c6-576e-4c2b-8127-a0cb9c3f5091'::uuid),
  ('4e2cfa45-8679-44a3-9545-f7c7250ad601'::uuid),
  ('0aa2e0a0-fe03-4d7f-884f-bde36b39337e'::uuid),
  ('ab69d05c-985b-44aa-9931-b1b04912765a'::uuid),
  ('11155fe7-5439-403a-94c8-88a77b8983ed'::uuid),
  ('d164b793-92b3-4d55-8d76-ea500068a4aa'::uuid),
  ('0ef9c7bb-6341-407a-97be-e0bb50b2e2b7'::uuid),
  ('e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2'::uuid),
  ('94237bb5-681f-4bad-9fa6-88e7b2cd7590'::uuid),
  ('1c8356e5-e648-42c0-86fb-33e1caf3254a'::uuid),
  ('c0e28062-2a07-486a-b7ff-6051e4940fde'::uuid),
  ('4c329e08-2c48-431a-9cd4-84246fa2b376'::uuid),
  ('cbed0591-d5b2-47b1-979f-787c2843826b'::uuid),
  ('40b53a8c-8fc6-40e5-baff-a5c374ee2350'::uuid),
  ('ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1'::uuid),
  ('5b059dbc-c23f-46ea-b007-8e6669723177'::uuid),
  ('b0ac6074-4c1f-44d5-a114-b6fc70b012b2'::uuid),
  ('c6e5e2e1-7dae-42e6-9d57-115276ff351a'::uuid),
  ('c6a7b32b-dbfa-4434-aee1-9f9064217bc4'::uuid),
  ('616e6343-35e7-417d-be36-587a5bb627de'::uuid),
  ('1818a89b-8d4a-456f-857e-43c36eae2079'::uuid),
  ('97d778c4-f741-4db2-9ce1-cdfcf4adc1a6'::uuid),
  ('3de0914e-2667-4c2c-9fce-2d58c96d2d15'::uuid)
),
test_ids(test_id) as (values
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid),
  ('35497f1c-f440-48e9-bbfd-442c9c69a812'::uuid),
  ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a'::uuid),
  ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid),
  ('69084157-c97f-4244-b15f-79604be0ac44'::uuid),
  ('03b0082e-1587-5245-ac3d-a15694d7649f'::uuid),
  ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid),
  ('0556a114-e018-5fee-b09c-177a40e85919'::uuid),
  ('376a562f-d515-5545-9357-530cd766fc70'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid)
)
select q.id                                                      as question_id,
       q.source_key,
       count(*)::int                                             as links_total,
       count(*) filter (where tq.test_id in (select test_id from test_ids))::int as links_in_target_tests
  from drops d
  join public.questions q on q.id = d.question_id
  join public.test_questions tq on tq.question_id = q.id
 group by q.id, q.source_key
 order by q.source_key;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 4: guard. 39 пар — первый прогон; 0 — миграция уже применена
-- (идемпотентный повтор, delete ниже удалит 0 строк); любое другое число —
-- остановка ДО DELETE с точным сообщением. Плюс проверка счётчиков
-- (34 группы / 73 связи в группах / 15986 связей всего до, 15947 после)
-- и инварианта «одинаковые text_key, answer и media» для всех 39 пар.
-- -----------------------------------------------------------------------------
do $$
declare
  n_pairs int;
  n_groups int;
  n_links_in_groups int;
  n_total int;
  n_invariant int;
begin
  select count(*)::int into n_pairs
    from public.test_questions tq
   where (tq.test_id, tq.question_id) in (
           ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'd037789b-3e90-4dc1-98fb-aac61f5fa7ec'::uuid),
           ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'b258398b-ca9e-412e-ad53-51b9d3114484'::uuid),
           ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'e70b9069-bc52-431a-9fb5-94b433721e12'::uuid),
           ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, 'b6819acb-f56f-4b68-8479-ba4b07e3e968'::uuid),
           ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '7b4af576-ff57-4b7c-b58c-3596919e2a95'::uuid),
           ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'ea09175b-4da1-4dc9-ad68-9347379e8ea8'::uuid),
           ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1759372b-0bfe-422b-bca4-7afde6a31463'::uuid),
           ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'e1864c66-77b8-4e52-af6a-9846e1d10eb5'::uuid),
           ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '83f032ca-15a3-4516-a64b-29ad38b6c3e8'::uuid),
           ('35497f1c-f440-48e9-bbfd-442c9c69a812'::uuid, '6130a1a2-c5b9-41e8-8d73-678e28b6929d'::uuid),
           ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a'::uuid, 'accd91f4-7b28-4911-8850-0501ac83fd93'::uuid),
           ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '68cbe527-0558-46c8-9c33-f01e423203ca'::uuid),
           ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '9936af87-cae2-4e1a-ae8a-6baf48c21d98'::uuid),
           ('69084157-c97f-4244-b15f-79604be0ac44'::uuid, '00b7ca51-01e1-4f63-bbe6-706c2109e397'::uuid),
           ('03b0082e-1587-5245-ac3d-a15694d7649f'::uuid, '1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb'::uuid),
           ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, 'b9eb31dd-3f3e-49e2-a693-167b047cd697'::uuid),
           ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, '84af36c6-576e-4c2b-8127-a0cb9c3f5091'::uuid),
           ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '4e2cfa45-8679-44a3-9545-f7c7250ad601'::uuid),
           ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '0aa2e0a0-fe03-4d7f-884f-bde36b39337e'::uuid),
           ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, 'ab69d05c-985b-44aa-9931-b1b04912765a'::uuid),
           ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, '11155fe7-5439-403a-94c8-88a77b8983ed'::uuid),
           ('376a562f-d515-5545-9357-530cd766fc70'::uuid, 'd164b793-92b3-4d55-8d76-ea500068a4aa'::uuid),
           ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '0ef9c7bb-6341-407a-97be-e0bb50b2e2b7'::uuid),
           ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2'::uuid),
           ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '94237bb5-681f-4bad-9fa6-88e7b2cd7590'::uuid),
           ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '1c8356e5-e648-42c0-86fb-33e1caf3254a'::uuid),
           ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c0e28062-2a07-486a-b7ff-6051e4940fde'::uuid),
           ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '4c329e08-2c48-431a-9cd4-84246fa2b376'::uuid),
           ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'cbed0591-d5b2-47b1-979f-787c2843826b'::uuid),
           ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '40b53a8c-8fc6-40e5-baff-a5c374ee2350'::uuid),
           ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1'::uuid),
           ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '5b059dbc-c23f-46ea-b007-8e6669723177'::uuid),
           ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'b0ac6074-4c1f-44d5-a114-b6fc70b012b2'::uuid),
           ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c6e5e2e1-7dae-42e6-9d57-115276ff351a'::uuid),
           ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'c6a7b32b-dbfa-4434-aee1-9f9064217bc4'::uuid),
           ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '616e6343-35e7-417d-be36-587a5bb627de'::uuid),
           ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1818a89b-8d4a-456f-857e-43c36eae2079'::uuid),
           ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '97d778c4-f741-4db2-9ce1-cdfcf4adc1a6'::uuid),
           ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '3de0914e-2667-4c2c-9fce-2d58c96d2d15'::uuid)
         );

  select count(*)::int into n_total from public.test_questions;

  select count(*)::int, coalesce(sum(c), 0)::int into n_groups, n_links_in_groups
    from (
      select t.id, count(*) as c
        from public.test_questions tq
        join public.tests t on t.id = tq.test_id
        join public.questions q on q.id = tq.question_id
       where t.is_published and t.archived_at is null
         and q.is_published and q.archived_at is null
         and q.text_key is not null
       group by t.id, md5(q.text_key), btrim(q.answer), q.media::text
      having count(*) > 1
    ) d;

  if n_pairs = 0 then
    raise notice 'pack-332: дублирующих связей 0 — миграция уже применена, удалять нечего';
    if n_groups <> 0 or n_links_in_groups <> 0 then
      raise exception 'pack-332: связи удалены, но групп с дублями % / связей в них % вместо 0 / 0 — остановка, сверь состояние тестов', n_groups, n_links_in_groups;
    end if;
    if n_total <> 15947 then
      raise exception 'pack-332: связи удалены, но всего test_questions % вместо 15947 — остановка, сверь состояние', n_total;
    end if;
    return;
  end if;

  if n_pairs <> 39 then
    raise exception 'pack-332: ожидалось 39 дублирующих связей, найдено % — остановка до DELETE', n_pairs;
  end if;

  if n_groups <> 34 or n_links_in_groups <> 73 then
    raise exception 'pack-332: ожидалось 34 группы / 73 связи в группах, найдено % / % — остановка до DELETE', n_groups, n_links_in_groups;
  end if;

  if n_total <> 15986 then
    raise exception 'pack-332: ожидалось всего 15986 связей test_questions до DELETE, найдено % — остановка до DELETE', n_total;
  end if;

  select count(*)::int into n_invariant
    from (values
            ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'd037789b-3e90-4dc1-98fb-aac61f5fa7ec'::uuid, '94844ec5-b269-493d-92de-365fc35143a5'::uuid),
            ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'b258398b-ca9e-412e-ad53-51b9d3114484'::uuid, '94844ec5-b269-493d-92de-365fc35143a5'::uuid),
            ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'e70b9069-bc52-431a-9fb5-94b433721e12'::uuid, '94844ec5-b269-493d-92de-365fc35143a5'::uuid),
            ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, 'b6819acb-f56f-4b68-8479-ba4b07e3e968'::uuid, 'ccd46595-e456-4420-b199-4e249e1ade78'::uuid),
            ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '7b4af576-ff57-4b7c-b58c-3596919e2a95'::uuid, 'ccd46595-e456-4420-b199-4e249e1ade78'::uuid),
            ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'ea09175b-4da1-4dc9-ad68-9347379e8ea8'::uuid, 'c4c4f192-d85e-4d90-acad-0d3239790bef'::uuid),
            ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1759372b-0bfe-422b-bca4-7afde6a31463'::uuid, 'c4c4f192-d85e-4d90-acad-0d3239790bef'::uuid),
            ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'e1864c66-77b8-4e52-af6a-9846e1d10eb5'::uuid, '42fab547-f0e9-4248-9846-d8b479b775d8'::uuid),
            ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '83f032ca-15a3-4516-a64b-29ad38b6c3e8'::uuid, '42fab547-f0e9-4248-9846-d8b479b775d8'::uuid),
            ('35497f1c-f440-48e9-bbfd-442c9c69a812'::uuid, '6130a1a2-c5b9-41e8-8d73-678e28b6929d'::uuid, '43b540ca-e9e0-4159-885e-163a490a5e54'::uuid),
            ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a'::uuid, 'accd91f4-7b28-4911-8850-0501ac83fd93'::uuid, '3ab79a4a-4cdf-46ae-b92e-b826b52f0032'::uuid),
            ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '68cbe527-0558-46c8-9c33-f01e423203ca'::uuid, '50df7b2b-664f-4b1f-8791-41cf78f532a5'::uuid),
            ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '9936af87-cae2-4e1a-ae8a-6baf48c21d98'::uuid, '01da2243-87f2-46ba-b4a4-28dffe20c9cc'::uuid),
            ('69084157-c97f-4244-b15f-79604be0ac44'::uuid, '00b7ca51-01e1-4f63-bbe6-706c2109e397'::uuid, 'f370d779-393d-41b1-ba3f-c2d675677254'::uuid),
            ('03b0082e-1587-5245-ac3d-a15694d7649f'::uuid, '1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb'::uuid, '28ebe4f7-ed8c-4258-b143-4de2edd98f7b'::uuid),
            ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, 'b9eb31dd-3f3e-49e2-a693-167b047cd697'::uuid, '459b7cb6-47f8-4c8d-b05d-a2a53eeb392b'::uuid),
            ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, '84af36c6-576e-4c2b-8127-a0cb9c3f5091'::uuid, 'cb7a00ee-9b28-4a66-b9ba-488fb3e831b7'::uuid),
            ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '4e2cfa45-8679-44a3-9545-f7c7250ad601'::uuid, '19b160c1-f4e4-4577-a5ad-e394b9b777da'::uuid),
            ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '0aa2e0a0-fe03-4d7f-884f-bde36b39337e'::uuid, '1ba57caa-24d6-4760-8abd-20fbe6f2da9f'::uuid),
            ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, 'ab69d05c-985b-44aa-9931-b1b04912765a'::uuid, 'b8d1e64c-dce3-4e6e-a8ef-510117d8e224'::uuid),
            ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, '11155fe7-5439-403a-94c8-88a77b8983ed'::uuid, '382c79a5-84a9-4bb5-a982-3b0217e599bf'::uuid),
            ('376a562f-d515-5545-9357-530cd766fc70'::uuid, 'd164b793-92b3-4d55-8d76-ea500068a4aa'::uuid, 'e3465a60-28eb-4c67-82d8-14f3943c7a8f'::uuid),
            ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '0ef9c7bb-6341-407a-97be-e0bb50b2e2b7'::uuid, '262eb580-e395-4cea-9837-1204ff2f45b2'::uuid),
            ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2'::uuid, '639e9744-18f5-4da2-8388-22bad0adb436'::uuid),
            ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '94237bb5-681f-4bad-9fa6-88e7b2cd7590'::uuid, '20d54a89-fb14-4fa2-a87b-fee5f106d417'::uuid),
            ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '1c8356e5-e648-42c0-86fb-33e1caf3254a'::uuid, '5341c1b0-898e-427f-b605-604cb558fa3c'::uuid),
            ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c0e28062-2a07-486a-b7ff-6051e4940fde'::uuid, '956de46f-da5c-4a8e-83a2-2b077a72ed3a'::uuid),
            ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '4c329e08-2c48-431a-9cd4-84246fa2b376'::uuid, 'f573dd39-1a95-410d-b11c-f3d56a2227be'::uuid),
            ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'cbed0591-d5b2-47b1-979f-787c2843826b'::uuid, 'be8e1cfb-8e5f-47e6-a7e3-f60f5c34c7f0'::uuid),
            ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '40b53a8c-8fc6-40e5-baff-a5c374ee2350'::uuid, '87022f9c-b3be-440c-8d6d-0d9d561791fc'::uuid),
            ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1'::uuid, 'a288d7e0-9334-44e6-a677-713c26a4b42e'::uuid),
            ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '5b059dbc-c23f-46ea-b007-8e6669723177'::uuid, '38f45695-7768-4935-b743-33bc6742c2e9'::uuid),
            ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'b0ac6074-4c1f-44d5-a114-b6fc70b012b2'::uuid, '867c1466-ae67-4ae3-9853-9697f025f642'::uuid),
            ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c6e5e2e1-7dae-42e6-9d57-115276ff351a'::uuid, '77c2672f-adff-492f-b0a8-abf3f20f1760'::uuid),
            ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'c6a7b32b-dbfa-4434-aee1-9f9064217bc4'::uuid, 'd595cf4d-019d-4562-9a05-76bdd2b2d121'::uuid),
            ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '616e6343-35e7-417d-be36-587a5bb627de'::uuid, 'a56bf6a4-5d3b-4972-aa8b-5635836b1b5e'::uuid),
            ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1818a89b-8d4a-456f-857e-43c36eae2079'::uuid, 'c86952b5-b18a-48f8-9d8a-50dec0ea31c8'::uuid),
            ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '97d778c4-f741-4db2-9ce1-cdfcf4adc1a6'::uuid, '3c7d2932-440a-4737-b20d-a20579270b4b'::uuid),
            ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '3de0914e-2667-4c2c-9fce-2d58c96d2d15'::uuid, '5fe492e8-9edd-4c27-89eb-0836bf887558'::uuid)
         ) as v(test_id, drop_id, keep_id)
    join public.test_questions td on td.test_id = v.test_id and td.question_id = v.drop_id
    join public.test_questions tk on tk.test_id = v.test_id and tk.question_id = v.keep_id
    join public.questions qd on qd.id = v.drop_id
    join public.questions qk on qk.id = v.keep_id
   where md5(qd.text_key) = md5(qk.text_key)
     and btrim(qd.answer) = btrim(qk.answer)
     and qd.media::text = qk.media::text;
  if n_invariant <> 39 then
    raise exception 'pack-332: инвариант «одинаковые text_key, answer и media» выполнен только для % из 39 пар — вопросы изменились, остановка до DELETE', n_invariant;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. DELETE: ровно 39 пар (test_id, question_id) — по одной «лишней»
-- связи на группу (кроме оставленной). Ожидаемый rowCount: DELETE 39
-- (при повторном прогоне — DELETE 0).
-- -----------------------------------------------------------------------------
delete from public.test_questions
 where (test_id, question_id) in (
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'd037789b-3e90-4dc1-98fb-aac61f5fa7ec'::uuid)  /* dvgmu-2016-p1-1.4:29 | тест local:t-orgchem-1.4 | order_index 28; оставляем dvgmu-2016-p1-1.4:28 (94844ec5-b269-493d-92de-365fc35143a5) */,
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'b258398b-ca9e-412e-ad53-51b9d3114484'::uuid)  /* dvgmu-2016-p1-1.4:30 | тест local:t-orgchem-1.4 | order_index 29; оставляем dvgmu-2016-p1-1.4:28 (94844ec5-b269-493d-92de-365fc35143a5) */,
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'e70b9069-bc52-431a-9fb5-94b433721e12'::uuid)  /* dvgmu-2016-p1-1.4:32 | тест local:t-orgchem-1.4 | order_index 31; оставляем dvgmu-2016-p1-1.4:28 (94844ec5-b269-493d-92de-365fc35143a5) */,
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, 'b6819acb-f56f-4b68-8479-ba4b07e3e968'::uuid)  /* dvgmu-2016-p1-3.5:68 | тест local:t-orgchem-3.5 | order_index 67; оставляем dvgmu-2016-p1-3.5:66 (ccd46595-e456-4420-b199-4e249e1ade78) */,
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '7b4af576-ff57-4b7c-b58c-3596919e2a95'::uuid)  /* dvgmu-2016-p1-3.5:70 | тест local:t-orgchem-3.5 | order_index 69; оставляем dvgmu-2016-p1-3.5:66 (ccd46595-e456-4420-b199-4e249e1ade78) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'ea09175b-4da1-4dc9-ad68-9347379e8ea8'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q67 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 62; оставляем manual:chemistry-alcohols-phenols-ethers:q65 (c4c4f192-d85e-4d90-acad-0d3239790bef) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1759372b-0bfe-422b-bca4-7afde6a31463'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q71 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 66; оставляем manual:chemistry-alcohols-phenols-ethers:q65 (c4c4f192-d85e-4d90-acad-0d3239790bef) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'e1864c66-77b8-4e52-af6a-9846e1d10eb5'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q68 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 63; оставляем manual:chemistry-alcohols-phenols-ethers:q66 (42fab547-f0e9-4248-9846-d8b479b775d8) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '83f032ca-15a3-4516-a64b-29ad38b6c3e8'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q70 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 65; оставляем manual:chemistry-alcohols-phenols-ethers:q66 (42fab547-f0e9-4248-9846-d8b479b775d8) */,
  ('35497f1c-f440-48e9-bbfd-442c9c69a812'::uuid, '6130a1a2-c5b9-41e8-8d73-678e28b6929d'::uuid)  /* chem-archive:t-aminy-i-azokrasiteli:42 | тест chem-archive:t-aminy-i-azokrasiteli | order_index 41; оставляем chem-archive:t-aminy-i-azokrasiteli:40 (43b540ca-e9e0-4159-885e-163a490a5e54) */,
  ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a'::uuid, 'accd91f4-7b28-4911-8850-0501ac83fd93'::uuid)  /* portal_mc:chem-archive-l8:II-166 | тест portal_mc_test:chem-archive-l8 | order_index 15; оставляем portal_mc:chem-archive-l8:II-140 (3ab79a4a-4cdf-46ae-b92e-b826b52f0032) */,
  ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '68cbe527-0558-46c8-9c33-f01e423203ca'::uuid)  /* phys_mcq:4c76e79a3300 | тест phys_full:physiology | order_index 154; оставляем phys_mcq:f72362ae8412 (50df7b2b-664f-4b1f-8791-41cf78f532a5) */,
  ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '9936af87-cae2-4e1a-ae8a-6baf48c21d98'::uuid)  /* phys_mcq:2dd47ec9678e | тест phys_full:physiology | order_index 155; оставляем phys_mcq:21d85bf14d64 (01da2243-87f2-46ba-b4a4-28dffe20c9cc) */,
  ('69084157-c97f-4244-b15f-79604be0ac44'::uuid, '00b7ca51-01e1-4f63-bbe6-706c2109e397'::uuid)  /* portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:8 | тест portal_mc_test:organic-part1-kislotnost-i-osnovnost-organiche | order_index 7; оставляем portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:12 (f370d779-393d-41b1-ba3f-c2d675677254) */,
  ('03b0082e-1587-5245-ac3d-a15694d7649f'::uuid, '1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb'::uuid)  /* methodichka:3.1:34 | тест local:t-orgchem-3.1 | order_index 0; оставляем dvgmu-2016-p1-1.1:50 (28ebe4f7-ed8c-4258-b143-4de2edd98f7b) */,
  ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, 'b9eb31dd-3f3e-49e2-a693-167b047cd697'::uuid)  /* dvgmu-2016-p1-3.3:22 | тест local:t-orgchem-3.3 | order_index 21; оставляем dvgmu-2016-p1-3.3:21 (459b7cb6-47f8-4c8d-b05d-a2a53eeb392b) */,
  ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, '84af36c6-576e-4c2b-8127-a0cb9c3f5091'::uuid)  /* dvgmu-2016-p1-3.3:24 | тест local:t-orgchem-3.3 | order_index 23; оставляем dvgmu-2016-p1-3.3:23 (cb7a00ee-9b28-4a66-b9ba-488fb3e831b7) */,
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '4e2cfa45-8679-44a3-9545-f7c7250ad601'::uuid)  /* dvgmu-2016-p1-3.5:71 | тест local:t-orgchem-3.5 | order_index 70; оставляем dvgmu-2016-p1-3.5:67 (19b160c1-f4e4-4577-a5ad-e394b9b777da) */,
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '0aa2e0a0-fe03-4d7f-884f-bde36b39337e'::uuid)  /* dvgmu-2016-p1-3.5:51 | тест local:t-orgchem-3.5 | order_index 0; оставляем dvgmu-2016-p1-3.5:47 (1ba57caa-24d6-4760-8abd-20fbe6f2da9f) */,
  ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, 'ab69d05c-985b-44aa-9931-b1b04912765a'::uuid)  /* methodichka:3.6:34 | тест local:t-orgchem-3.6 | order_index 0; оставляем methodichka:3.6:33 (b8d1e64c-dce3-4e6e-a8ef-510117d8e224) */,
  ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, '11155fe7-5439-403a-94c8-88a77b8983ed'::uuid)  /* methodichka:3.6:40 | тест local:t-orgchem-3.6 | order_index 0; оставляем dvgmu-2016-p1-3.6:40 (382c79a5-84a9-4bb5-a982-3b0217e599bf) */,
  ('376a562f-d515-5545-9357-530cd766fc70'::uuid, 'd164b793-92b3-4d55-8d76-ea500068a4aa'::uuid)  /* dvgmu-2016-p1-3.8:63 | тест local:t-orgchem-3.8 | order_index 0; оставляем dvgmu-2016-p1-3.8:61 (e3465a60-28eb-4c67-82d8-14f3943c7a8f) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '0ef9c7bb-6341-407a-97be-e0bb50b2e2b7'::uuid)  /* legacy_ticks:2a3994e0c1fe | тест full:legacy_ticks | order_index 57; оставляем legacy_ticks:45 (262eb580-e395-4cea-9837-1204ff2f45b2) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2'::uuid)  /* legacy_ticks:ef86e9086564 | тест full:legacy_ticks | order_index 235; оставляем legacy_ticks:27 (639e9744-18f5-4da2-8388-22bad0adb436) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '94237bb5-681f-4bad-9fa6-88e7b2cd7590'::uuid)  /* legacy_ticks:26bb2a9c46ad | тест full:legacy_ticks | order_index 49; оставляем legacy_ticks:34 (20d54a89-fb14-4fa2-a87b-fee5f106d417) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '1c8356e5-e648-42c0-86fb-33e1caf3254a'::uuid)  /* legacy_ticks:3cfd91f0df8a | тест full:legacy_ticks | order_index 82; оставляем legacy_ticks:15 (5341c1b0-898e-427f-b605-604cb558fa3c) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c0e28062-2a07-486a-b7ff-6051e4940fde'::uuid)  /* legacy_ticks:82639de091ec | тест full:legacy_ticks | order_index 157; оставляем legacy_ticks:49 (956de46f-da5c-4a8e-83a2-2b077a72ed3a) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '4c329e08-2c48-431a-9cd4-84246fa2b376'::uuid)  /* legacy_ticks:82d81e46737c | тест full:legacy_ticks | order_index 158; оставляем legacy_ticks:38 (f573dd39-1a95-410d-b11c-f3d56a2227be) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'cbed0591-d5b2-47b1-979f-787c2843826b'::uuid)  /* legacy_ticks:592d35b11796 | тест full:legacy_ticks | order_index 123; оставляем legacy_ticks:11 (be8e1cfb-8e5f-47e6-a7e3-f60f5c34c7f0) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '40b53a8c-8fc6-40e5-baff-a5c374ee2350'::uuid)  /* legacy_ticks:2c31e97542bf | тест full:legacy_ticks | order_index 60; оставляем legacy_ticks:42 (87022f9c-b3be-440c-8d6d-0d9d561791fc) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1'::uuid)  /* legacy_ticks:5dc263c9328c | тест full:legacy_ticks | order_index 127; оставляем legacy_ticks:31 (a288d7e0-9334-44e6-a677-713c26a4b42e) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '5b059dbc-c23f-46ea-b007-8e6669723177'::uuid)  /* legacy_ticks:3b818e16c559 | тест full:legacy_ticks | order_index 78; оставляем legacy_ticks:19 (38f45695-7768-4935-b743-33bc6742c2e9) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'b0ac6074-4c1f-44d5-a114-b6fc70b012b2'::uuid)  /* legacy_ticks:b63ebb666af2 | тест full:legacy_ticks | order_index 204; оставляем legacy_ticks:23 (867c1466-ae67-4ae3-9853-9697f025f642) */,
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c6e5e2e1-7dae-42e6-9d57-115276ff351a'::uuid)  /* legacy_ticks:11b084e42ed5 | тест full:legacy_ticks | order_index 18; оставляем legacy_ticks:54 (77c2672f-adff-492f-b0a8-abf3f20f1760) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'c6a7b32b-dbfa-4434-aee1-9f9064217bc4'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q15 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 12; оставляем manual:chemistry-alcohols-phenols-ethers:q03 (d595cf4d-019d-4562-9a05-76bdd2b2d121) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '616e6343-35e7-417d-be36-587a5bb627de'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q55 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 50; оставляем manual:chemistry-alcohols-phenols-ethers:q43 (a56bf6a4-5d3b-4972-aa8b-5635836b1b5e) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1818a89b-8d4a-456f-857e-43c36eae2079'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q53 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 49; оставляем manual:chemistry-alcohols-phenols-ethers:q45 (c86952b5-b18a-48f8-9d8a-50dec0ea31c8) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '97d778c4-f741-4db2-9ce1-cdfcf4adc1a6'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q50 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 46; оставляем manual:chemistry-alcohols-phenols-ethers:q46 (3c7d2932-440a-4737-b20d-a20579270b4b) */,
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '3de0914e-2667-4c2c-9fce-2d58c96d2d15'::uuid)  /* manual:chemistry-alcohols-phenols-ethers:q49 | тест manual:chemistry-alcohols-phenols-ethers:full-80 | order_index 45; оставляем manual:chemistry-alcohols-phenols-ethers:q47 (5fe492e8-9edd-4c27-89eb-0836bf887558) */
       );

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 1: счётчики после изменений.
-- Ожидается: pairs_left = 0; dup_groups = 0; links_in_dup_groups = 0;
--   total_links_after = 15947 = 15986 - 39.
-- -----------------------------------------------------------------------------
with dup_groups as (
  select t.id as test_id, md5(q.text_key) as tk, btrim(q.answer) as ans, q.media::text as med, count(*) as c
    from public.test_questions tq
    join public.tests t on t.id = tq.test_id
    join public.questions q on q.id = tq.question_id
   where t.is_published and t.archived_at is null
     and q.is_published and q.archived_at is null
     and q.text_key is not null
   group by t.id, md5(q.text_key), btrim(q.answer), q.media::text
  having count(*) > 1
)
select (select count(*)::int from public.test_questions tq where (tq.test_id, tq.question_id) in (values
         ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'd037789b-3e90-4dc1-98fb-aac61f5fa7ec'::uuid),
         ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'b258398b-ca9e-412e-ad53-51b9d3114484'::uuid),
         ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'e70b9069-bc52-431a-9fb5-94b433721e12'::uuid),
         ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, 'b6819acb-f56f-4b68-8479-ba4b07e3e968'::uuid),
         ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '7b4af576-ff57-4b7c-b58c-3596919e2a95'::uuid),
         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'ea09175b-4da1-4dc9-ad68-9347379e8ea8'::uuid),
         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1759372b-0bfe-422b-bca4-7afde6a31463'::uuid),
         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'e1864c66-77b8-4e52-af6a-9846e1d10eb5'::uuid),
         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '83f032ca-15a3-4516-a64b-29ad38b6c3e8'::uuid),
         ('35497f1c-f440-48e9-bbfd-442c9c69a812'::uuid, '6130a1a2-c5b9-41e8-8d73-678e28b6929d'::uuid),
         ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a'::uuid, 'accd91f4-7b28-4911-8850-0501ac83fd93'::uuid),
         ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '68cbe527-0558-46c8-9c33-f01e423203ca'::uuid),
         ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '9936af87-cae2-4e1a-ae8a-6baf48c21d98'::uuid),
         ('69084157-c97f-4244-b15f-79604be0ac44'::uuid, '00b7ca51-01e1-4f63-bbe6-706c2109e397'::uuid),
         ('03b0082e-1587-5245-ac3d-a15694d7649f'::uuid, '1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb'::uuid),
         ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, 'b9eb31dd-3f3e-49e2-a693-167b047cd697'::uuid),
         ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, '84af36c6-576e-4c2b-8127-a0cb9c3f5091'::uuid),
         ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '4e2cfa45-8679-44a3-9545-f7c7250ad601'::uuid),
         ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '0aa2e0a0-fe03-4d7f-884f-bde36b39337e'::uuid),
         ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, 'ab69d05c-985b-44aa-9931-b1b04912765a'::uuid),
         ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, '11155fe7-5439-403a-94c8-88a77b8983ed'::uuid),
         ('376a562f-d515-5545-9357-530cd766fc70'::uuid, 'd164b793-92b3-4d55-8d76-ea500068a4aa'::uuid),
         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '0ef9c7bb-6341-407a-97be-e0bb50b2e2b7'::uuid),
         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2'::uuid),
         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '94237bb5-681f-4bad-9fa6-88e7b2cd7590'::uuid),
         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '1c8356e5-e648-42c0-86fb-33e1caf3254a'::uuid),
         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c0e28062-2a07-486a-b7ff-6051e4940fde'::uuid),
         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '4c329e08-2c48-431a-9cd4-84246fa2b376'::uuid),
         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'cbed0591-d5b2-47b1-979f-787c2843826b'::uuid),
         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '40b53a8c-8fc6-40e5-baff-a5c374ee2350'::uuid),
         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1'::uuid),
         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '5b059dbc-c23f-46ea-b007-8e6669723177'::uuid),
         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'b0ac6074-4c1f-44d5-a114-b6fc70b012b2'::uuid),
         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c6e5e2e1-7dae-42e6-9d57-115276ff351a'::uuid),
         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'c6a7b32b-dbfa-4434-aee1-9f9064217bc4'::uuid),
         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '616e6343-35e7-417d-be36-587a5bb627de'::uuid),
         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1818a89b-8d4a-456f-857e-43c36eae2079'::uuid),
         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '97d778c4-f741-4db2-9ce1-cdfcf4adc1a6'::uuid),
         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '3de0914e-2667-4c2c-9fce-2d58c96d2d15'::uuid)
       )) as pairs_left,
       (select count(*)::int from dup_groups)                     as dup_groups_after,
       (select coalesce(sum(c), 0)::int from dup_groups)          as links_in_dup_groups_after,
       (select count(*)::int from public.test_questions)          as total_links_after;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 2: в каждой из 34 групп остался ровно один вопрос — оставленный
-- (keep). Ожидается kept_present = 34 и groups_with_not_one = 0.
-- -----------------------------------------------------------------------------
with kept(test_id, question_id) as (values
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, '94844ec5-b269-493d-92de-365fc35143a5'::uuid),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, 'ccd46595-e456-4420-b199-4e249e1ade78'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'c4c4f192-d85e-4d90-acad-0d3239790bef'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '42fab547-f0e9-4248-9846-d8b479b775d8'::uuid),
  ('35497f1c-f440-48e9-bbfd-442c9c69a812'::uuid, '43b540ca-e9e0-4159-885e-163a490a5e54'::uuid),
  ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a'::uuid, '3ab79a4a-4cdf-46ae-b92e-b826b52f0032'::uuid),
  ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '50df7b2b-664f-4b1f-8791-41cf78f532a5'::uuid),
  ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '01da2243-87f2-46ba-b4a4-28dffe20c9cc'::uuid),
  ('69084157-c97f-4244-b15f-79604be0ac44'::uuid, 'f370d779-393d-41b1-ba3f-c2d675677254'::uuid),
  ('03b0082e-1587-5245-ac3d-a15694d7649f'::uuid, '28ebe4f7-ed8c-4258-b143-4de2edd98f7b'::uuid),
  ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, '459b7cb6-47f8-4c8d-b05d-a2a53eeb392b'::uuid),
  ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, 'cb7a00ee-9b28-4a66-b9ba-488fb3e831b7'::uuid),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '19b160c1-f4e4-4577-a5ad-e394b9b777da'::uuid),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '1ba57caa-24d6-4760-8abd-20fbe6f2da9f'::uuid),
  ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, 'b8d1e64c-dce3-4e6e-a8ef-510117d8e224'::uuid),
  ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, '382c79a5-84a9-4bb5-a982-3b0217e599bf'::uuid),
  ('376a562f-d515-5545-9357-530cd766fc70'::uuid, 'e3465a60-28eb-4c67-82d8-14f3943c7a8f'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '262eb580-e395-4cea-9837-1204ff2f45b2'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '639e9744-18f5-4da2-8388-22bad0adb436'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '20d54a89-fb14-4fa2-a87b-fee5f106d417'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '5341c1b0-898e-427f-b605-604cb558fa3c'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '956de46f-da5c-4a8e-83a2-2b077a72ed3a'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'f573dd39-1a95-410d-b11c-f3d56a2227be'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'be8e1cfb-8e5f-47e6-a7e3-f60f5c34c7f0'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '87022f9c-b3be-440c-8d6d-0d9d561791fc'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'a288d7e0-9334-44e6-a677-713c26a4b42e'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '38f45695-7768-4935-b743-33bc6742c2e9'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '867c1466-ae67-4ae3-9853-9697f025f642'::uuid),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '77c2672f-adff-492f-b0a8-abf3f20f1760'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'd595cf4d-019d-4562-9a05-76bdd2b2d121'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'a56bf6a4-5d3b-4972-aa8b-5635836b1b5e'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'c86952b5-b18a-48f8-9d8a-50dec0ea31c8'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '3c7d2932-440a-4737-b20d-a20579270b4b'::uuid),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '5fe492e8-9edd-4c27-89eb-0836bf887558'::uuid)
)
select (select count(*)::int from public.test_questions tq join kept k on k.test_id = tq.test_id and k.question_id = tq.question_id) as kept_present,
       (select count(*)::int
          from (select t.id, md5(q.text_key), btrim(q.answer), q.media::text
                  from public.test_questions tq
                  join public.tests t on t.id = tq.test_id
                  join public.questions q on q.id = tq.question_id
                 where t.is_published and t.archived_at is null
                   and q.is_published and q.archived_at is null
                   and q.text_key is not null
                 group by t.id, md5(q.text_key), btrim(q.answer), q.media::text
                having count(*) <> 1
                   and (md5(q.text_key), btrim(q.answer), q.media::text) in (
                         select md5(qk.text_key), btrim(qk.answer), qk.media::text
                           from kept k join public.questions qk on qk.id = k.question_id
                       )
               ) x) as groups_with_not_one;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 3: бэкап-таблица содержит ровно 39 удалённых строк
-- (при повторном прогоне — те же 39, т.к. not exists).
-- -----------------------------------------------------------------------------
select count(*)::int as backup_rows from public._backup_test_questions_dup_in_test_332;

rollback;

-- =============================================================================
-- ROLLBACK (как вернуть; в этом файле не выполняется — файл заканчивается
-- rollback, прод-БД не менялась).
--
-- 1) Основной путь — точно, вместе с order_index: вставить связи обратно из
--    бэкап-таблицы, созданной шагом 0 (она остаётся в БД после commit).
--      begin;
--      insert into public.test_questions (test_id, question_id, order_index)
--      select test_id, question_id, order_index
--        from public._backup_test_questions_dup_in_test_332
--      on conflict (test_id, question_id) do nothing;        -- ожидается INSERT 0 39
--      -- проверка: снова 39 пар и 34 группы / 73 связи; всего 15986
--      select count(*)::int as pairs_restored
--        from public.test_questions tq
--       where (tq.test_id, tq.question_id) in (
--         ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'd037789b-3e90-4dc1-98fb-aac61f5fa7ec'::uuid),
--         ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'b258398b-ca9e-412e-ad53-51b9d3114484'::uuid),
--         ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'e70b9069-bc52-431a-9fb5-94b433721e12'::uuid),
--         ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, 'b6819acb-f56f-4b68-8479-ba4b07e3e968'::uuid),
--         ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '7b4af576-ff57-4b7c-b58c-3596919e2a95'::uuid),
--         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'ea09175b-4da1-4dc9-ad68-9347379e8ea8'::uuid),
--         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1759372b-0bfe-422b-bca4-7afde6a31463'::uuid),
--         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'e1864c66-77b8-4e52-af6a-9846e1d10eb5'::uuid),
--         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '83f032ca-15a3-4516-a64b-29ad38b6c3e8'::uuid),
--         ('35497f1c-f440-48e9-bbfd-442c9c69a812'::uuid, '6130a1a2-c5b9-41e8-8d73-678e28b6929d'::uuid),
--         ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a'::uuid, 'accd91f4-7b28-4911-8850-0501ac83fd93'::uuid),
--         ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '68cbe527-0558-46c8-9c33-f01e423203ca'::uuid),
--         ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, '9936af87-cae2-4e1a-ae8a-6baf48c21d98'::uuid),
--         ('69084157-c97f-4244-b15f-79604be0ac44'::uuid, '00b7ca51-01e1-4f63-bbe6-706c2109e397'::uuid),
--         ('03b0082e-1587-5245-ac3d-a15694d7649f'::uuid, '1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb'::uuid),
--         ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, 'b9eb31dd-3f3e-49e2-a693-167b047cd697'::uuid),
--         ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, '84af36c6-576e-4c2b-8127-a0cb9c3f5091'::uuid),
--         ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '4e2cfa45-8679-44a3-9545-f7c7250ad601'::uuid),
--         ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, '0aa2e0a0-fe03-4d7f-884f-bde36b39337e'::uuid),
--         ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, 'ab69d05c-985b-44aa-9931-b1b04912765a'::uuid),
--         ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, '11155fe7-5439-403a-94c8-88a77b8983ed'::uuid),
--         ('376a562f-d515-5545-9357-530cd766fc70'::uuid, 'd164b793-92b3-4d55-8d76-ea500068a4aa'::uuid),
--         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '0ef9c7bb-6341-407a-97be-e0bb50b2e2b7'::uuid),
--         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2'::uuid),
--         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '94237bb5-681f-4bad-9fa6-88e7b2cd7590'::uuid),
--         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '1c8356e5-e648-42c0-86fb-33e1caf3254a'::uuid),
--         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c0e28062-2a07-486a-b7ff-6051e4940fde'::uuid),
--         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '4c329e08-2c48-431a-9cd4-84246fa2b376'::uuid),
--         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'cbed0591-d5b2-47b1-979f-787c2843826b'::uuid),
--         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '40b53a8c-8fc6-40e5-baff-a5c374ee2350'::uuid),
--         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1'::uuid),
--         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, '5b059dbc-c23f-46ea-b007-8e6669723177'::uuid),
--         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'b0ac6074-4c1f-44d5-a114-b6fc70b012b2'::uuid),
--         ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'c6e5e2e1-7dae-42e6-9d57-115276ff351a'::uuid),
--         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'c6a7b32b-dbfa-4434-aee1-9f9064217bc4'::uuid),
--         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '616e6343-35e7-417d-be36-587a5bb627de'::uuid),
--         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '1818a89b-8d4a-456f-857e-43c36eae2079'::uuid),
--         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '97d778c4-f741-4db2-9ce1-cdfcf4adc1a6'::uuid),
--         ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, '3de0914e-2667-4c2c-9fce-2d58c96d2d15'::uuid)
--       );                                             -- ожидается 39
--      select count(*)::int as total_links
--        from public.test_questions;                       -- ожидается 15986
--      commit;
--    После успешного отката бэкап-таблицу можно удалить
--    (drop table public._backup_test_questions_dup_in_test_332;) — отдельным
--    шагом, не раньше сверки.
--
-- 2) Если бэкап-таблицы нет — откат 39 парами вручную (типы совпадают:
--    test_id uuid, question_id uuid, order_index integer):
--      insert into public.test_questions (test_id, question_id, order_index)
--      values
--        ('d7982947-8fe3-558c-bdf8-2f892ad8bd47', 'd037789b-3e90-4dc1-98fb-aac61f5fa7ec', 28)  -- dvgmu-2016-p1-1.4:29,
--        ('d7982947-8fe3-558c-bdf8-2f892ad8bd47', 'b258398b-ca9e-412e-ad53-51b9d3114484', 29)  -- dvgmu-2016-p1-1.4:30,
--        ('d7982947-8fe3-558c-bdf8-2f892ad8bd47', 'e70b9069-bc52-431a-9fb5-94b433721e12', 31)  -- dvgmu-2016-p1-1.4:32,
--        ('b56cc441-ec2b-581a-928b-c81e3ada0ff9', 'b6819acb-f56f-4b68-8479-ba4b07e3e968', 67)  -- dvgmu-2016-p1-3.5:68,
--        ('b56cc441-ec2b-581a-928b-c81e3ada0ff9', '7b4af576-ff57-4b7c-b58c-3596919e2a95', 69)  -- dvgmu-2016-p1-3.5:70,
--        ('3099bcdb-8f19-4d46-b952-6852a8261a9c', 'ea09175b-4da1-4dc9-ad68-9347379e8ea8', 62)  -- manual:chemistry-alcohols-phenols-ethers:q67,
--        ('3099bcdb-8f19-4d46-b952-6852a8261a9c', '1759372b-0bfe-422b-bca4-7afde6a31463', 66)  -- manual:chemistry-alcohols-phenols-ethers:q71,
--        ('3099bcdb-8f19-4d46-b952-6852a8261a9c', 'e1864c66-77b8-4e52-af6a-9846e1d10eb5', 63)  -- manual:chemistry-alcohols-phenols-ethers:q68,
--        ('3099bcdb-8f19-4d46-b952-6852a8261a9c', '83f032ca-15a3-4516-a64b-29ad38b6c3e8', 65)  -- manual:chemistry-alcohols-phenols-ethers:q70,
--        ('35497f1c-f440-48e9-bbfd-442c9c69a812', '6130a1a2-c5b9-41e8-8d73-678e28b6929d', 41)  -- chem-archive:t-aminy-i-azokrasiteli:42,
--        ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a', 'accd91f4-7b28-4911-8850-0501ac83fd93', 15)  -- portal_mc:chem-archive-l8:II-166,
--        ('5955f3b2-df10-4878-bf48-68e54de13839', '68cbe527-0558-46c8-9c33-f01e423203ca', 154)  -- phys_mcq:4c76e79a3300,
--        ('5955f3b2-df10-4878-bf48-68e54de13839', '9936af87-cae2-4e1a-ae8a-6baf48c21d98', 155)  -- phys_mcq:2dd47ec9678e,
--        ('69084157-c97f-4244-b15f-79604be0ac44', '00b7ca51-01e1-4f63-bbe6-706c2109e397', 7)  -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:8,
--        ('03b0082e-1587-5245-ac3d-a15694d7649f', '1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb', 0)  -- methodichka:3.1:34,
--        ('302d4d63-99be-5415-ac22-799d29485d0a', 'b9eb31dd-3f3e-49e2-a693-167b047cd697', 21)  -- dvgmu-2016-p1-3.3:22,
--        ('302d4d63-99be-5415-ac22-799d29485d0a', '84af36c6-576e-4c2b-8127-a0cb9c3f5091', 23)  -- dvgmu-2016-p1-3.3:24,
--        ('b56cc441-ec2b-581a-928b-c81e3ada0ff9', '4e2cfa45-8679-44a3-9545-f7c7250ad601', 70)  -- dvgmu-2016-p1-3.5:71,
--        ('b56cc441-ec2b-581a-928b-c81e3ada0ff9', '0aa2e0a0-fe03-4d7f-884f-bde36b39337e', 0)  -- dvgmu-2016-p1-3.5:51,
--        ('0556a114-e018-5fee-b09c-177a40e85919', 'ab69d05c-985b-44aa-9931-b1b04912765a', 0)  -- methodichka:3.6:34,
--        ('0556a114-e018-5fee-b09c-177a40e85919', '11155fe7-5439-403a-94c8-88a77b8983ed', 0)  -- methodichka:3.6:40,
--        ('376a562f-d515-5545-9357-530cd766fc70', 'd164b793-92b3-4d55-8d76-ea500068a4aa', 0)  -- dvgmu-2016-p1-3.8:63,
--        ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66', '0ef9c7bb-6341-407a-97be-e0bb50b2e2b7', 57)  -- legacy_ticks:2a3994e0c1fe,
--        ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66', 'e34d0fb0-7567-49b7-89ae-ccfe4d3f8ea2', 235)  -- legacy_ticks:ef86e9086564,
--        ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66', '94237bb5-681f-4bad-9fa6-88e7b2cd7590', 49)  -- legacy_ticks:26bb2a9c46ad,
--        ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66', '1c8356e5-e648-42c0-86fb-33e1caf3254a', 82)  -- legacy_ticks:3cfd91f0df8a,
--        ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66', 'c0e28062-2a07-486a-b7ff-6051e4940fde', 157)  -- legacy_ticks:82639de091ec,
--        ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66', '4c329e08-2c48-431a-9cd4-84246fa2b376', 158)  -- legacy_ticks:82d81e46737c,
--        ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66', 'cbed0591-d5b2-47b1-979f-787c2843826b', 123)  -- legacy_ticks:592d35b11796,
--        ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66', '40b53a8c-8fc6-40e5-baff-a5c374ee2350', 60)  -- legacy_ticks:2c31e97542bf,
--        ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66', 'ddf0f532-3a73-4a36-8e3b-a198f5bbb0a1', 127)  -- legacy_ticks:5dc263c9328c,
--        ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66', '5b059dbc-c23f-46ea-b007-8e6669723177', 78)  -- legacy_ticks:3b818e16c559,
--        ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66', 'b0ac6074-4c1f-44d5-a114-b6fc70b012b2', 204)  -- legacy_ticks:b63ebb666af2,
--        ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66', 'c6e5e2e1-7dae-42e6-9d57-115276ff351a', 18)  -- legacy_ticks:11b084e42ed5,
--        ('3099bcdb-8f19-4d46-b952-6852a8261a9c', 'c6a7b32b-dbfa-4434-aee1-9f9064217bc4', 12)  -- manual:chemistry-alcohols-phenols-ethers:q15,
--        ('3099bcdb-8f19-4d46-b952-6852a8261a9c', '616e6343-35e7-417d-be36-587a5bb627de', 50)  -- manual:chemistry-alcohols-phenols-ethers:q55,
--        ('3099bcdb-8f19-4d46-b952-6852a8261a9c', '1818a89b-8d4a-456f-857e-43c36eae2079', 49)  -- manual:chemistry-alcohols-phenols-ethers:q53,
--        ('3099bcdb-8f19-4d46-b952-6852a8261a9c', '97d778c4-f741-4db2-9ce1-cdfcf4adc1a6', 46)  -- manual:chemistry-alcohols-phenols-ethers:q50,
--        ('3099bcdb-8f19-4d46-b952-6852a8261a9c', '3de0914e-2667-4c2c-9fce-2d58c96d2d15', 45)  -- manual:chemistry-alcohols-phenols-ethers:q49
--      on conflict (test_id, question_id) do nothing;        -- ожидается INSERT 0 39
--
-- 3) questions, их text/answer/is_published/archived_at, order_index остальных
--    связей и другие тесты откат не требуют — они не менялись.
-- =============================================================================
