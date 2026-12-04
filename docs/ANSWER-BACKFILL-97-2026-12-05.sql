-- ============================================================================
-- ЧЕРНОВИК. НЕ ВЫПОЛНЯТЬ БЕЗ РАЗРЕШЕНИЯ MAINTAINER.
-- B-109 §5: эталоны для 97 строк, у которых источник есть в репозитории.
-- Base commit снимка: 6f31ee3e2a135b2e6c742fd91a50c3f601bec01a
-- Сгенерировано: .tmp/b109/gen_sql.py из .tmp/b109/mapping97.json
-- Отчёт: docs/ANSWER-BACKFILL-97-2026-12-05.md
--
-- Состав: public.exam_questions — 73 (physiology 61, chemistry 12);
--         public.questions      — 24 (physiology open 7, histology mcq 17).
--
-- Правила:
--  * guard в WHERE: обновляются только строки с пустым answer, ручные правки не затираются;
--  * столбец source НЕ трогается — там провенанс перечня вопросов;
--  * у open-вопросов в конец answer дописана ссылка «Источник: …» (снять: --no-source);
--  * у mcq гистологии ответ строго в формате «Верный ответ: N) текст» (как у остальных hist_mcq).
--
-- Порядок: выполнить целиком (в конце ROLLBACK) → сверить счётчики внизу →
-- заменить ROLLBACK на COMMIT только после подтверждения координатора.
-- ============================================================================

begin;

-- 0. Предпроверка: сколько целевых строк уже заполнено (ожидается already_filled = 0).
select 'exam_questions' as tbl,
       count(*) filter (where answer is not null and btrim(answer) <> '') as already_filled,
       count(*) as total
  from public.exam_questions where id in (
   '8bca3781-302b-d4fb-4fa5-7844532ceed7'::uuid,
   '6ee62e68-387f-7e99-4930-23fa4b689933'::uuid,
   '92490abf-f9f2-c19c-6dca-056a08d867af'::uuid,
   'e721d724-8993-51df-9959-ac2a8b170499'::uuid,
   'eceb9f68-5860-17c4-39de-a9597e1f3005'::uuid,
   '6d900b73-d8a2-d62d-ac16-899a7ee509d1'::uuid,
   '9aeb8f64-7ff4-5c24-92f9-b4219cc104ea'::uuid,
   'e1f3ec37-b9aa-5c7e-86e1-0d483945e50f'::uuid,
   '72bfc5f3-f188-545a-af3d-5d928c0aa8e5'::uuid,
   '96a137ed-90dc-5255-be3d-a3e7e7c7bf5d'::uuid,
   'f7dff486-b82c-5b2a-82e2-228337c59dd0'::uuid,
   'faeb7c31-0696-55e3-94a0-c2f2ab7b3968'::uuid,
   'f0a33cea-b283-5938-9b26-19e8018af7b8'::uuid,
   '8853e45d-10a1-5ad8-aa73-af280c26a71d'::uuid,
   '2dc3f57c-a719-5fec-88cb-e315924e1daa'::uuid,
   '1e6dc43f-8917-5fbd-a5b2-7f95e6ef9734'::uuid,
   '848bf141-5821-53ef-ae5b-50a6bed34fea'::uuid,
   'f3fb1fe6-84bd-4710-d489-25b50400852a'::uuid,
   '8d6d9990-38b4-2879-d503-b1feba593fcf'::uuid,
   'abce745c-12c7-de04-42ca-68761fcca11b'::uuid,
   '86388b80-201d-9945-41f2-92883375ddb7'::uuid,
   '5c6e3616-e3d5-7246-70d1-761a21d55e6b'::uuid,
   '632d62ea-7920-678e-0305-60168fdd7507'::uuid,
   'a6001054-bddb-c3e4-a5ad-cc6cb5ac233f'::uuid,
   '056e4f26-276d-4846-f32c-bba610aa65e3'::uuid,
   '771996c8-7eac-824d-bd47-4246caeccdbc'::uuid,
   'f763f2cd-34aa-6e81-5366-0643d91cfe40'::uuid,
   'b4c527af-e90b-266f-e0b2-f9e1b047d843'::uuid,
   '7fbb355b-87b5-4ac8-7745-d98d45f67d95'::uuid,
   '4c28b5bf-8655-8c52-fbfb-5ea96eed01f5'::uuid,
   'e1d14833-ffa7-1499-bb41-1f069fe35591'::uuid,
   'da33b383-4325-87de-e2da-cd723a1e8f75'::uuid,
   '100623d5-cef7-cae2-3eb8-97a1e3a3d749'::uuid,
   '391c970f-d9bd-adfa-c6d7-477eaed81d29'::uuid,
   '35e3765d-dd8f-5ee5-1a39-e269910c4f80'::uuid,
   'e7a14f85-2119-431b-c5e9-f5e9cb3f3b5b'::uuid,
   'f6124222-5135-4346-5271-023c930c13e2'::uuid,
   'f0f647d3-b2f6-8abc-f796-72c192b5c746'::uuid,
   'ce8f1e2f-eb30-cf20-6fbc-69a64a41a2a5'::uuid,
   'ca1bb77b-ff7d-a0d9-5bbc-f254bfff579a'::uuid,
   '4ec2470f-f214-5583-a188-947274b8fdb2'::uuid,
   '98c02c89-06ae-6eaa-0d18-b63c3aeef99d'::uuid,
   '57c8e026-5d9f-58ee-3e9d-99b8459c741f'::uuid,
   'a9e263c1-e2ab-ed34-0ac6-a1f59275476e'::uuid,
   '82f06c75-ccde-17a2-f456-27bde1849b93'::uuid,
   '90e560e5-d62a-8b7e-acf8-b2eab56e6b9b'::uuid,
   'dee00155-aeda-442e-232b-d8b1d2e6e350'::uuid,
   '0faab838-922e-78b3-0f3c-dba91921cae9'::uuid,
   'f100ba74-db6a-a1f5-82c0-72c4fd1bee0f'::uuid,
   'cd91ef6d-221e-6829-9cb0-22a835f1f9bb'::uuid,
   '9cae85ba-e9f2-f032-02b1-e1faf5e8a358'::uuid,
   '13d7fcae-4f28-7f7e-40ef-00fa480d1051'::uuid,
   '2dd8acd6-5250-3aa6-9aff-c0532a401c2d'::uuid,
   '821c1d9b-9d48-f848-60cf-02df4a529734'::uuid,
   'ed8db502-7a3c-9de7-83fa-d8a15d1dd073'::uuid,
   '15cc792b-7c97-2de9-bdc5-4afe403de621'::uuid,
   '94a92229-ca4e-565d-4a91-3bb04619f969'::uuid,
   '7dd899a3-4da1-c235-b533-3a59358715f1'::uuid,
   '82fb7f54-523f-aaad-e7b0-d620db88a676'::uuid,
   '5b9c2d82-fab7-c6b3-6f46-ccf91bcc9fbf'::uuid,
   '30faac0b-301e-87b9-0cf6-461eb3d7804e'::uuid,
   '8d5f147b-799f-a38f-a627-94f6934a5b17'::uuid,
   'e7c45516-5404-31f4-0d31-afea96c53918'::uuid,
   '8885a206-b55c-639e-2bc3-7ec2edc936bb'::uuid,
   '777271ae-91ea-fbe3-b363-c57a957ff77e'::uuid,
   '3da33e0d-ef80-3a1a-8ffa-27df9405b7e6'::uuid,
   '01ee920c-2b61-369b-804e-4b8d84543015'::uuid,
   '2a523b84-dfa7-5c48-f248-2a96e6ec3957'::uuid,
   'c9e08ca7-e9f8-ddee-854a-54bbf76f07b7'::uuid,
   '9004835b-1dd4-6fcb-8234-274f699df280'::uuid,
   'b00dcdae-a98d-f0b8-0705-9cb9a90cfa38'::uuid,
   'fb2d5648-31ce-ea55-a5a9-42af25b18073'::uuid,
   'f85cc5d8-12d3-8408-fdd0-528aa89ea329'::uuid
 );

select 'questions' as tbl,
       count(*) filter (where answer is not null and btrim(answer) <> '') as already_filled,
       count(*) as total
  from public.questions where id in (
   '2c83989c-48e3-4ea0-9a4b-f5ec87ed0e95'::uuid,
   'c5c3ef3c-fe7b-4ca0-818d-81e0f9f32288'::uuid,
   'e21c72af-c0c8-4ea9-ae3b-62469ea21d0d'::uuid,
   'e9e29ab5-b7a4-427e-acfa-b06af6b94616'::uuid,
   '2266dd7d-2eec-4aa1-8499-57f9c2a6f89f'::uuid,
   'de3954c3-0bf6-40f6-9ce2-dfeb738bf720'::uuid,
   '6080e4d6-69ca-4373-95d2-7c7e2a08a8c1'::uuid,
   'f3c9bf4d-e3b3-43f4-b6b4-a7b4167345df'::uuid,
   'd5ad60bc-0b9a-4bf4-8a81-e3240fee0422'::uuid,
   '006332c6-fd31-4d6f-b7c1-7c7490662539'::uuid,
   'd195938e-b9ea-4b52-8eb7-aa72e3e2a2cd'::uuid,
   'd5ecb807-8ec2-4581-9d4c-f6511f7f86a8'::uuid,
   'c2b74650-cdc4-4bfa-8a13-c38d6781162b'::uuid,
   '5d7940aa-4aa5-43f6-a629-4279fda8d949'::uuid,
   '63efb0ac-7689-41bc-803a-c4b7fe482171'::uuid,
   '9a4212d0-de40-4587-b505-da135b057bb8'::uuid,
   '165d0113-f11f-48ec-ba3c-422d7de11823'::uuid,
   '016ea0ec-d69a-417d-8d81-973c14dad1c9'::uuid,
   '238ca327-dc1e-493c-a858-728a666eb79f'::uuid,
   '76e0db04-6d21-4507-bc7d-4b1f77966bb3'::uuid,
   'e6419957-166e-436d-b287-cf2e39fbc5bb'::uuid,
   '6ad12e3a-e0ca-4851-b1b6-130129cd7bbd'::uuid,
   'd6ea1f5a-9b93-41a5-ba90-39997d301281'::uuid,
   '7a76aea4-7ece-489c-8505-94546f2b1d66'::uuid
 );

-- 1. public.exam_questions — открытые вопросы экзаменационного банка.
-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (занятие 2), №7
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 2 (id=vozbudimye-sistemy-2-2), контрольный вопрос 7
update public.exam_questions
   set answer = $ans$Кривая силы-длительности (Гоорвейга–Вейса–Лапика) — гипербола зависимости пороговой силы от длительности стимула. Реобаза — минимальная сила, вызывающая ПД при неограниченной длительности; полезное время — минимальное время действия силы в одну реобазу; хронаксия — время действия двойной реобазы (более стабильный клинический показатель). Механизм: для достижения КУД нужно накопить достаточную деполяризацию — при малой силе это занимает больше времени. кривая сила-длительность: Брин, с. 30; Агаджанян, с. 35–44.

![Кривая силы-длительности](/content/physiology/images/vozb-sila-dlitelnost.png)

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (занятие 2), №7
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 2 (id=vozbudimye-sistemy-2-2), контрольный вопрос 7$ans$
 where id = '8bca3781-302b-d4fb-4fa5-7844532ceed7'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №1
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 1
update public.exam_questions
   set answer = $ans$Свойства мышцы сердца как возбудимой ткани: возбудимость (с длительным рефрактерным периодом, охватывающим всю систолу), проводимость (0,8–1 м/с, нексусы — синцитий), сократимость (Ca²⁺-зависимая, «всё или ничего»), автоматия (только в проводящей системе). Особенности: не подчиняется закону силы, тетанус невозможен, градиент автоматии.

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №1
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 1$ans$
 where id = '6ee62e68-387f-7e99-4930-23fa4b689933'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №21
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 21
update public.exam_questions
   set answer = $ans$Периферические механизмы ритмогенеза: афферентация от рецепторов лёгких корректирует центральный ритм: ГЕРИНГ-БРЕЙЕР — рецепторы растяжения (бронхи) → вагус → торможение вдоха (переключение на выдох, защита от перерастяжения); ваготомия → апнейзис (глубокое редкое дыхание).

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №21
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 21$ans$
 where id = '92490abf-f9f2-c19c-6dca-056a08d867af'::uuid
   and (answer is null or btrim(answer) = '');

-- chemistry_organic_physical | dvgmu-orgchem-tasks-2004+tests-2016
--   эталон: public/content/portals/mc-chem-archive-t-prochie-razdely.json, id=I-1, topic=Введение
update public.exam_questions
   set answer = $ans$Органическая химия изучает соединения углерода, их строение, свойства, взаимные превращения и практическое применение; задачи — установление строения, синтез, изучение механизмов реакций и связи «строение — свойство». Для фармации это синтез и идентификация лекарственных веществ, изучение метаболизма, стабильности и «структура — активность». Бутлеров сформулировал теорию строения: атомы связаны в определённой последовательности согласно валентности, свойства зависят от состава, строения и взаимного влияния атомов, а строение можно установить химическими методами и выразить формулой.

Источник: архив заданий кафедры (dvgmu-orgchem-tasks-2004+tests-2016), задача I-1
Текст эталона: public/content/portals/mc-chem-archive-t-prochie-razdely.json, id=I-1, topic=Введение$ans$
 where id = 'e721d724-8993-51df-9959-ac2a8b170499'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №6
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 6
update public.exam_questions
   set answer = $ans$Альвеолярный воздух — константа: O₂ 14 % (pO₂ ~100 мм рт.ст.), CO₂ 5,5 % (pCO₂ ~40) — жёсткая стабилизация (ФОЕ буфер); атмосфера: O₂ 21 % (159), CO₂ 0,03 %; выдох: O₂ 16 %, CO₂ 4 %; артериальная кровь: pO₂ 100, pCO₂ 40; венозная: pO₂ 40, pCO₂ 46.

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №6
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 6$ans$
 where id = 'eceb9f68-5860-17c4-39de-a9597e1f3005'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (занятие 1), №6
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 1 (id=vozbudimye-sistemy-2-1), контрольный вопрос 10
update public.exam_questions
   set answer = $ans$График ПД при возбуждении: медленная деполяризация (локальный ответ, приближение к порогу) → быстрая деполяризация (регенеративный процесс, овершут до +25…+30 мВ) → реверсия (смена знака заряда) → быстрая реполяризация (закрытие Na⁺-каналов, открытие K⁺) → медленная реполяризация (выход K⁺) → следовая гиперполяризация → возврат к ПП. Поляризация — исходное состояние заряда до возбуждения. график ПД: Агаджанян, рис. 2.3; Брин, с. 29; Атлас Чеснокова, с. 83.

![График потенциала действия](/content/physiology/images/vozb-pd-grafik.png)

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (занятие 1), №6
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 1 (id=vozbudimye-sistemy-2-1), контрольный вопрос 10$ans$
 where id = '6d900b73-d8a2-d62d-ac16-899a7ee509d1'::uuid
   and (answer is null or btrim(answer) = '');

-- chemistry_organic_physical | dvgmu-orgchem-tasks-2004+tests-2016
--   эталон: public/content/portals/mc-chem-archive-t-prochie-razdely.json, id=I-2, topic=Введение
update public.exam_questions
   set answer = $ans$Группа — любой атом или группировка атомов, выделяемая в молекуле; функциональная группа — группировка, определяющая химические свойства и класс соединения (OH, C=O, COOH, NH₂, NO₂, SO₃H); характеристическая группа — та, по которой судят о классе в качественном анализе; заместитель — атом или группа, занимающая место водорода в родоначальной структуре. Классы: углеводороды, галогенпроизводные, спирты и фенолы, простые эфиры, альдегиды и кетоны, карбоновые кислоты и их производные, амины, нитросоединения, сульфокислоты, гетероциклы.

Источник: архив заданий кафедры (dvgmu-orgchem-tasks-2004+tests-2016), задача I-2
Текст эталона: public/content/portals/mc-chem-archive-t-prochie-razdely.json, id=I-2, topic=Введение$ans$
 where id = '9aeb8f64-7ff4-5c24-92f9-b4219cc104ea'::uuid
   and (answer is null or btrim(answer) = '');

-- chemistry_organic_physical | dvgmu-orgchem-tasks-2004+tests-2016
--   эталон: public/content/portals/mc-chem-archive-l8.json, id=I-8, topic=Арены
update public.exam_questions
   set answer = $ans$Ароматичность — повышенная термодинамическая устойчивость плоской циклической сопряжённой системы с 4n+2 π-электронами. Критерии: плоский цикл, непрерывное сопряжение, правило Хюккеля, энергия резонанса. Ароматические: 1) толуол (метилбензол) и 2) бифенил; 3) 2-метилбутадиен-1,3 — нециклический диен, не ароматичен; 4) циклогексан — нет π-системы; 5) 2,2-диметилпропан — алифатический алкан.

Источник: архив заданий кафедры (dvgmu-orgchem-tasks-2004+tests-2016), задача I-8
Текст эталона: public/content/portals/mc-chem-archive-l8.json, id=I-8, topic=Арены$ans$
 where id = 'e1f3ec37-b9aa-5c7e-86e1-0d483945e50f'::uuid
   and (answer is null or btrim(answer) = '');

-- chemistry_organic_physical | dvgmu-orgchem-tasks-2004+tests-2016
--   эталон: public/content/portals/mc-chem-archive-t-prochie-razdely.json, id=I-9, topic=Химическая связь
update public.exam_questions
   set answer = $ans$Гибридизация — смешение атомных орбиталей близких энергий с образованием равноценных гибридных орбиталей. sp³: четыре орбитали под 109,5°, тетраэдр, только σ-связи (алканы); sp²: три орбитали под 120°, плоский фрагмент, одна негибридная p-орбиталь для π-связи (алкены, арены, карбонил); sp: две орбитали под 180°, линейный фрагмент, две p-орбитали (алкины, нитрилы). В пропене CH₃–CH=CH₂: C1 — sp³ (4 σ), C2 и C3 — sp², между ними σ + π, метил связан с C2 σ-связью.

Источник: архив заданий кафедры (dvgmu-orgchem-tasks-2004+tests-2016), задача I-9
Текст эталона: public/content/portals/mc-chem-archive-t-prochie-razdely.json, id=I-9, topic=Химическая связь$ans$
 where id = '72bfc5f3-f188-545a-af3d-5d928c0aa8e5'::uuid
   and (answer is null or btrim(answer) = '');

-- chemistry_organic_physical | dvgmu-orgchem-tasks-2004+tests-2016
--   эталон: public/content/portals/mc-chem-archive-t-kachestvennye-reaktsii.json, id=I-81, topic=Качественные реакции
update public.exam_questions
   set answer = $ans$Бутин-1 + [Cu(NH₃)₂]Cl → (C₄H₅)₂Cu↓ (ацетиленид меди); бутен-2 обесцвечивает бромную воду и KMnO₄; бутан не реагирует ни с тем, ни с другим. Бромная вода обесцвечивается у алкена, аммиачный раствор Cu — у терминального алкина.

Источник: архив заданий кафедры (dvgmu-orgchem-tasks-2004+tests-2016), задача I-81
Текст эталона: public/content/portals/mc-chem-archive-t-kachestvennye-reaktsii.json, id=I-81, topic=Качественные реакции$ans$
 where id = '96a137ed-90dc-5255-be3d-a3e7e7c7bf5d'::uuid
   and (answer is null or btrim(answer) = '');

-- chemistry_organic_physical | dvgmu-orgchem-tasks-2004+tests-2016
--   эталон: public/content/portals/mc-chem-archive-t-prochie-razdely.json, id=I-94, topic=Простые эфиры
update public.exam_questions
   set answer = $ans$Простые эфиры R–O–R′: диэтиловый (этоксиэтан), метилэтиловый (метоксиэтан), изопропилэтиловый (2-этоксипропан). Реакции: фенол + (CH₃)₂SO₄/NaOH → анизол; ацетилхлорид + C₂H₅ONa → этилацетат + NaCl; этанол + HCl → хлорэтан + H₂O.

Источник: архив заданий кафедры (dvgmu-orgchem-tasks-2004+tests-2016), задача I-94
Текст эталона: public/content/portals/mc-chem-archive-t-prochie-razdely.json, id=I-94, topic=Простые эфиры$ans$
 where id = 'f7dff486-b82c-5b2a-82e2-228337c59dd0'::uuid
   and (answer is null or btrim(answer) = '');

-- chemistry_organic_physical | dvgmu-orgchem-tasks-2004+tests-2016
--   эталон: public/content/portals/mc-chem-archive-l14.json, id=I-167, topic=Синтезы кетонов
update public.exam_questions
   set answer = $ans$Кетоны получают алкилированием ацетоуксусного эфира и кетонным расщеплением (разб. H₂SO₄). Бутанон: метилирование по CH₂, затем расщепление — CH₃COCH₃ + CO₂. Щавелевоуксусная + конц. H₂SO₄ → ацетон + CO₂; этилглиоксилат + NaOH → гликолят натрия; 3-оксопропановая + NaHSO₃ → гидросульфитный аддукт.

Источник: архив заданий кафедры (dvgmu-orgchem-tasks-2004+tests-2016), задача I-167
Текст эталона: public/content/portals/mc-chem-archive-l14.json, id=I-167, topic=Синтезы кетонов$ans$
 where id = 'faeb7c31-0696-55e3-94a0-c2f2ab7b3968'::uuid
   and (answer is null or btrim(answer) = '');

-- chemistry_organic_physical | dvgmu-orgchem-tasks-2004+tests-2016
--   эталон: public/content/portals/mc-chem-archive-t-prochie-razdely.json, id=I-169, topic=Синтез на основе ацетоуксусного эфира
update public.exam_questions
   set answer = $ans$Изовалериановая кислота: изопропилирование ацетоуксусного эфира, гидролиз, кетонное расщепление → (CH₃)₂CHCH₂COOH. Кротоновая кислота + HCl → 3-хлорбутановая; + NH₃ → 3-аминобутановая; + NaNO₂/HCl → 3-гидроксибутановая; + K₂Cr₂O₇ → ацетоуксусная кислота.

Источник: архив заданий кафедры (dvgmu-orgchem-tasks-2004+tests-2016), задача I-169
Текст эталона: public/content/portals/mc-chem-archive-t-prochie-razdely.json, id=I-169, topic=Синтез на основе ацетоуксусного эфира$ans$
 where id = 'f0a33cea-b283-5938-9b26-19e8018af7b8'::uuid
   and (answer is null or btrim(answer) = '');

-- chemistry_organic_physical | dvgmu-orgchem-tasks-2004+tests-2016
--   эталон: public/content/portals/mc-chem-archive-t-sintez-lekarstvennyh-veschestv.json, id=I-171, topic=Синтез лекарственных веществ
update public.exam_questions
   set answer = $ans$Бензол → бензолсульфокислота → фенолят натрия → салициловая кислота (CO₂, Кольбе) → салициловая кислота (HCl) → салицилоилхлорид (POCl₃) → салол (фенилсалицилат). Класс — сложные эфиры фенолокислот; медицинское название — салол, антисептик при кишечных заболеваниях.

Источник: архив заданий кафедры (dvgmu-orgchem-tasks-2004+tests-2016), задача I-171
Текст эталона: public/content/portals/mc-chem-archive-t-sintez-lekarstvennyh-veschestv.json, id=I-171, topic=Синтез лекарственных веществ$ans$
 where id = '8853e45d-10a1-5ad8-aa73-af280c26a71d'::uuid
   and (answer is null or btrim(answer) = '');

-- chemistry_organic_physical | dvgmu-orgchem-tasks-2004+tests-2016
--   эталон: public/content/portals/mc-chem-archive-t-nukleinovye-kisloty-i-nukleotidy.json, id=I-257, topic=Нуклеозиды и нуклеотиды
update public.exam_questions
   set answer = $ans$Нуклеозид — основание + сахар, нуклеотид — плюс фосфат. Тимидин, гуанозин, уридин содержат β-D-рибозу (тимидин — дезоксирибозу); фосфат у 5′-OH. ЩУК + НАДФН + H⁺ → малат + НАДФ⁺.

Источник: архив заданий кафедры (dvgmu-orgchem-tasks-2004+tests-2016), задача I-257
Текст эталона: public/content/portals/mc-chem-archive-t-nukleinovye-kisloty-i-nukleotidy.json, id=I-257, topic=Нуклеозиды и нуклеотиды$ans$
 where id = '2dc3f57c-a719-5fec-88cb-e315924e1daa'::uuid
   and (answer is null or btrim(answer) = '');

-- chemistry_organic_physical | dvgmu-orgchem-tasks-2004+tests-2016
--   эталон: public/content/portals/mc-chem-archive-t-nukleinovye-kisloty-i-nukleotidy.json, id=I-259, topic=Нуклеиновые кислоты
update public.exam_questions
   set answer = $ans$ДНК — полимер дезоксирибонуклеотидов; первичная структура — последовательность, вторичная — двойная спираль с комплементарными парами A–T, G–C. ДНК хранит и передаёт генетическую информацию. Уксусный альдегид + НАДФН + H⁺ → этанол + НАДФ⁺.

Источник: архив заданий кафедры (dvgmu-orgchem-tasks-2004+tests-2016), задача I-259
Текст эталона: public/content/portals/mc-chem-archive-t-nukleinovye-kisloty-i-nukleotidy.json, id=I-259, topic=Нуклеиновые кислоты$ans$
 where id = '1e6dc43f-8917-5fbd-a5b2-7f95e6ef9734'::uuid
   and (answer is null or btrim(answer) = '');

-- chemistry_organic_physical | dvgmu-orgchem-tasks-2004+tests-2016
--   эталон: public/content/portals/mc-chem-archive-t-nukleinovye-kisloty-i-nukleotidy.json, id=I-260, topic=Нуклеотидные коферменты
update public.exam_questions
   set answer = $ans$Нуклеотидные коферменты — НАД⁺, НАДФ⁺, ФАД, КоА, АТФ; переносят электроны, фосфат и ацильные группы. 5-Фторурацил — антиметаболит пиримидинов (противоопухолевый), 3′-азидотимидин (AZT) — ингибитор обратной транскриптазы при ВИЧ. При гидролизе до аденина, дезоксирибозы и фосфата гидролиз шёл в кислой среде; возможны 3′- и 5′-дезоксиадениловая кислоты.

Источник: архив заданий кафедры (dvgmu-orgchem-tasks-2004+tests-2016), задача I-260
Текст эталона: public/content/portals/mc-chem-archive-t-nukleinovye-kisloty-i-nukleotidy.json, id=I-260, topic=Нуклеотидные коферменты$ans$
 where id = '848bf141-5821-53ef-ae5b-50a6bed34fea'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физ.крови-эндМБХ 22.doc — контрольные вопросы (занятие 5), №9
--   эталон: public/content/physiology/krov-endokrin.json, занятие 5 (id=krov-endokrin-0-5), контрольный вопрос 9
update public.exam_questions
   set answer = $ans$Эндокринная функция поджелудочной железы (островки Лангерганса): β-КЛЕТКИ — ИНСУЛИН (транспорт глюкозы в мышцы/жир через ГЛЮТ-4, гликогенез, липогенез, белковый анаболизм; ↓глюкозу — единственный гипогликемический гормон); α-КЛЕТКИ — ГЛЮКАГОН (гликогенолиз и глюконеогенез печени, липолиз; ↑глюкозу); δ-КЛЕТКИ — СОМАТОСТАТИН (тормозит инсулин и глюкагон локально). Регуляция — уровнем МЕТАБОЛИТОВ (глюкоза напрямую) + вегетативной нервной системой (симпатика → глюкагон, парасимпатика → инсулин); гипофиз не участвует. Дефицит инсулина — сахарный диабет 1 типа (гипергликемия, глюкозурия, кетоз, полиурия); резистентность — диабет 2 типа.

Источник: public/library/physiology/krov-endokrin.doc — контрольные вопросы (занятие 5), №9
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 5 (id=krov-endokrin-0-5), контрольный вопрос 9$ans$
 where id = 'f3fb1fe6-84bd-4710-d489-25b50400852a'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №19
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 19
update public.exam_questions
   set answer = $ans$Рефлекторная регуляция: хеморецепторы — ПЕРИФЕРИЧЕСКИЕ (каротидные/аортальные тельца: pO₂ ↓ — главный, pCO₂ ↑, pH ↓) и ЦЕНТРАЛЬНЫЕ (продолговатый мозг — pH ликвора через CO₂ — главный регулятор вентиляции); рецепторы растяжения лёгких (Геринг-Брейер — вагус); ирритантные, J-рецепторы; проприорецепторы мышц (Маршак).

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №19
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 19$ans$
 where id = '8d6d9990-38b4-2879-d503-b1feba593fcf'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №4
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 4
update public.exam_questions
   set answer = $ans$Сопротивление дыханию: эластическое (тяга лёгких: эластические волокна + поверхностное натяжение альвеол). СУРФАКТАНТ — альвеолоциты 2-го типа, фосфолипопротеид (ДПФХ): снижает поверхностное натяжение в 5–10 раз → предотвращает ателектаз мелких альвеол (закон Лапласа), снижает работу вдоха, препятствует отёку. Дефицит (недоношенные — СДР, курение) → ателектазы, отёк.

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №4
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 4$ans$
 where id = 'abce745c-12c7-de04-42ca-68761fcca11b'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физ.крови-эндМБХ 22.doc — контрольные вопросы (занятие 3), №2
--   эталон: public/content/physiology/krov-endokrin.json, занятие 3 (id=krov-endokrin-0-3), контрольный вопрос 2
update public.exam_questions
   set answer = $ans$Система АВО: I группа (00) — агглютиногенов нет, агглютинины α+β; II (A0) — агглютиноген A, агглютинин β; III (B0) — агглютиноген B, агглютинин α; IV (AB) — агглютиногены A+B, агглютининов нет. Правило: одноимённые агглютиноген и агглютинин (A с α, B с β) не могут сосуществовать — при встрече происходит агглютинация.

Источник: public/library/physiology/krov-endokrin.doc — контрольные вопросы (занятие 3), №2
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 3 (id=krov-endokrin-0-3), контрольный вопрос 2$ans$
 where id = '86388b80-201d-9945-41f2-92883375ddb7'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Пищ.обмен toМБХ22.pdf — контрольные вопросы коллоквиума, №1
--   эталон: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 1
update public.exam_questions
   set answer = $ans$СЛЮНА — секрет слюнных желез (околоушные — серозная с амилазой; подчелюстные/подъязычные — смешанная с муцином): 0,5–1,5 л/сут, pH 5,8–8,0, вода 99 % + муцин, амилаза, лизоцим, калликреин, электролиты (Na⁺, K⁺, Cl⁻, HCO₃⁻). РОТОВАЯ ЖИДКОСТЬ = слюна + микроорганизмы ротовой полости + слущенный эпителий + лейкоциты + десневая жидкость + остатки пищи — более сложный состав.

Источник: public/library/physiology/pishchevarenie-obmen.docx — контрольные вопросы коллоквиума, №1
Текст эталона: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 1$ans$
 where id = '5c6e3616-e3d5-7246-70d1-761a21d55e6b'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физ.крови-эндМБХ 22.doc — контрольные вопросы (занятие 2), №3
--   эталон: public/content/physiology/krov-endokrin.json, занятие 2 (id=krov-endokrin-0-2), контрольный вопрос 7
update public.exam_questions
   set answer = $ans$Механизмы регуляции количества эритроцитов: ГУМОРАЛЬНЫЕ — ЭРИТРОПОЭТИН почек (при гипоксии ЮГА → стимуляция эритропоэза), тестостерон, тироксин, глюкокортикоиды, витамин B₁₂ и фолиевая кислота, железо; НЕРВНЫЕ — симпатические влияния (сокращение селезёнки — быстрый выброс депонированных эритроцитов через β₂-рецепторы), адаптационно-трофическое влияние ЦНС на эритропоэз.

Источник: public/library/physiology/krov-endokrin.doc — контрольные вопросы (занятие 2), №3
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 2 (id=krov-endokrin-0-2), контрольный вопрос 7$ans$
 where id = '632d62ea-7920-678e-0305-60168fdd7507'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Пищ.обмен toМБХ22.pdf — контрольные вопросы коллоквиума, №23
--   эталон: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 23
update public.exam_questions
   set answer = $ans$Непрямая калориметрия — принцип: по ГАЗООБМЕНУ (потребление O₂, выделение CO₂) → ДК = CO₂/O₂ → вид окисляемого субстрата → КАЛОРИЧЕСКИЙ ЭКВИВАЛЕНТ КИСЛОРОДА (таблица по ДК) → энерготраты = O₂(л) × эквивалент. ЗАДАЧА: потреблено 0,4 л O₂, выдохнуто 0,36 л CO₂ → ДК = 0,9 → эквивалент ~4,92 ккал/л → энергия = 0,4 × 4,92 ≈ 2 ккал/мин.

Источник: public/library/physiology/pishchevarenie-obmen.docx — контрольные вопросы коллоквиума, №23
Текст эталона: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 23$ans$
 where id = 'a6001054-bddb-c3e4-a5ad-cc6cb5ac233f'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №27
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 27
update public.exam_questions
   set answer = $ans$Отделы сосудистого русла: КОМПРЕССИОННАЯ КАМЕРА (аорта — эластический возврат), РЕЗИСТИВНЫЕ (артериолы — сопротивление), ОБМЕННЫЕ (капилляры), ЁМКОСТНЫЕ (вены — депо), ШУНТЫ. Законы гидродинамики: ПУАЗЕЙЛЯ (Q = ΔP·πr⁴/8ηL — сопротивление ∝ 1/r⁴), НЕРАЗРЫВНОСТИ СТРУИ (линейная скорость ∝ 1/площадь сечения — минимум в капиллярах), БЕРНУЛЛИ, ОСНОВНОЕ УРАВНЕНИЕ ГЕМОДИНАМИКИ (Q = ΔP/R) — расчёт кровотока и давления.

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №27
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 27$ans$
 where id = '056e4f26-276d-4846-f32c-bba610aa65e3'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (занятие 4), №5
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 4 (id=vozbudimye-sistemy-2-4), контрольный вопрос 5
update public.exam_questions
   set answer = $ans$Нервно-мышечный синапс: концевые ветвления аксона с везикулами ацетилхолина; синаптическая щель ~20 нм; субсинаптическая мембрана с N-холинорецепторами. Механизм: ПД → Ca²⁺-вход → экзоцитоз АХ → рецепторы → катионный ток → ПКП (потенциал концевой пластинки) → ПД волокна. Свойства: одностороннее проведение, синаптическая задержка 0,2–0,5 мс, утомляемость (истощение медиатора), высокая чувствительность к кураре и агентам, действующим на Ca²⁺ и холинэстеразу.

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (занятие 4), №5
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 4 (id=vozbudimye-sistemy-2-4), контрольный вопрос 5$ans$
 where id = '771996c8-7eac-824d-bd47-4246caeccdbc'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (занятие 2), №13
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 2 (id=vozbudimye-sistemy-2-2), контрольный вопрос 13
update public.exam_questions
   set answer = $ans$Полярный закон раздражения (Пфлюгер): при замыкании цепи постоянного тока возбуждение возникает под катодом (деполяризация мембраны — катэлектротон), при размыкании — под анодом (после исчезновения гиперполяризации мембрана оказывается вблизи порога — анэлектротоническое возбуждение). Порог под анодом выше, чем под катодом.

![Полярный закон раздражения](/content/physiology/images/vozb-polyarnyj-zakon.png)

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (занятие 2), №13
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 2 (id=vozbudimye-sistemy-2-2), контрольный вопрос 13$ans$
 where id = 'f763f2cd-34aa-6e81-5366-0643d91cfe40'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №17
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 17
update public.exam_questions
   set answer = $ans$Внутрисердечные нервные механизмы: МЕТАСИМПАТИЧЕСКИЕ ганглии сердца — внутрисердечные рефлекторные дуги (афферентные, вставочные, эфферентные нейроны в стенке сердца); КАРДИОСТИМУЛИРУЮЩИЕ рефлексы — растяжение правого предсердия → тахикардия (Бейнбридж-подобные); КАРДИОИНГИБИРУЮЩИЕ — перерастяжение → угнетение автоматии; функция — поддержание равенства выбросов желудочков и адаптация к притоку без ЦНС (сохраняются после денервации).

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №17
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 17$ans$
 where id = 'b4c527af-e90b-266f-e0b2-f9e1b047d843'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №34
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 34
update public.exam_questions
   set answer = $ans$Поворотно-противоточная система: НИСХОДЯЩЕЕ колено петли Генле проницаемо для воды (выход в интерстиций — концентрирование), ВОСХОДЯЩЕЕ активно выкачивает NaCl (непроницаемо для воды) → одиночный эффект множится противотоком → градиент интерстиция 300→1200 мосмоль/л (+ МОЧЕВИНА из собирательных трубок под АДГ); собирательные трубки проходят градиент → при АДГ — концентрированная моча (до 1200), без АДГ — разбавленная (50–100).

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №34
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 34$ans$
 where id = '7fbb355b-87b5-4ac8-7745-d98d45f67d95'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №31
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 31
update public.exam_questions
   set answer = $ans$Канальцевая реабсорбция — обратное всасывание веществ из просвета в кровь: механизмы — пассивный (вода-осмос, мочевина-диффузия), первично-активный (Na⁺/K⁺-насос), вторично-активный (глюкоза, аминокислоты с Na⁺), пиноцитоз (белки). ОБЛИГАТНАЯ реабсорбция — ПРОКСИМАЛЬНЫЙ КАНДЛЕЦ: постоянная нерегулируемая (65–80 % воды изотонически, вся глюкоза, аминокислоты, большая часть Na⁺).

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №31
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 31$ans$
 where id = '4c28b5bf-8655-8c52-fbfb-5ea96eed01f5'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физ.крови-эндМБХ 22.doc — контрольные вопросы (занятие 1), №1
--   эталон: public/content/physiology/krov-endokrin.json, занятие 1 (id=krov-endokrin-0-1), контрольный вопрос 1
update public.exam_questions
   set answer = $ans$Кровь — жидкая соединительная ткань внутренней среды: 55 % плазма (вода 91–92 %, белки 7–8 %, электролиты, метаболиты) + 45 % форменные элементы (эритроциты, лейкоциты, тромбоциты). Константы: объём 4–6 л (6–8 % массы тела), плотность 1,050–1,060, вязкость 4,5–5,0, рН 7,35–7,45, гематокрит 36–49 %. Функции: транспортная (O₂, CO₂, питательные вещества, гормоны, продукты обмена), защитная (иммунитет, свёртывание), регуляторная (гуморальная регуляция, терморегуляция), гомеостатическая (рН, температура, водно-солевой баланс).

Источник: public/library/physiology/krov-endokrin.doc — контрольные вопросы (занятие 1), №1
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 1 (id=krov-endokrin-0-1), контрольный вопрос 1$ans$
 where id = 'e1d14833-ffa7-1499-bb41-1f069fe35591'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (занятие 3), №12
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 3 (id=vozbudimye-sistemy-2-3), контрольный вопрос 12
update public.exam_questions
   set answer = $ans$Классификация Эрлангера–Гассера: Aα (толстые миелиновые, 70–120 м/с — двигательные и проприоцептивные), Aβ (40–70 м/с — осязание), Aγ, Aδ (15–30 м/с — острая боль, температура), B (тонкие миелиновые вегетативные преганглионарные, 3–15 м/с), C (безмиелиновые, 0,5–2 м/с — медленная боль, постганглионарные симпатические).

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (занятие 3), №12
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 3 (id=vozbudimye-sistemy-2-3), контрольный вопрос 12$ans$
 where id = 'da33b383-4325-87de-e2da-cd723a1e8f75'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физ.крови-эндМБХ 22.doc — контрольные вопросы (занятие 5), №2
--   эталон: public/content/physiology/krov-endokrin.json, занятие 5 (id=krov-endokrin-0-5), контрольный вопрос 2
update public.exam_questions
   set answer = $ans$Эндокринная система: ЦЕНТРАЛЬНЫЕ железы — гипоталамус (нейросекреторные ядра), гипофиз (аденогипофиз — тропные гормоны, нейрогипофиз — окситоцин/АДГ), эпифиз; ПЕРИФЕРИЧЕСКИЕ — щитовидная, паращитовидные, надпочечники (кора + мозговое вещество), поджелудочная железа, половые железы, тимус; ДИФФУЗНАЯ (APUD-система) — эндокриноциты ЖКТ, бронхов и др. Виды регуляции желез: 1) ГИПОТАЛАМО-ГИПОФИЗАРНЫЙ контроль (либерины/статины → тропные гормоны → периферические железы + отрицательная ОС); 2) САМОРЕГУЛЯЦИЯ уровнем метаболита (глюкоза → инсулин; Ca²⁺ → паратгормон/кальцитонин); 3) ПРЯМАЯ НЕРВНАЯ регуляция (мозговое вещество надпочечников, эпифиз); 4) АВТОНОМНАЯ регуляция (внутриклеточные механизмы).

Источник: public/library/physiology/krov-endokrin.doc — контрольные вопросы (занятие 5), №2
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 5 (id=krov-endokrin-0-5), контрольный вопрос 2$ans$
 where id = '100623d5-cef7-cae2-3eb8-97a1e3a3d749'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (занятие 2), №10
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 2 (id=vozbudimye-sistemy-2-2), контрольный вопрос 10
update public.exam_questions
   set answer = $ans$Закон частоты: для гомогенной системы частота ПД воспроизводит частоту раздражения до лабильности; для гетерогенной — амплитуда и частота суммарного ответа растут с частотой до оптимума. Лабильность (Введенский) — максимальная частота ПД, воспроизводимая структурой «1:1», определяется длительностью ПД и абсолютной рефрактерности. лабильность: Брин, с. 26; Ухтомский, собр. соч..

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (занятие 2), №10
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 2 (id=vozbudimye-sistemy-2-2), контрольный вопрос 10$ans$
 where id = '391c970f-d9bd-adfa-c6d7-477eaed81d29'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №4
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 4
update public.exam_questions
   set answer = $ans$ПД кардиомиоцитов желудочков: фаза 0 — быстрая деполяризация (Na⁺ через быстрые каналы, 1–2 мс, до +30 мВ); фаза 1 — начальная быстрая реполяризация (K⁺-выход, Cl⁻-вход); фаза 2 — ПЛАТО (медленные Ca²⁺-каналы уравновешивают K⁺-выход, ~200 мс, потенциал ~0 мВ); фаза 3 — быстрая реполяризация (K⁺-выход, закрытие Ca²⁺-каналов); фаза 4 — покой (−90 мВ, диастола, насосы восстанавливают градиенты).

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №4
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 4$ans$
 where id = '35e3765d-dd8f-5ee5-1a39-e269910c4f80'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (занятие 3), №4
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 3 (id=vozbudimye-sistemy-2-3), контрольный вопрос 4
update public.exam_questions
   set answer = $ans$Синапс — контакт между нейронами (или нейроном и эффектором). Межнейрональные синапсы: химические (медиатор, синаптическая щель, одностороннее проведение, задержка 0,2–0,5 мс, утомляемость) и электрические (нексусы — щелевые контакты, прямая передача локальных токов, без задержки, двусторонние). Химический механизм: ПД → деполяризация пресинапса → Ca²⁺-вход → экзоцитоз медиатора → рецепторы постсинапса → ионный ток → ВПСП/ТПСП. синапс: Агаджанян, с. 52–57; Брин, с. 68; Атлас Чеснокова, с. 8.

![Виды межнейрональных синапсов](/content/physiology/images/vozb-sinapsy.png)

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (занятие 3), №4
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 3 (id=vozbudimye-sistemy-2-3), контрольный вопрос 4$ans$
 where id = 'e7a14f85-2119-431b-c5e9-f5e9cb3f3b5b'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №29
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 29
update public.exam_questions
   set answer = $ans$Артериальный пульс — колебания стенки артерий от выброса УО; методы — ПАЛЬПАЦИЯ (частота, ритм, наполнение, напряжение) и СФИГМОГРАФИЯ (графическая запись). Сфигмограмма: АНАКРОТА (быстрый подъём — изгнание УО), КАТАКРОТА (спад), ИНЦИЗУРА (провал — закрытие полулунных клапанов), ДИКРОТИЧЕСКИЙ ПОДЪЁМ (отражение крови от клапанов) — вторая волна на катакроте.

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №29
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 29$ans$
 where id = 'f6124222-5135-4346-5271-023c930c13e2'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Пищ.обмен toМБХ22.pdf — контрольные вопросы коллоквиума, №15
--   эталон: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 15
update public.exam_questions
   set answer = $ans$Переваривание БЕЛКОВ: ЖЕЛУДОК — пепсин (HCl активирует пепсиноген; денатурация белков) → полипептиды; ДВЕНАДЦАТИПЕРСТНАЯ — ТРИПСИН и ХИМОТРИПСИН (энтерокиназа активирует трипсиноген → трипсин активирует остальные — каскад; карбоксипептидазы) → олигопептиды; ТОНКИЙ КИШЕЧНИК (пристеночное) — аминопептидазы/дипептидазы → АМИНОКИСЛОТЫ → всасывание (Na⁺-зависимый активный транспорт).

Источник: public/library/physiology/pishchevarenie-obmen.docx — контрольные вопросы коллоквиума, №15
Текст эталона: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 15$ans$
 where id = 'f0f647d3-b2f6-8abc-f796-72c192b5c746'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №26
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 26
update public.exam_questions
   set answer = $ans$Гуморальная регуляция сердца: КАТЕХОЛАМИНЫ (адреналин, НА — β1: положительные все эффекты), ТИРОКСИН (тахикардия, усиление обмена), ГЛЮКОКОРТИКОИДЫ (сенсибилизация к катехоламинам), ГЛЮКАГОН (инотропный), ИОНЫ: Ca²⁺ (инотропный ↑), K⁺ (угнетение при гиперкалиемии), АНП (тормозящее влияние), АДГ (в сосуды), глюкагон, инсулин. Гуморальные факторы действуют медленнее нервных, но длительнее.

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №26
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 26$ans$
 where id = 'ce8f1e2f-eb30-cf20-6fbc-69a64a41a2a5'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №9
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 9
update public.exam_questions
   set answer = $ans$Транспорт CO₂: 70–75 % бикарбонаты (HCO₃⁻), ~20 % карбгемоглобин (аминогруппы глобина), 5–10 % растворённый. КАРБОАНГИДРАЗА (эритроциты): CO₂ + H₂O ↔ H₂CO₃ (в тканях гидратация, в лёгких дегидратация — выведение); хлорный сдвиг (HCO₃⁻ ↔ Cl⁻); эффект Холдейна — дезоксигемоглобин лучше связывает CO₂.

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №9
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 9$ans$
 where id = 'ca1bb77b-ff7d-a0d9-5bbc-f254bfff579a'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Пищ.обмен toМБХ22.pdf — контрольные вопросы коллоквиума, №13
--   эталон: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 13
update public.exam_questions
   set answer = $ans$Виды моторики кишечника: ПЕРИСТАЛЬТИКА — поступательное продвижение химуса (рефлекс: растяжение → сокращение за химусом, расслабление впереди — местная дуга метасимпатической системы); РИТМИЧЕСКАЯ СЕГМЕНТАЦИЯ — перемешивание (циркулярный слой); МАЯТНИКООБРАЗНЫЕ — перемешивание (продольный слой); массовые сокращения толстой кишки (дефекация). Регуляция — метасимпатика + вагус ↑/симпатика ↓.

Источник: public/library/physiology/pishchevarenie-obmen.docx — контрольные вопросы коллоквиума, №13
Текст эталона: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 13$ans$
 where id = '4ec2470f-f214-5583-a188-947274b8fdb2'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физ.крови-эндМБХ 22.doc — контрольные вопросы (занятие 1), №7
--   эталон: public/content/physiology/krov-endokrin.json, занятие 1 (id=krov-endokrin-0-1), контрольный вопрос 7
update public.exam_questions
   set answer = $ans$Гемоглобин — хромопротеид эритроцитов: 1 молекула = ГЛОБИН (4 полипептидные цепи: 2α + 2β у взрослого; у плода — 2α + 2γ, фетальный HbF с большим сродством к O₂) + 4 ГЕМА (протопорфирин + Fe²⁺). Норма: мужчины 130–160 г/л, женщины 120–140 г/л; 1 г Hb связывает 1,34 мл O₂. Соединения: ОКСИГЕМОГЛОБИН HbO₂ (лёгкие, обратимо, Fe²⁺), КАРБГЕМОГЛОБИН HbCO₂ (CO₂ на аминогруппы глобина, ~20 % CO₂), ВОССТАНОВЛЕННЫЙ Hb (отдал O₂ в тканях), МЕТГЕМОГЛОБИН (Fe³⁺ — не связывает O₂, отравление окислителями), КАРБОКСИГЕМОГЛОБИН HbCO (CO — сродство в 200–300 раз выше O₂ — угарное отравление). Функция — перенос O₂ и CO₂ (дыхательная). Методы определения: колориметрический Сали (HCl → хлоргемин → гематометр), гемиглобинцианидный (спектрофотометрия).

Источник: public/library/physiology/krov-endokrin.doc — контрольные вопросы (занятие 1), №7
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 1 (id=krov-endokrin-0-1), контрольный вопрос 7$ans$
 where id = '98c02c89-06ae-6eaa-0d18-b63c3aeef99d'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №9
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 9
update public.exam_questions
   set answer = $ans$Одиночный цикл деятельности сердца: СИСТОЛА ЖЕЛУДОЧКОВ 0,33 с — асинхронное сокращение (0,05 с: возбуждение охватывает желудочки, АВ-клапаны закрываются — I тон), изоволюмическое сокращение (0,05 с: все клапаны закрыты, давление ↑), быстрое изгнание (0,12 с: полулунные открыты, пик давления 120 мм рт.ст.), медленное изгнание (0,13 с); ДИАСТОЛА — протодиастола (II тон), изоволюмическое расслабление, быстрое и медленное наполнение, пресистола.

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №9
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 9$ans$
 where id = '57c8e026-5d9f-58ee-3e9d-99b8459c741f'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (занятие 4), №8
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 4 (id=vozbudimye-sistemy-2-4), контрольный вопрос 8
update public.exam_questions
   set answer = $ans$Гладкая мышца: клетки веретенообразные, без поперечной исчерченности, с нексусами; автоматия, пластичность, высокая чувствительность к гормонам; ПД кальциевый, сокращение медленное и длительное (Ca²⁺ в основном из межклеточной среды, регуляция через кальмодулин-зависимый путь). Отличия от скелетной: меньшая возбудимость и лабильность, непроизвольность, способность к длительным тоническим сокращениям без утомления.

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (занятие 4), №8
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 4 (id=vozbudimye-sistemy-2-4), контрольный вопрос 8$ans$
 where id = 'a9e263c1-e2ab-ed34-0ac6-a1f59275476e'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Пищ.обмен toМБХ22.pdf — контрольные вопросы коллоквиума, №4
--   эталон: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 4
update public.exam_questions
   set answer = $ans$Желудочный сок: 1,5–2,5 л/сут, pH 1,5–1,8: HCl (париетальные клетки), ПЕПСИН + ГАСТРИКСИН (протеазы из пепсиногена главных клеток), ЛИПАЗА (слабая), СЛИЗЬ (мукоциты), ВНУТРЕННИЙ ФАКТОР КАСЛА (B₁₂). Фазы секреции: I СЛОЖНОРЕФЛЕКТОРНАЯ (вагус), II ЖЕЛУДОЧНАЯ (химус + гастрин), III КИШЕЧНАЯ (секретин/ХЦК — корригирующая).

Источник: public/library/physiology/pishchevarenie-obmen.docx — контрольные вопросы коллоквиума, №4
Текст эталона: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 4$ans$
 where id = '82f06c75-ccde-17a2-f456-27bde1849b93'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (вводное занятие), №3
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 1 (id=vozbudimye-sistemy-1-1), контрольный вопрос 3
update public.exam_questions
   set answer = $ans$Гомеостаз (Кэннон) — относительное постоянство внутренней среды организма; гомеокинез — динамический характер поддержания постоянства (константы постоянно колеблются вокруг рабочего уровня). Жёсткие константы — отклонение недопустимо (рН крови 7,35–7,45, осмолярность, температура тела, содержание Na⁺, K⁺); пластичные — широко колеблются в интересах организма (уровень глюкозы, АД, число форменных элементов крови).

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (вводное занятие), №3
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 1 (id=vozbudimye-sistemy-1-1), контрольный вопрос 3$ans$
 where id = '90e560e5-d62a-8b7e-acf8-b2eab56e6b9b'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физ.крови-эндМБХ 22.doc — контрольные вопросы (занятие 5), №5
--   эталон: public/content/physiology/krov-endokrin.json, занятие 5 (id=krov-endokrin-0-5), контрольный вопрос 5
update public.exam_questions
   set answer = $ans$Щитовидная железа: ФОЛЛИКУЛЯРНЫЕ клетки — Т3 и Т4 (из тирозина + йод): регуляция ЭНЕРГООБМЕНА (основной обмен ↑, теплопродукция ↑), РОСТА И РАЗВИТИЯ (соматомедины синергизм, дифференцировка тканей), ЦНС (возбудимость ↑, у детей — развитие мозга), сердечно-сосудистой (ЧСС ↑), торможение иммунитета? нет. МЕХАНИЗМ РЕГУЛЯЦИИ: гипоталамус (тиреолиберин) → ТТГ → щитовидка → T3/T4 → отрицательная ОС на ТТГ и тиреолиберин. ГИПОФУНКЦИЯ у детей — кретинизм (умственная отсталость, карликовость), у взрослых — микседема (обмен ↓, одутловатость, медлительность); ГИПЕРФУНКЦИЯ — тиреотоксикоз (обмен ↑ на 40–80 %, тахикардия, экзофтальм, похудание).

Источник: public/library/physiology/krov-endokrin.doc — контрольные вопросы (занятие 5), №5
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 5 (id=krov-endokrin-0-5), контрольный вопрос 5$ans$
 where id = 'dee00155-aeda-442e-232b-d8b1d2e6e350'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №27
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 27
update public.exam_questions
   set answer = $ans$Нефрон: КАПСУЛА с клубочком (фильтрация — ультрафильтрат без белков/клеток); ПРОКСИМАЛЬНЫЙ ИЗВИТОЙ (облигатная реабсорбция: глюкоза, аминокислоты, Na⁺ 65 %, вода; секреция H⁺); ПЕТЛЯ ГЕНЛЕ (нисходящее — вода; восходящее — активный NaCl — множительный механизм); ДИСТАЛЬНЫЙ ИЗВИТОЙ (факультативная реабсорбция Na⁺ — альдостерон; секреция K⁺, H⁺); СОБИРАТЕЛЬНЫЕ ТРУБКИ (вода/мочевина — АДГ, концентрирование). Классификация нефронов: корковые (короткие петли) и юкстамедуллярные (длинные петли — мощное концентрирование).

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №27
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 27$ans$
 where id = '0faab838-922e-78b3-0f3c-dba91921cae9'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №16
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 16
update public.exam_questions
   set answer = $ans$Миогенная саморегуляция: ОСНОВНОЙ ЗАКОН СЕРДЦА СТАРЛИНГА (Франк-Старлинг) — сила сокращения пропорциональна исходной длине волокон (венозный приток определяет КДО → растяжение → сила ↑) — гетерометрический механизм; ФЕНОМЕН АНРЕПА — при повышении давления в аорте сила сокращений ↑ без изменения длины — гомеометрический механизм; ХРОНОИНОТРОПИЯ (лестница Боудича) — при увеличении ЧСС сила ↑ (накопление Ca²⁺ в клетках между сокращениями).

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №16
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 16$ans$
 where id = 'f100ba74-db6a-a1f5-82c0-72c4fd1bee0f'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №3
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 3
update public.exam_questions
   set answer = $ans$Объёмы и ёмкости: ДО ~500 мл; РОВД ~2000; РОВЫД ~1500; ОО ~1300; ЖЕЛ = ДО+РОВД+РОВЫД ~3500–4500 мл; ФОЕ = РОВЫД+ОО ~2500; ОЕЛ = ЖЕЛ+ОО ~5–6 л. Методы: спирометрия (ДО, РОВД, РОВЫД, ЖЕЛ), спирография (график), остаточный объём — газовые методы (гелий) — спирометрией НЕ определяется.

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №3
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 3$ans$
 where id = 'cd91ef6d-221e-6829-9cb0-22a835f1f9bb'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физ.крови-эндМБХ 22.doc — контрольные вопросы (занятие 1), №5
--   эталон: public/content/physiology/krov-endokrin.json, занятие 1 (id=krov-endokrin-0-1), контрольный вопрос 5
update public.exam_questions
   set answer = $ans$Плазма: БЕЛКИ 7–8 % (65–85 г/л) — альбумины (55–60 %, онкотическое давление, транспорт), глобулины α/β (транспорт липидов, гормонов, железа), γ-глобулины (антитела), фибриноген (2–4 г/л, свёртывание); ЭЛЕКТРОЛИТЫ (0,9 %): Na⁺ 140, K⁺ 5, Ca²⁺ 2,5, Cl⁻ 104, HCO₃⁻ 24 ммоль/л — создают 96 % осмотического давления; НЕОРГАНИЧЕСКИЕ и ОРГАНИЧЕСКИЕ вещества: глюкоза 3,3–5,5 ммоль/л, мочевина, липиды, гормоны. Константы: рН 7,35–7,45, осмотическое давление 7,6–8,1 атм (эквивалент 0,9 % NaCl), онкотическое 25–30 мм рт.ст., плотность 1,025–1,034, вязкость 1,5–2,0.

Источник: public/library/physiology/krov-endokrin.doc — контрольные вопросы (занятие 1), №5
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 1 (id=krov-endokrin-0-1), контрольный вопрос 5$ans$
 where id = '9cae85ba-e9f2-f032-02b1-e1faf5e8a358'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №15
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 15
update public.exam_questions
   set answer = $ans$Систолический (ударный) объём ~70 мл покой, минутный объём ~5 л/мин = УО × ЧСС; конечнодиастолический ~130 мл, конечносистолический ~60 мл; фракция выброса 55–65 %. Методы определения: МЕТОД ФИКА (МОК = потребление O₂ / артериовенозная разница), РАЗВЕДЕНИЕ ИНДИКАТОРА (термодилюция, краситель — Стюарта-Гамильтона), ЭХОКАРДИОГРАФИЯ (УО = КДО − КСО по объёмам полостей), тетраполярная РЕОГРАФИЯ, баллистокардиография.

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №15
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 15$ans$
 where id = '13d7fcae-4f28-7f7e-40ef-00fa480d1051'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Пищ.обмен toМБХ22.pdf — контрольные вопросы коллоквиума, №10
--   эталон: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 10
update public.exam_questions
   set answer = $ans$Панкреатический сок: 1,5–2,5 л/сут, pH 7,8–8,8: БИКАРБОНАТЫ (нейтрализация HCl), ПРОТЕАЗЫ — зимогены (трипсиноген → трипсин энтерокиназой; химотрипсиноген → химотрипсин трипсином; карбоксипептидазы), АМИЛАЗА, ЛИПАЗА, НУКЛЕАЗЫ, ЭЛАСТАЗА. Фазы секреции: I СЛОЖНОРЕФЛЕКТОРНАЯ (вагус — ферменты), II ЖЕЛУДОЧНАЯ, III КИШЕЧНАЯ (главная: секретин — бикарбонаты, ХЦК — ферменты).

Источник: public/library/physiology/pishchevarenie-obmen.docx — контрольные вопросы коллоквиума, №10
Текст эталона: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 10$ans$
 where id = '2dd8acd6-5250-3aa6-9aff-c0532a401c2d'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №14
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 14
update public.exam_questions
   set answer = $ans$Тоны сердца: I — систолический (низкий, длинный: закрытие створчатых клапанов + сокращение желудочков + сосочковые мышцы); II — диастолический (высокий, короткий: закрытие полулунных); III (быстрое наполнение), IV (пресистолический). Методы: АУСКУЛЬТАЦИЯ (4 точки: аорта — 2-е межреберье справа; лёгочная — слева; трёхстворчатый — мечевидный отросток; митральный — верхушка), ФКГ (графическая регистрация с частотными фильтрами, синхронно с ЭКГ).

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №14
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 14$ans$
 where id = '821c1d9b-9d48-f848-60cf-02df4a529734'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (занятие 2), №2
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 2 (id=vozbudimye-sistemy-2-2), контрольный вопрос 2
update public.exam_questions
   set answer = $ans$Закон силы для гомогенной системы: при достижении порога ПД возникает сразу максимальной амплитуды («всё или ничего»), увеличение силы сверхпорогового раздражителя амплитуду не меняет. Для гетерогенной системы: чем больше сила раздражителя, тем больше амплитуда суммарного ответа (вовлекаются волокна с более высокими порогами), но до определённых пределов (максимальный порог).

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (занятие 2), №2
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 2 (id=vozbudimye-sistemy-2-2), контрольный вопрос 2$ans$
 where id = 'ed8db502-7a3c-9de7-83fa-d8a15d1dd073'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (занятие 1), №8
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 1 (id=vozbudimye-sistemy-2-1), контрольный вопрос 12
update public.exam_questions
   set answer = $ans$Динамика натриевых каналов: в покое m-ворота закрыты, h-ворота открыты (канал «закрыт, но готов»). Деполяризация смещает заряд белка-сенсора напряжения, открывая M-ворота (активация). Продолжительная деполяризация закрывает H-ворота изнутри (инактивация). При реполяризации до уровня покоя канал возвращается в исходное состояние. Рост заряда мембраны при гиперполяризации «стабилизирует» канал, деполяризация — активирует и инактивирует. механизм каналов: Агаджанян, с. 22–30; Судаков, с. 33–46.

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (занятие 1), №8
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 1 (id=vozbudimye-sistemy-2-1), контрольный вопрос 12$ans$
 where id = '15cc792b-7c97-2de9-bdc5-4afe403de621'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №8
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 8
update public.exam_questions
   set answer = $ans$Кривая диссоциации HbO₂ — S-образная: плато 60–100 мм рт.ст. (связывание в лёгких — буфер), крутой участок 10–40 (отдача в тканях); Р50 ~26 мм рт.ст. Факторы сдвига ВПРАВО (сродство ↓, отдача ↑): pH ↓ (эффект Бора), pCO₂ ↑, температура ↑, 2,3-ДФГ ↑; ВЛЕВО (сродство ↑): pH ↑, pCO₂ ↓, t ↓, 2,3-ДФГ ↓, HbF. КЕК = Hb × 1,34 мл/г (~200 мл/л при Hb 150 г/л).

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №8
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 8$ans$
 where id = '94a92229-ca4e-565d-4a91-3bb04619f969'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Пищ.обмен toМБХ22.pdf — контрольные вопросы коллоквиума, №16
--   эталон: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 16
update public.exam_questions
   set answer = $ans$Переваривание УГЛЕВОДОВ: РОТОВАЯ ПОЛОСТЬ — АМИЛАЗА СЛЮНЫ (крахмал → декстрины/мальтоза; действует до закисления); ЖЕЛУДОК — продолжается амилазой слюны в глубине комка (кратко); ДВЕНАДЦАТИПЕРСТНАЯ — ПАНКРЕАТИЧЕСКАЯ АМИЛАЗА (основная: крахмал → мальтоза); ТОНКИЙ КИШЕЧНИК (пристеночное) — МАЛЬТАЗА, САХАРАЗА, ЛАКТАЗА (дисахариды → моносахара: глюкоза, фруктоза, галактоза) → всасывание (Na⁺-зависимый СГЛТ-1).

Источник: public/library/physiology/pishchevarenie-obmen.docx — контрольные вопросы коллоквиума, №16
Текст эталона: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 16$ans$
 where id = '7dd899a3-4da1-c235-b533-3a59358715f1'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Пищ.обмен toМБХ22.pdf — контрольные вопросы коллоквиума, №6
--   эталон: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 6
update public.exam_questions
   set answer = $ans$Желчь (0,8–1 л/сут, печень непрерывно, депо — желчный пузырь): ЖЕЛЧНЫЕ КИСЛОТЫ (из холестерина — эмульгирование жиров, мицеллы), БИЛИРУБИН (из гемоглобина — желчный пигмент), холестерин, фосфолипиды, слизь. Функции: эмульгирование жиров, активация липазы, всасывание жирорастворимых витаминов (A, D, E, K), стимуляция моторики/секреции, бактерицидное.

Источник: public/library/physiology/pishchevarenie-obmen.docx — контрольные вопросы коллоквиума, №6
Текст эталона: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 6$ans$
 where id = '82fb7f54-523f-aaad-e7b0-d620db88a676'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №28
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 28
update public.exam_questions
   set answer = $ans$Образование первичной мочи: УЛЬТРАФИЛЬТРАЦИЯ в клубочке — пассивный переход плазмы через фильтрационный барьер (эндотелий с фенестрами + базальная мембрана + подоциты) под действием фильтрационного давления ~15 мм рт.ст.; селективность по размеру и заряду (белки и клетки не проходят — отрицательная мембрана); 150–180 л/сут, изоосмотично.

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №28
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 28$ans$
 where id = '5b9c2d82-fab7-c6b3-6f46-ccf91bcc9fbf'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (вводное занятие), №1
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 1 (id=vozbudimye-sistemy-1-1), контрольный вопрос 1
update public.exam_questions
   set answer = $ans$Физиология изучает функции живых организмов и механизмы их регуляции; в отличие от морфологических наук (анатомия, гистология), которые описывают строение, физиология отвечает на вопрос «как работает» и «почему так изменяется». Основные вопросы: функции клеток и органов, механизмы поддержания гомеостаза, взаимодействие органов в функциональных системах, регуляция нервной и гуморальной системами.

![Схема к вопросу о предмете физиологии](/content/physiology/images/vozb-predmet-fiziologii.png)

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (вводное занятие), №1
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 1 (id=vozbudimye-sistemy-1-1), контрольный вопрос 1$ans$
 where id = '30faac0b-301e-87b9-0cf6-461eb3d7804e'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №16
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 16
update public.exam_questions
   set answer = $ans$Дыхательный центр — нейроны ретикулярной формации ПРОДОЛГОВАТОГО МОЗГА (инспираторные/экспираторные): доказательство — перерезки ствола (выше моста — норма; низ моста без пневмотаксического — апнейзис; разрушение продолговатого мозга — апноэ); раздражение электричеством — изменение дыхания (Н. А. Миславский 1885).

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №16
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 16$ans$
 where id = '8d5f147b-799f-a38f-a627-94f6934a5b17'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Пищ.обмен toМБХ22.pdf — контрольные вопросы коллоквиума, №29
--   эталон: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 29
update public.exam_questions
   set answer = $ans$Химическая терморегуляция — РЕГУЛЯЦИЯ ТЕПЛОПРОДУКЦИИ (задний гипоталамус): СМЫСЛОВОЙ ТЕРМОГЕНЕЗ — МЫШЕЧНАЯ ДРОЖЬ (асинхронные изометрические сокращения — вся энергия в тепло, γ-мотонейроны) + холодовой тонус мышц; НЕСОКРАТИТЕЛЬНЫЙ ТЕРМОГЕНЕЗ — усиление окислительных процессов (печень, бурый жир — термогенин у новорождённых); РЕГУЛЯТОРЫ — симпатическая НС (НА), тироксин, адреналин (обмен ↑).

Источник: public/library/physiology/pishchevarenie-obmen.docx — контрольные вопросы коллоквиума, №29
Текст эталона: public/content/physiology/pishchevarenie-obmen.json, занятие 6 (id=pishchevarenie-obmen-0-6), контрольный вопрос 29$ans$
 where id = 'e7c45516-5404-31f4-0d31-afea96c53918'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №2
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 2
update public.exam_questions
   set answer = $ans$Автоматия сердца: субстрат — АТИПИЧНЫЕ кардиомиоциты проводящей системы (Р-клетки узлов, клетки Пуркинье); природа — МЕДЛЕННАЯ ДИАСТОЛИЧЕСКАЯ ДЕПОЛЯРИЗАЦИЯ (спонтанные токи: f-каналы If — вход Na⁺, убывающий выход K⁺, T-тип Ca²⁺) до порога; проведение: СА-узел → межпредсердные пути → АВ-узел (задержка 0,1 с) → пучок Гиса → ножки → Пуркинье; градиент автоматии 60–80 → 40–45 → 20–30 → <20/мин.

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №2
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 2$ans$
 where id = '8885a206-b55c-639e-2bc3-7ec2edc936bb'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.docx — контрольные вопросы (занятие 1), №1
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 1 (id=vozbudimye-sistemy-2-1), контрольный вопрос 1
update public.exam_questions
   set answer = $ans$Биологическая мембрана — двойной липидный слой (фосфолипиды: гидрофильные головки к воде, гидрофобные хвосты внутрь) толщиной ~7–10 нм с интегральными (каналы, насосы, рецепторы) и периферическими белками, гликокаликсом. Роли: липиды — барьер и «растворитель» для липофильных веществ; белки — транспорт (каналы, насосы), рецепция, ферменты; углеводы — узнавание. Транспорт: газы и липофильные вещества — простая диффузия через бислой; вода — через аквапорины и липидный слой (осмос); ионы — через ионные каналы (пассивно) и насосы (активно); глюкоза — облегчённая диффузия через транспортёры и вторично-активный транспорт (с Na⁺). Каналы: по селективности — Na⁺, K⁺, Ca²⁺, Cl⁻; по управлению — потенциалзависимые, хемочувствительные, механочувствительные; по состоянию ворот — активационные (m) и инактивационные (h). подробнее: Агаджанян, гл. 2, с. 8–33; Судаков, гл. 3, с. 32–49; Брин, схемы с. 29; Атлас Чеснокова, с. 79–84.

![Строение биологической мембраны](/content/physiology/images/vozb-membrana.png)

Источник: public/library/physiology/vozbudimye-sistemy.docx — контрольные вопросы (занятие 1), №1
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 1 (id=vozbudimye-sistemy-2-1), контрольный вопрос 1$ans$
 where id = '777271ae-91ea-fbe3-b363-c57a957ff77e'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физ.крови-эндМБХ 22.doc — контрольные вопросы (занятие 1), №3
--   эталон: public/content/physiology/krov-endokrin.json, занятие 1 (id=krov-endokrin-0-1), контрольный вопрос 3
update public.exam_questions
   set answer = $ans$Функции крови: ТРАНСПОРТНАЯ — O₂ и CO₂ (гемоглобин), питательные вещества (глюкоза, аминокислоты, липиды) к клеткам, продукты обмена к органам выделения; ПИТАТЕЛЬНАЯ — доставка веществ от ЖКТ; ДЫХАТЕЛЬНАЯ — связывание и перенос O₂/CO₂ гемоглобином; ЗАЩИТНАЯ — фагоцитоз (лейкоциты), иммунные антитела (γ-глобулины), свёртывание (гемостаз); РЕГУЛЯТОРНАЯ — перенос гормонов и медиаторов, терморегуляция, поддержание рН и водно-солевого баланса (буферные системы).

Источник: public/library/physiology/krov-endokrin.doc — контрольные вопросы (занятие 1), №3
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 1 (id=krov-endokrin-0-1), контрольный вопрос 3$ans$
 where id = '3da33e0d-ef80-3a1a-8ffa-27df9405b7e6'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №1
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 1
update public.exam_questions
   set answer = $ans$Спокойный вдох — активный процесс: диафрагма (купол ↓) + наружные межрёберные (рёбра ↑) → объём грудной полости ↑ → внутриплевральное −5→−8 мм рт.ст., внутрилегочное −2…−3 → воздух входит. Спокойный выдох — ПАССИВНЫЙ: расслабление мышц вдоха → эластическая тяга лёгких → объём ↓, давление +2…+3 → воздух выходит (мышцы выдоха не работают).

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №1
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 1$ans$
 where id = '01ee920c-2b61-369b-804e-4b8d84543015'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физ.крови-эндМБХ 22.doc — контрольные вопросы (занятие 2), №9
--   эталон: public/content/physiology/krov-endokrin.json, занятие 2 (id=krov-endokrin-0-2), контрольный вопрос 15
update public.exam_questions
   set answer = $ans$Защитные системы: НЕСПЕЦИФИЧЕСКИЕ (не зависят от антигена) — КЛЕТОЧНЫЕ: фагоцитоз нейтрофилами и макрофагами (механизм: опсонизация → захват → лизосомы → переваривание; НУК-система — нейтрофильная активация); ГУМОРАЛЬНЫЕ: лизоцим (мурамидаза — разрушение стенки бактерий), интерферон (противовирусный), комплемент (цитолиз, опсонизация), С-реактивный белок; СПЕЦИФИЧЕСКИЕ (иммунитет к конкретному антигену) — КЛЕТОЧНЫЙ: T-лимфоциты (цитотоксические CD8+, хелперы CD4+), ГУМОРАЛЬНЫЙ: B-лимфоциты → плазматические клетки → иммуноглобулины (антитела).

Источник: public/library/physiology/krov-endokrin.doc — контрольные вопросы (занятие 2), №9
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 2 (id=krov-endokrin-0-2), контрольный вопрос 15$ans$
 where id = '2a523b84-dfa7-5c48-f248-2a96e6ec3957'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №11
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 11
update public.exam_questions
   set answer = $ans$ЭКГ во II стандартном отведении: ЗУБЕЦ P — деполяризация предсердий (<0,1 с); ИНТЕРВАЛ PQ — АВ-проведение (0,12–0,2 с); КОМПЛЕКС QRS — деполяризация желудочков (0,06–0,1 с): Q — перегородка, R — основная масса, S — базальные отделы; СЕГМЕНТ ST — полный охват желудочков (изолиния); ЗУБЕЦ T — реполяризация желудочков; ИНТЕРВАЛ QT — электрическая систола; СЕГМЕНТ TP — диастола.

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №11
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 11$ans$
 where id = 'c9e08ca7-e9f8-ddee-854a-54bbf76f07b7'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физ.крови-эндМБХ 22.doc — контрольные вопросы (занятие 3), №10
--   эталон: public/content/physiology/krov-endokrin.json, занятие 3 (id=krov-endokrin-0-3), контрольный вопрос 7
update public.exam_questions
   set answer = $ans$Гемостаз — комплекс механизмов предупреждения и остановки кровотечения при сохранении жидкого состояния крови: 1) СОСУДИСТО-ТРОМБОЦИТАРНЫЙ (первичный) — спазм сосуда + адгезия/агрегация тромбоцитов → белый тромб (микрососуды, время кровотечения 2–4 мин); 2) КОАГУЛЯЦИОННЫЙ (вторичный) — каскад плазменных факторов → фибриновый сгусток (красный тромб, крупные сосуды, время свёртывания 5–12 мин); 3) ФИБРИНОЛИЗ — растворение тромба после заживления. Сохранение жидкого состояния — естественные антикоагулянты (гепарин, антитромбин III) и гладкий интактный эндотелий (простациклин).

Источник: public/library/physiology/krov-endokrin.doc — контрольные вопросы (занятие 3), №10
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 3 (id=krov-endokrin-0-3), контрольный вопрос 7$ans$
 where id = '9004835b-1dd4-6fcb-8234-274f699df280'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | физиология дых. - выделения МБХ- 23.doc — контрольные вопросы коллоквиума, №37
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 37
update public.exam_questions
   set answer = $ans$РААС: снижение АД/Na⁺ → ЮГА (баро-и хеморецепторы) → РЕНИН → ангиотензиноген (печень) → АНГИОТЕНЗИН-1 → АПФ (лёгкие) → АНГИОТЕНЗИН-2 → вазоконстрикция + АЛЬДОСТЕРОН (клубочковая зона) → Na⁺ реабсорбция ↑ (дистальный канальец), K⁺ секреция ↑; обратная связь — АД/Na⁺ восстанавливаются. Элементы на нефроне: ЮГА (приносящая артериола + плотное пятно), дистальный канальец (мишень альдостерона).

Источник: public/library/physiology/dyhanie-vydelenie.doc — контрольные вопросы коллоквиума, №37
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), контрольный вопрос 37$ans$
 where id = 'b00dcdae-a98d-f0b8-0705-9cb9a90cfa38'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №24
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 24
update public.exam_questions
   set answer = $ans$Рефлекторная регуляция сердца: СОБСТВЕННЫЕ (кардиальные) рефлексы — с рецепторов самого сердца и сосудов: Бейнбриджа (полые вены/правое предсердие → тахикардия), Геринга (каротидный синус: ↑АД — депрессорный, ↓АД — прессорный), Циона-Людвига (дуга аорты → депрессорный), Парина (лёгочные артерии → депрессорный); СОПРЯЖЕННЫЕ — с других зон: Данини-Ашнера (глаза → брадикардия), Гольца (брыжейка → остановка), дыхательные, болевые.

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №24
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 24$ans$
 where id = 'fb2d5648-31ce-ea55-a5a9-42af25b18073'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | Физиол. с.-с. с. для МБХ 22.doc — контрольные вопросы коллоквиума, №28
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 28
update public.exam_questions
   set answer = $ans$Микроциркуляция: артериола → метартериола → прекапиллярный сфинктер → капилляры → венула; АВ-анастомозы. Кровоток в капиллярах — медленный (~0,5 мм/с), ламинарный, эритроциты деформируются. Обмен: ДИФФУЗИЯ (газы, метаболиты через эндотелий), ФИЛЬТРАЦИЯ-РЕАБСОРБЦИЯ (вода и растворённые вещества по формуле Старлинга: (Pк−Pти)−(πк−πти)), ПИНОЦИТОЗ (белки). Регуляция — прекапиллярные сфинктеры (метаболическая, миогенная).

Источник: public/library/physiology/serdce-sosudistaya.doc — контрольные вопросы коллоквиума, №28
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 5 (id=serdce-sosudistaya-0-5), контрольный вопрос 28$ans$
 where id = 'f85cc5d8-12d3-8408-fdd0-528aa89ea329'::uuid
   and (answer is null or btrim(answer) = '');

-- 2. public.questions — hypothalamus/histology bank rows.
-- physiology | занятие 4 (id=dyhanie-vydelenie-0-4), ситуационная задача 17
--   эталон: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), ситуационная задача 17
update public.questions
   set answer = $ans$Клиренсы в порядке убывания: ПАГ/диодраст (~600 мл/мин — фильтрация + секреция = почечный плазмоток) > ИНУЛИН/креатинин (~125 — только фильтрация) > МОЧЕВИНА (~75 — фильтрация + частичная реабсорбция) > ГЛЮКОЗА (0 при нормогликемии — полная реабсорбция): ПАГ > инулин > мочевина > глюкоза.

Источник: public/library/physiology/dyhanie-vydelenie.doc, занятие 4 (id=dyhanie-vydelenie-0-4), ситуационная задача 17
Текст эталона: public/content/physiology/dyhanie-vydelenie.json, занятие 4 (id=dyhanie-vydelenie-0-4), ситуационная задача 17$ans$
 where id = '2c83989c-48e3-4ea0-9a4b-f5ec87ed0e95'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | занятие 4 (id=krov-endokrin-0-4), ситуационная задача 19
--   эталон: public/content/physiology/krov-endokrin.json, занятие 4 (id=krov-endokrin-0-4), ситуационная задача 19
update public.questions
   set answer = $ans$Алкогольный цирроз печени: нарушение времени свёртывания ОЖИДАЕТСЯ: печень синтезирует ВСЕ плазменные факторы (I, II, V, VII, IX, X, XI, XII, XIII) → гепатоциты разрушены → синтез ↓ → ГИПОКОАГУЛЯЦИЯ (удлинение времени свёртывания); дополнительно дефицит ВИТАМИНА K (нет желчи для всасывания жирорастворимого витамина → факторы II, VII, IX, X особенно ↓) и тромбоцитопения (гиперспленизм при портальной гипертензии).

Источник: public/library/physiology/krov-endokrin.doc, занятие 4 (id=krov-endokrin-0-4), ситуационная задача 19
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 4 (id=krov-endokrin-0-4), ситуационная задача 19$ans$
 where id = 'c5c3ef3c-fe7b-4ca0-818d-81e0f9f32288'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | занятие 4 (id=krov-endokrin-0-4), ситуационная задача 10
--   эталон: public/content/physiology/krov-endokrin.json, занятие 4 (id=krov-endokrin-0-4), ситуационная задача 10
update public.questions
   set answer = $ans$Эритроциты с ядрами в крови: ФАКТОРЫ — 1) УСИЛЕННЫЙ ЭРИТРОПОЭЗ (компенсация кровопотери/гемолиза — выход незрелых клеток: эритробласты, нормобласты, ретикулоциты); 2) НАРУШЕНИЕ БАРЬЕРА КОСТНОГО МОЗГА (миелофтиз, лейкоз, метастазы — незрелые клетки выходят); 3) ТЯЖЁЛАЯ ГИПОКСИЯ (экстрамедуллярное кроветворение — печень, селезёнка); 4) МЕГАЛОБЛАСТИЧЕСКАЯ АНЕМИЯ (B₁₂-дефицит — неэффективный эритропоэз).

Источник: public/library/physiology/krov-endokrin.doc, занятие 4 (id=krov-endokrin-0-4), ситуационная задача 10
Текст эталона: public/content/physiology/krov-endokrin.json, занятие 4 (id=krov-endokrin-0-4), ситуационная задача 10$ans$
 where id = 'e21c72af-c0c8-4ea9-ae3b-62469ea21d0d'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | занятие 3 (id=vozbudimye-sistemy-2-3), учебная задача 6
--   эталон: public/content/physiology/vozbudimye-sistemy.json, занятие 3 (id=vozbudimye-sistemy-2-3), учебная задача 6
update public.questions
   set answer = $ans$Самоподготовка: контрольные вопросы + тестовые задания темы на сайте, сверка с эталоном и разборами; слабые темы повторяются.

Источник: public/library/physiology/vozbudimye-sistemy.doc, занятие 3 (id=vozbudimye-sistemy-2-3), учебная задача 6
Текст эталона: public/content/physiology/vozbudimye-sistemy.json, занятие 3 (id=vozbudimye-sistemy-2-3), учебная задача 6$ans$
 where id = 'e9e29ab5-b7a4-427e-acfa-b06af6b94616'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Цитология: тесты закрытого типа» №55
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Цитология: тесты закрытого типа» №55
update public.questions
   set answer = $ans$Верный ответ: 3) 50-100 нм$ans$
 where id = '2266dd7d-2eec-4aa1-8499-57f9c2a6f89f'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Цитология: тесты закрытого типа» №68
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Цитология: тесты закрытого типа» №68
update public.questions
   set answer = $ans$Верный ответ: 3) пассивного транспорта$ans$
 where id = 'de3954c3-0bf6-40f6-9ce2-dfeb738bf720'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Цитология: тесты закрытого типа» №81
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Цитология: тесты закрытого типа» №81
update public.questions
   set answer = $ans$Верный ответ: 1) 1n$ans$
 where id = '6080e4d6-69ca-4373-95d2-7c7e2a08a8c1'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | занятие 2 (id=serdce-sosudistaya-0-2), контрольный вопрос 3
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 2 (id=serdce-sosudistaya-0-2), контрольный вопрос 3
update public.questions
   set answer = $ans$Иннервация сердца: ПАРАСИМПАТИКА — центры в продолговатом мозге (ядра блуждающего нерва), преганглионарные волокна в составе блуждающего нерва → ганглии в стенке сердца → постганглионарные → АХ → М-холинорецепторы (правый вагус — СА-узел, левый — АВ-узел). СИМПАТИКА — центры боковых рогов Th1–Th5 → шейные и верхние грудные ганглии (звёздчатый) → НА → β1-адренорецепторы; иннервация всех отделов сердца.

Источник: public/library/physiology/serdce-sosudistaya.doc, занятие 2 (id=serdce-sosudistaya-0-2), контрольный вопрос 3
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 2 (id=serdce-sosudistaya-0-2), контрольный вопрос 3$ans$
 where id = 'f3c9bf4d-e3b3-43f4-b6b4-a7b4167345df'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | занятие 2 (id=serdce-sosudistaya-0-2), контрольный вопрос 3
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 2 (id=serdce-sosudistaya-0-2), контрольный вопрос 3
update public.questions
   set answer = $ans$Иннервация сердца: ПАРАСИМПАТИКА — центры в продолговатом мозге (ядра блуждающего нерва), преганглионарные волокна в составе блуждающего нерва → ганглии в стенке сердца → постганглионарные → АХ → М-холинорецепторы (правый вагус — СА-узел, левый — АВ-узел). СИМПАТИКА — центры боковых рогов Th1–Th5 → шейные и верхние грудные ганглии (звёздчатый) → НА → β1-адренорецепторы; иннервация всех отделов сердца.

Источник: public/library/physiology/serdce-sosudistaya.doc, занятие 2 (id=serdce-sosudistaya-0-2), контрольный вопрос 3
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 2 (id=serdce-sosudistaya-0-2), контрольный вопрос 3$ans$
 where id = 'd5ad60bc-0b9a-4bf4-8a81-e3240fee0422'::uuid
   and (answer is null or btrim(answer) = '');

-- physiology | занятие 2 (id=serdce-sosudistaya-0-2), контрольный вопрос 8
--   эталон: public/content/physiology/serdce-sosudistaya.json, занятие 2 (id=serdce-sosudistaya-0-2), контрольный вопрос 8
update public.questions
   set answer = $ans$Гуморальная регуляция: АДРЕНАЛИН и НОРАДРЕНАЛИН (β1 — положительные все эффекты; НА — сильнее инотропный); ТИРОКСИН (хронотропный — тахикардия при гипертиреозе); ГЛЮКОКОРТИКОИДЫ (усиливают реакцию на катехоламины — сенсибилизация рецепторов); БРАДИКИНИН (вазодилатация, слабое влияние на сердце); АНП (снижение АД, диурез); Ca²⁺ (инотропный ↑), K⁺ (угнетение), АДГ (вазопрессорный эффект).

Источник: public/library/physiology/serdce-sosudistaya.doc, занятие 2 (id=serdce-sosudistaya-0-2), контрольный вопрос 8
Текст эталона: public/content/physiology/serdce-sosudistaya.json, занятие 2 (id=serdce-sosudistaya-0-2), контрольный вопрос 8$ans$
 where id = '006332c6-fd31-4d6f-b7c1-7c7490662539'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №3
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №3
update public.questions
   set answer = $ans$Верный ответ: 3) с периода новорожденности$ans$
 where id = 'd195938e-b9ea-4b52-8eb7-aa72e3e2a2cd'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №4
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №4
update public.questions
   set answer = $ans$Верный ответ: 2) 3 – 4 недель$ans$
 where id = 'd5ecb807-8ec2-4581-9d4c-f6511f7f86a8'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №5
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №5
update public.questions
   set answer = $ans$Верный ответ: 1) 3 - 4 недель$ans$
 where id = 'c2b74650-cdc4-4bfa-8a13-c38d6781162b'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №7
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №7
update public.questions
   set answer = $ans$Верный ответ: 3) мелкие бронхи$ans$
 where id = '5d7940aa-4aa5-43f6-a629-4279fda8d949'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №11
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №11
update public.questions
   set answer = $ans$Верный ответ: 3) периоду новорожденности$ans$
 where id = '63efb0ac-7689-41bc-803a-c4b7fe482171'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №12
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №12
update public.questions
   set answer = $ans$Верный ответ: 1) метанефрогенная ткань$ans$
 where id = '9a4212d0-de40-4587-b505-da135b057bb8'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №13
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №13
update public.questions
   set answer = $ans$Верный ответ: 1) метанефрогенная ткань; 2) дивертикул мезонефрального протока$ans$
 where id = '165d0113-f11f-48ec-ba3c-422d7de11823'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №14
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №14
update public.questions
   set answer = $ans$Верный ответ: 1) соматотропин (СТГ); 4) пролактин$ans$
 where id = '016ea0ec-d69a-417d-8d81-973c14dad1c9'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №15
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №15
update public.questions
   set answer = $ans$Верный ответ: 3) вазопрессин; 5) окситоцин$ans$
 where id = '238ca327-dc1e-493c-a858-728a666eb79f'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №16
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №16
update public.questions
   set answer = $ans$Верный ответ: 2) увеличением высоты фолликулярных тиреоцитов; 4) разжижением интрафолликулярного коллоида$ans$
 where id = '76e0db04-6d21-4507-bc7d-4b1f77966bb3'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №17
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №17
update public.questions
   set answer = $ans$Верный ответ: 1) эндотелиальные клетки капилляров; 2) базальная мембрана капилляров; 4) перикапиллярное пространство; 5) эпителио-ретикулярные клетки$ans$
 where id = 'e6419957-166e-436d-b287-cf2e39fbc5bb'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №19
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №19
update public.questions
   set answer = $ans$Верный ответ: 2) снижение поверхностного натяжения стенки альвеолы; 3) препятствие для проникновения жидкости в альвеолу; 4) бактерицидная функция$ans$
 where id = '6ad12e3a-e0ca-4851-b1b6-130129cd7bbd'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Цитология: тесты закрытого типа» №1
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Цитология: тесты закрытого типа» №1
update public.questions
   set answer = $ans$Верный ответ: 4) плазмолеммой$ans$
 where id = 'd6ea1f5a-9b93-41a5-ba90-39997d301281'::uuid
   and (answer is null or btrim(answer) = '');

-- histology | банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №18
--   эталон: public/content/histology/citologiya-embriologiya.json, банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)» №18
update public.questions
   set answer = $ans$Верный ответ: 1) базальные мембраны альвеол; 2) базальная мембрана капилляров; 3) респираторные альвеолярные клетки; 5) эндотелиальные клетки кровеносных капилляров$ans$
 where id = '7a76aea4-7ece-489c-8505-94546f2b1d66'::uuid
   and (answer is null or btrim(answer) = '');

-- 3. Постпроверка: пустых среди целевых быть не должно (ожидается 0 и 0).
select 'exam_questions' as tbl, count(*) as still_empty
  from public.exam_questions
 where id = any(array[
   '8bca3781-302b-d4fb-4fa5-7844532ceed7'::uuid, '6ee62e68-387f-7e99-4930-23fa4b689933'::uuid, '92490abf-f9f2-c19c-6dca-056a08d867af'::uuid, 'e721d724-8993-51df-9959-ac2a8b170499'::uuid, 'eceb9f68-5860-17c4-39de-a9597e1f3005'::uuid, '6d900b73-d8a2-d62d-ac16-899a7ee509d1'::uuid, '9aeb8f64-7ff4-5c24-92f9-b4219cc104ea'::uuid, 'e1f3ec37-b9aa-5c7e-86e1-0d483945e50f'::uuid, '72bfc5f3-f188-545a-af3d-5d928c0aa8e5'::uuid, '96a137ed-90dc-5255-be3d-a3e7e7c7bf5d'::uuid, 'f7dff486-b82c-5b2a-82e2-228337c59dd0'::uuid, 'faeb7c31-0696-55e3-94a0-c2f2ab7b3968'::uuid, 'f0a33cea-b283-5938-9b26-19e8018af7b8'::uuid, '8853e45d-10a1-5ad8-aa73-af280c26a71d'::uuid, '2dc3f57c-a719-5fec-88cb-e315924e1daa'::uuid, '1e6dc43f-8917-5fbd-a5b2-7f95e6ef9734'::uuid, '848bf141-5821-53ef-ae5b-50a6bed34fea'::uuid, 'f3fb1fe6-84bd-4710-d489-25b50400852a'::uuid, '8d6d9990-38b4-2879-d503-b1feba593fcf'::uuid, 'abce745c-12c7-de04-42ca-68761fcca11b'::uuid, '86388b80-201d-9945-41f2-92883375ddb7'::uuid, '5c6e3616-e3d5-7246-70d1-761a21d55e6b'::uuid, '632d62ea-7920-678e-0305-60168fdd7507'::uuid, 'a6001054-bddb-c3e4-a5ad-cc6cb5ac233f'::uuid, '056e4f26-276d-4846-f32c-bba610aa65e3'::uuid, '771996c8-7eac-824d-bd47-4246caeccdbc'::uuid, 'f763f2cd-34aa-6e81-5366-0643d91cfe40'::uuid, 'b4c527af-e90b-266f-e0b2-f9e1b047d843'::uuid, '7fbb355b-87b5-4ac8-7745-d98d45f67d95'::uuid, '4c28b5bf-8655-8c52-fbfb-5ea96eed01f5'::uuid, 'e1d14833-ffa7-1499-bb41-1f069fe35591'::uuid, 'da33b383-4325-87de-e2da-cd723a1e8f75'::uuid, '100623d5-cef7-cae2-3eb8-97a1e3a3d749'::uuid, '391c970f-d9bd-adfa-c6d7-477eaed81d29'::uuid, '35e3765d-dd8f-5ee5-1a39-e269910c4f80'::uuid, 'e7a14f85-2119-431b-c5e9-f5e9cb3f3b5b'::uuid, 'f6124222-5135-4346-5271-023c930c13e2'::uuid, 'f0f647d3-b2f6-8abc-f796-72c192b5c746'::uuid, 'ce8f1e2f-eb30-cf20-6fbc-69a64a41a2a5'::uuid, 'ca1bb77b-ff7d-a0d9-5bbc-f254bfff579a'::uuid, '4ec2470f-f214-5583-a188-947274b8fdb2'::uuid, '98c02c89-06ae-6eaa-0d18-b63c3aeef99d'::uuid, '57c8e026-5d9f-58ee-3e9d-99b8459c741f'::uuid, 'a9e263c1-e2ab-ed34-0ac6-a1f59275476e'::uuid, '82f06c75-ccde-17a2-f456-27bde1849b93'::uuid, '90e560e5-d62a-8b7e-acf8-b2eab56e6b9b'::uuid, 'dee00155-aeda-442e-232b-d8b1d2e6e350'::uuid, '0faab838-922e-78b3-0f3c-dba91921cae9'::uuid, 'f100ba74-db6a-a1f5-82c0-72c4fd1bee0f'::uuid, 'cd91ef6d-221e-6829-9cb0-22a835f1f9bb'::uuid, '9cae85ba-e9f2-f032-02b1-e1faf5e8a358'::uuid, '13d7fcae-4f28-7f7e-40ef-00fa480d1051'::uuid, '2dd8acd6-5250-3aa6-9aff-c0532a401c2d'::uuid, '821c1d9b-9d48-f848-60cf-02df4a529734'::uuid, 'ed8db502-7a3c-9de7-83fa-d8a15d1dd073'::uuid, '15cc792b-7c97-2de9-bdc5-4afe403de621'::uuid, '94a92229-ca4e-565d-4a91-3bb04619f969'::uuid, '7dd899a3-4da1-c235-b533-3a59358715f1'::uuid, '82fb7f54-523f-aaad-e7b0-d620db88a676'::uuid, '5b9c2d82-fab7-c6b3-6f46-ccf91bcc9fbf'::uuid, '30faac0b-301e-87b9-0cf6-461eb3d7804e'::uuid, '8d5f147b-799f-a38f-a627-94f6934a5b17'::uuid, 'e7c45516-5404-31f4-0d31-afea96c53918'::uuid, '8885a206-b55c-639e-2bc3-7ec2edc936bb'::uuid, '777271ae-91ea-fbe3-b363-c57a957ff77e'::uuid, '3da33e0d-ef80-3a1a-8ffa-27df9405b7e6'::uuid, '01ee920c-2b61-369b-804e-4b8d84543015'::uuid, '2a523b84-dfa7-5c48-f248-2a96e6ec3957'::uuid, 'c9e08ca7-e9f8-ddee-854a-54bbf76f07b7'::uuid, '9004835b-1dd4-6fcb-8234-274f699df280'::uuid, 'b00dcdae-a98d-f0b8-0705-9cb9a90cfa38'::uuid, 'fb2d5648-31ce-ea55-a5a9-42af25b18073'::uuid, 'f85cc5d8-12d3-8408-fdd0-528aa89ea329'::uuid
 ]) and (answer is null or btrim(answer) = '');

select 'questions' as tbl, count(*) as still_empty
  from public.questions
 where id = any(array[
   '2c83989c-48e3-4ea0-9a4b-f5ec87ed0e95'::uuid, 'c5c3ef3c-fe7b-4ca0-818d-81e0f9f32288'::uuid, 'e21c72af-c0c8-4ea9-ae3b-62469ea21d0d'::uuid, 'e9e29ab5-b7a4-427e-acfa-b06af6b94616'::uuid, '2266dd7d-2eec-4aa1-8499-57f9c2a6f89f'::uuid, 'de3954c3-0bf6-40f6-9ce2-dfeb738bf720'::uuid, '6080e4d6-69ca-4373-95d2-7c7e2a08a8c1'::uuid, 'f3c9bf4d-e3b3-43f4-b6b4-a7b4167345df'::uuid, 'd5ad60bc-0b9a-4bf4-8a81-e3240fee0422'::uuid, '006332c6-fd31-4d6f-b7c1-7c7490662539'::uuid, 'd195938e-b9ea-4b52-8eb7-aa72e3e2a2cd'::uuid, 'd5ecb807-8ec2-4581-9d4c-f6511f7f86a8'::uuid, 'c2b74650-cdc4-4bfa-8a13-c38d6781162b'::uuid, '5d7940aa-4aa5-43f6-a629-4279fda8d949'::uuid, '63efb0ac-7689-41bc-803a-c4b7fe482171'::uuid, '9a4212d0-de40-4587-b505-da135b057bb8'::uuid, '165d0113-f11f-48ec-ba3c-422d7de11823'::uuid, '016ea0ec-d69a-417d-8d81-973c14dad1c9'::uuid, '238ca327-dc1e-493c-a858-728a666eb79f'::uuid, '76e0db04-6d21-4507-bc7d-4b1f77966bb3'::uuid, 'e6419957-166e-436d-b287-cf2e39fbc5bb'::uuid, '6ad12e3a-e0ca-4851-b1b6-130129cd7bbd'::uuid, 'd6ea1f5a-9b93-41a5-ba90-39997d301281'::uuid, '7a76aea4-7ece-489c-8505-94546f2b1d66'::uuid
 ]) and (answer is null or btrim(answer) = '');

-- 4. Откат по умолчанию.
rollback;

