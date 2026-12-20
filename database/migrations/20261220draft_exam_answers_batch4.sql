-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без ревью (pack-174 / волна 18, 2026-12-20)
-- У-001e: batch4 — chemistry exam-вопросы: 6 отложенных принятых из batch3
--         + следующие 22 кандидата архива (ratio 0.708–0.749)
-- Отчёт: docs/EXAM-ANSWERS-BATCH4-2026-12-20.md
-- Прод-БД: только SELECT (снимок 2026-12-20, DB_URL из .env.local);
-- ничего не применялось и не записывалось.
--
-- ЧТО ДЕЛАЕТ: 28 UPDATE public.exam_questions (subject chemistry_organic_physical):
--   answer <- дословный ответ из public/content/portals/mc-chem-archive-*.json
--   (тот же архив кафедры, что в pack-108, batch2 и batch3), answer_status='known',
--   всё guarded по пустому answer. Источник ответа указан в комментарии к UPDATE.
--
-- Что уже сделано ранее (пропущено, в этот черновик не входит):
--   batch3 (pack-168): 30 UPDATE (ratio 0.7595–0.8447), 3 отклонены
--   (2a32ffa9, 89c3389f, 771f8cbf), 1 report (7a784324), 6 отложены — они вошли сюда.
--   batch2 (pack-136): 28 приняты, 2 отклонены (2af9b0e4, ae4e3b26), 2 report (6199fc49, 4209e124).
--
-- ЧТО НЕ ВОШЛО (сверено вручную, см. отчёт, 4 строки из 26 новых кандидатов):
--   3 отклонены (содержание расходится):
--     f5dd88dd… (I-170: в БД «гидроксид серебра» в п. б, в источнике «гидроксид натрия»,
--                ответ источника — для I₂/NaOH),
--     5841189a… (I-175: в БД схема из бензола, в источнике — из фенилдиазония хлорида),
--     5c155f86… (I-159: в БД «лактид», в источнике «лактон» α-гидроксиизовалериановой,
--                ответ источника — про лактон);
--   1 report: 889140b5… (I-72: в тексте БД нет перечня соединений 1–5, на который
--             ссылается ответ источника «Гомологи — 1 и 3…»).
--
-- КАК ПРИМЕНЯТЬ (после ревью): выполнить целиком в одной транзакции;
-- в конце файла `rollback;` — заменить на `commit;`, только если postflight
-- совпал с ожидаемым: 28 строк с пустым answer -> 0 по списку id ниже,
-- счётчик пустых chemistry 200 -> 172, всего пустых 375 -> 347.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (select). Снимок 2026-12-20: всего пустых 375,
--    chemistry_organic_physical пустых 200; все 28 id ниже — answer пуст,
--    answer_status='missing'.
-- -----------------------------------------------------------------------------
select count(*)::int as empty_total_now
  from public.exam_questions
 where answer is null or btrim(answer) = '';

select count(*)::int as empty_chem_now
  from public.exam_questions
 where subject_slug = 'chemistry_organic_physical'
   and (answer is null or btrim(answer) = '');

select count(*)::int as batch28_empty_now
  from public.exam_questions
 where id in (
       '944485e0-e4a6-5fcb-a8b2-51d9f3a75aff'::uuid,
       'c60c9624-6eea-5fde-b484-67149c7bac30'::uuid,
       '3bc960f7-9712-51ec-927c-bf3a5546b6b0'::uuid,
       'd384e827-0ba8-5ff9-b7b7-a6b4b33c668c'::uuid,
       '2f055a60-a559-5a3a-a2c2-295cb20836c5'::uuid,
       '7d1493a2-44bd-5dbd-bf5f-df58b5c5552a'::uuid,
       'adb19261-c7ab-5aa6-8bf0-cd68dff22bed'::uuid,
       'aad8f9e2-5671-5a2e-838e-76139e73bfc0'::uuid,
       '7df47eab-5ea2-5409-a474-3af55f8ad01b'::uuid,
       '5d122cc4-bc63-5cb4-965a-81729c1c6663'::uuid,
       '32319618-06b2-5dcc-b5e2-bef1bfa397af'::uuid,
       'ecf97dbc-3a6b-55b9-8e09-fc0959f615f9'::uuid,
       'f16c28e7-6540-546c-b299-ca665dc68cca'::uuid,
       'b6cf0f91-a941-5edb-bd3d-1f9e9d8db4f1'::uuid,
       '7fe8419d-0ea9-5f93-b02f-267a326e8113'::uuid,
       'c2a7dd9f-b9db-5585-8c83-924b539a2a88'::uuid,
       '912afd88-bd4f-57b2-84c4-8f2c2a43705b'::uuid,
       '12a6696e-3110-5ed4-84a3-9a910455613b'::uuid,
       '6113fb08-cd72-5f7f-83f0-e032a7a3bc03'::uuid,
       '58d6a084-57e2-56a0-93c0-950d43bba253'::uuid,
       '1bfea416-1e93-5680-a26f-877380702644'::uuid,
       '9004e8da-dcfc-5035-990a-a33f7ccbf273'::uuid,
       'd0601a8e-ce94-5913-bb3f-66dd6f620551'::uuid,
       '5b9df9e2-1490-5d83-a8e6-ab75dcdd0432'::uuid,
       'f5e082cd-0a38-5e67-800b-8251dfa1c098'::uuid,
       '269a4acb-c667-5405-8c4a-3a0d609bac89'::uuid,
       '1c5209a3-4979-58ed-91e9-b84f3d6afc41'::uuid,
       '343ab901-1dbd-58c4-ab11-dc651bf4d465'::uuid
     )
   and (answer is null or btrim(answer) = '');

-- 1/28 | источник: public/content/portals/mc-chem-archive-t-sintez-lekarstvennyh-veschestv.json · I-174 | ratio 0.7539 (отложено в batch3)
update public.exam_questions
   set answer = $ans$Анилин → ацетанилид (CH₃COCl) → п-ацетаминобензолсульфохлорид (HSO₃Cl) → п-ацетаминобензолсульфамид (NH₃) → сульфаниламид (гидролиз). Класс — амиды сульфокислот; медицинское название — сульфаниламид (стрептоцид), антибактериальное средство.$ans$,
       answer_status = 'known'
 where id = '944485e0-e4a6-5fcb-a8b2-51d9f3a75aff'::uuid
   and (answer is null or btrim(answer) = '');

-- 2/28 | источник: public/content/portals/mc-chem-archive-l1.json · I-19 | ratio 0.7535 (отложено в batch3)
update public.exam_questions
   set answer = $ans$1) (CH₃)₂CHBr (2-бромпропан); 2) 1,2-бензолдикарбоновая кислота; 3) CH₃COOC₂H₅ (этилэтаноат); 4) HOCH₂–CH(Cl)–CO–CH₂–C(CH₃)₂–CH₃ (1-гидрокси-2-хлор-5,5-диметилгексан-3-он); 5) α-нафтиламин (нафталин-1-амин); 6) C₆H₅–N(CH₃)₂ (N,N-диметиланилин); 7) HOOC–CH₂–CH₂–COOH (бутандиовая); 8) HO–CH₂–CH(NH₂)–COOH (серин); 9) HCOOCH₃ (метилметаноат); 10) глюкоза.$ans$,
       answer_status = 'known'
 where id = 'c60c9624-6eea-5fde-b484-67149c7bac30'::uuid
   and (answer is null or btrim(answer) = '');

-- 3/28 | источник: public/content/portals/mc-chem-archive-l1.json · I-16 | ratio 0.7527 (отложено в batch3)
update public.exam_questions
   set answer = $ans$1) CH₂Br–CH(CH₃)–CH₂–CHO (4-бром-3-метилбутаналь); 2) CH₃–CH(OH)–COOH (2-гидроксипропановая); 3) CH₃–CH₂–CH₂–NH–C₂H₅ (N-этилпропан-1-амин); 4) (CH₃)₃COH (2-метилпропан-2-ол); 5) C₆H₅–NH–CH(CH₃)₂ (N-фенилпропан-2-амин); 6) HOOC–CH₂–C(OH)(COOH)–CH₂–COOH (лимонная); 7) 4-аминобензолсульфоновая кислота; 8) фенилсалицилат; 9) 4-аминобензолсульфонамид; 10) HS–CH₂–CH(NH₂)–COOH (цистеин).$ans$,
       answer_status = 'known'
 where id = '3bc960f7-9712-51ec-927c-bf3a5546b6b0'::uuid
   and (answer is null or btrim(answer) = '');

-- 4/28 | источник: public/content/portals/mc-chem-archive-l4.json · I-42 | ratio 0.7513 (отложено в batch3)
update public.exam_questions
   set answer = $ans$Более кислотный центр — фенольный OH (pKa ≈ 7,8), а не альдегидная группа. Ванилин + NaOH → 4-гидрокси-3-метоксибензоат натрия (фенолят) + H₂O.$ans$,
       answer_status = 'known'
 where id = 'd384e827-0ba8-5ff9-b7b7-a6b4b33c668c'::uuid
   and (answer is null or btrim(answer) = '');

-- 5/28 | источник: public/content/portals/mc-chem-archive-l4.json · I-164 | ratio 0.7510 (отложено в batch3)
update public.exam_questions
   set answer = $ans$Нуклеофильность ацетоуксусного эфира обусловлена CH-кислотностью метиленовой группы между двумя карбонилами {{eff:carbonyl}}: щёлочь даёт стабилизированный енолят-ион. С галогеналканами идёт SN с образованием алкилированного эфира. CH₃COCOOH + конц. H₂SO₄ → ацетальдегид + CO₂; HOCH₂CH₂COOH + K₂Cr₂O₇ → 3-оксопропановая; CHCl₂COOH + NaOH → глиоксиловая кислота.$ans$,
       answer_status = 'known'
 where id = '2f055a60-a559-5a3a-a2c2-295cb20836c5'::uuid
   and (answer is null or btrim(answer) = '');

-- 6/28 | источник: public/content/portals/mc-chem-archive-l4.json · I-48 | ratio 0.7500 (отложено в batch3)
update public.exam_questions
   set answer = $ans$Формула: (HO)₂C₆H₃–CH(OH)–CH₂–NH₂ (норадреналин). Центры основности: аминогруппа (основный) и фенольные OH (кислотные). С HCl: (HO)₂C₆H₃–CH(OH)–CH₂–NH₃⁺ Cl⁻.$ans$,
       answer_status = 'known'
 where id = '7d1493a2-44bd-5dbd-bf5f-df58b5c5552a'::uuid
   and (answer is null or btrim(answer) = '');

-- 7/28 | источник: public/content/portals/mc-chem-archive-l1.json · I-52 | ratio 0.7485
update public.exam_questions
   set answer = $ans$Конфигурационная изомерия — изомерия, требующая разрыва связей для взаимопревращения. HIC=CBrCl даёт цис- и транс-изомеры (I и Br по одну или разные стороны); C₄H₈ — бутен-1, цис-бутен-2, транс-бутен-2, 2-метилпропен. L-аланин: NH₂ слева, H справа, COOH сверху; D-молочная кислота: OH справа.$ans$,
       answer_status = 'known'
 where id = 'adb19261-c7ab-5aa6-8bf0-cd68dff22bed'::uuid
   and (answer is null or btrim(answer) = '');

-- 8/28 | источник: public/content/portals/mc-chem-archive-l4.json · I-85 | ratio 0.7484
update public.exam_questions
   set answer = $ans$Кислотность растёт: одноатомные спирты (pKa ~16) < многоатомные (~14,4) < фенолы {{eff:oh}} (~10) из-за стабилизации фенолят-иона сопряжением. Этанол + Na → C₂H₅ONa + ½H₂; глицерин + Cu(OH)₂ → синий глицерат; фенол + NaOH → фенолят натрия; фенол + FeCl₃ → фиолетовое окрашивание.$ans$,
       answer_status = 'known'
 where id = 'aad8f9e2-5671-5a2e-838e-76139e73bfc0'::uuid
   and (answer is null or btrim(answer) = '');

-- 9/28 | источник: public/content/portals/mc-chem-archive-l3.json · I-27 | ratio 0.7446
update public.exam_questions
   set answer = $ans$Электронодонорные группы (+I/+M): алкилы, OH, OR, NH₂, NHR; электроноакцепторные (−I/−M): NO₂, CN, COOH, CHO, SO₃H, галогены. 2-Метоксипропан: OCH₃ −I (сопряжения нет); пропаннитрил: CN −I; метоксибензол: OCH₃ −I, +M; сульфаниловая кислота: NH₂ +M/−I, SO₃H −I; акрилонитрил: CN −I и −M.$ans$,
       answer_status = 'known'
 where id = '7df47eab-5ea2-5409-a474-3af55f8ad01b'::uuid
   and (answer is null or btrim(answer) = '');

-- 10/28 | источник: public/content/portals/mc-chem-archive-l14.json · I-101 | ratio 0.7433
update public.exam_questions
   set answer = $ans$Альдегиды — соединения с группой CHO; классифицируют по радикалу (алифатические, ароматические, непредельные) и числу групп (моно-, диальдегиды). По убыванию активности в Aₙ: трихлорэтаналь > уксусный альдегид > триметилэтаналь. Этаналь + N₂H₄ → этилиденгидразин; + пропанол-1 → 1-этоксиэтанол (полуацеталь); + NH₂OH·HCl → этанальоксим.$ans$,
       answer_status = 'known'
 where id = '5d122cc4-bc63-5cb4-965a-81729c1c6663'::uuid
   and (answer is null or btrim(answer) = '');

-- 11/28 | источник: public/content/portals/mc-chem-archive-t-prochie-razdely.json · I-80 | ratio 0.7407
update public.exam_questions
   set answer = $ans$Электрофильное присоединение идёт через π-комплекс, карбкатион (или бромониевый ион) и атаку нуклеофила. Гидробромирование пропена: CH₃–CH=CH₂ + HBr → CH₃–CHBr–CH₃ (2-бромпропан) по правилу Марковникова.$ans$,
       answer_status = 'known'
 where id = '32319618-06b2-5dcc-b5e2-bef1bfa397af'::uuid
   and (answer is null or btrim(answer) = '');

-- 12/28 | источник: public/content/portals/mc-chem-archive-l8.json · I-75 | ratio 0.7396
update public.exam_questions
   set answer = $ans$Ароматичность — устойчивость плоской циклической сопряжённой системы с 4n+2 π-электронами. Признаки: цикл, плоское строение, непрерывное сопряжение, правило Хюккеля, энергия резонанса. Ароматические: 1) толуол и 5) бифенил; 2) диен, 3) циклогексан и 4) 2-метилпропан не ароматичны.$ans$,
       answer_status = 'known'
 where id = 'ecf97dbc-3a6b-55b9-8e09-fc0959f615f9'::uuid
   and (answer is null or btrim(answer) = '');

-- 13/28 | источник: public/content/portals/mc-chem-archive-l4.json · I-140 | ratio 0.7388
update public.exam_questions
   set answer = $ans$Эфедрин: кислотный центр — OH, основной — вторичный амин, более основный — азот; с HCl даёт гидрохлорид, со щёлочью не реагирует. Пеницилламин: кислотные — COOH, SH, NH₃⁺, более кислотный — COOH; основной — NH₂; с NaOH — натриевая соль, с HCl — гидрохлорид.$ans$,
       answer_status = 'known'
 where id = 'f16c28e7-6540-546c-b299-ca665dc68cca'::uuid
   and (answer is null or btrim(answer) = '');

-- 14/28 | источник: public/content/portals/mc-chem-archive-l10.json · I-158 | ratio 0.7357
update public.exam_questions
   set answer = $ans$Галогенозамещённые кислоты при гидролизе дают α-гидроксикислоты, при аммонолизе — α-аминокислоты, при окислении — α-оксокислоты, при дегидрогалогенировании — α,β-непредельные. Кофейная + изб. NaOH → соль по COOH и фенольным OH; гликолевая + K₂Cr₂O₇ → глиоксалевая; α-кетоглутаровая + H₂/Pt → α-гидроксиглутаровая.$ans$,
       answer_status = 'known'
 where id = 'b6cf0f91-a941-5edb-bd3d-1f9e9d8db4f1'::uuid
   and (answer is null or btrim(answer) = '');

-- 15/28 | источник: public/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-130 | ratio 0.7344
update public.exam_questions
   set answer = $ans$Диазотируется м-толуидин (ароматический первичный), нитрозируется N,N-диэтиланилин (третичный ароматический, в пара-положение). Изопропиламин и трет-бутиламин с HNO₂ дают спирты и N₂. Механизм диазотирования — через нитрозамин и диазогидроксид.$ans$,
       answer_status = 'known'
 where id = '7fe8419d-0ea9-5f93-b02f-267a326e8113'::uuid
   and (answer is null or btrim(answer) = '');

-- 16/28 | источник: public/content/portals/mc-chem-archive-l14.json · I-104 | ratio 0.7330
update public.exam_questions
   set answer = $ans$Стерические затруднения у α-углерода снижают скорость Aₙ: чем объёмнее заместители, тем медленнее атака нуклеофила. Бутаналь + LiAlH₄ → бутанол-1; изовалериановый альдегид + семикарбазид → семикарбазон; уксусный альдегид + избыток метанола (H⁺) → диметилацеталь.$ans$,
       answer_status = 'known'
 where id = 'c2a7dd9f-b9db-5585-8c83-924b539a2a88'::uuid
   and (answer is null or btrim(answer) = '');

-- 17/28 | источник: public/content/portals/mc-chem-archive-l6.json · I-68 | ratio 0.7300
update public.exam_questions
   set answer = $ans$C₇H₇Br, не реагирует с AgNO₃/этанолом, значит бром связан с ароматическим кольцом. Спектры соответствуют 4-бромтолуолу: ПМР 2,3 (3H, CH₃) и 7,0–7,3 (4H, ArH), ИК 1600, 800 см⁻¹ (пара-замещение).$ans$,
       answer_status = 'known'
 where id = '912afd88-bd4f-57b2-84c4-8f2c2a43705b'::uuid
   and (answer is null or btrim(answer) = '');

-- 18/28 | источник: public/content/portals/mc-chem-archive-l15.json · I-143 | ratio 0.7273
update public.exam_questions
   set answer = $ans$Производные: эфиры, ангидриды, галогенангидриды, амиды, нитрилы, гидразиды. Механизм — Aₙ у карбонильного углерода с отщеплением уходящей группы; этерификация через тетраэдрический интермедиат. Муравьиная — Толленс, уксусная — эфирная проба, щавелевая — CaC₂O₄. Пропионилхлорид + N₂H₄ → пропионгидразид; бутилацетат + NaOH → бутанол + ацетат натрия.$ans$,
       answer_status = 'known'
 where id = '12a6696e-3110-5ed4-84a3-9a910455613b'::uuid
   and (answer is null or btrim(answer) = '');

-- 19/28 | источник: public/content/portals/mc-chem-archive-l2.json · I-51 | ratio 0.7266
update public.exam_questions
   set answer = $ans$Стереохимия изучает пространственное расположение атомов и его влияние на свойства. Конфигурационные изомеры: энантиомеры (D- и L-молочная кислота), σ-диастереомеры (треонин и аллотреонин), π-диастереомеры (цис- и транс-бутен-2); конформационные — анти- и гош-бутан.$ans$,
       answer_status = 'known'
 where id = '6113fb08-cd72-5f7f-83f0-e032a7a3bc03'::uuid
   and (answer is null or btrim(answer) = '');

-- 20/28 | источник: public/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-121 | ratio 0.7246
update public.exam_questions
   set answer = $ans$Формулы: (CH₃)₃N, CH₃C₆H₄NH₂ (толуидин), (C₂H₅)₂NH, C₆H₅CH₂NH₂, C₆H₅N(CH₃)₂. Классификация: третичный, ароматический первичный, вторичный, алифатический первичный, смешанный третичный. Толуидин и бензиламин различают диазотированием (толуидин даёт соль диазония), диэтиламин и диметилфениламин — нитрозированием (вторичный → нитрозамин, третичный ароматический → п-нитрозопроизводное).$ans$,
       answer_status = 'known'
 where id = '58d6a084-57e2-56a0-93c0-950d43bba253'::uuid
   and (answer is null or btrim(answer) = '');

-- 21/28 | источник: public/content/portals/mc-chem-archive-l1.json · I-74 | ratio 0.7234
update public.exam_questions
   set answer = $ans$Радикал — частица с неспаренным электроном; в номенклатуре — одновалентная группа. Из C₅H₁₂: пентил-1, пентил-2, пентил-3, 3-метилбутил-1, 2-метилбутил-2 (трет-пентил), 2,2-диметилпропил. Первичные — пентил-1, изопентил, неопентил; вторичные — пентил-2 и пентил-3; третичный — трет-пентил.$ans$,
       answer_status = 'known'
 where id = '1bfea416-1e93-5680-a26f-877380702644'::uuid
   and (answer is null or btrim(answer) = '');

-- 22/28 | источник: public/content/portals/mc-chem-archive-t-lipidy.json · I-195 | ratio 0.7224
update public.exam_questions
   set answer = $ans$Воски — сложные эфиры высших жирных кислот и высших спиртов. Пчелиный воск — смесь эфиров (например, C₁₅H₃₁COOC₃₀H₆₁), спермацет — цетилпальмитат C₁₅H₃₁COOC₁₆H₃₃. Относятся к сложным эфирам. Твины — оксиэтилированные эфиры сорбита и жирных кислот; твин-80 получают из сорбита, олеиновой кислоты и этиленоксида.$ans$,
       answer_status = 'known'
 where id = '9004e8da-dcfc-5035-990a-a33f7ccbf273'::uuid
   and (answer is null or btrim(answer) = '');

-- 23/28 | источник: public/content/portals/mc-chem-archive-t-prochie-razdely.json · I-162 | ratio 0.7185
update public.exam_questions
   set answer = $ans$Таутомерия — обратимая изомерия с переносом протона; у β-дикарбонильных соединений и ацетоуксусного эфира кето-енольная. Кетонная форма даёт реакции Aₙ (с HCN, NH₂OH), енольная — окраску с FeCl₃ и бромирование. Пировиноградная + разб. H₂SO₄ → ацетальдегид + CO₂; 2-оксопентандиовая + NH₂OH → оксим; глиоксалевая + HCN → циангидрин.$ans$,
       answer_status = 'known'
 where id = 'd0601a8e-ce94-5913-bb3f-66dd6f620551'::uuid
   and (answer is null or btrim(answer) = '');

-- 24/28 | источник: public/content/portals/mc-chem-archive-l1.json · I-73 | ratio 0.7157
update public.exam_questions
   set answer = $ans$Структурная изомерия — разный порядок связей при одинаковом составе. Межклассовые: этанол и диметиловый эфир, пропаналь и пропанон. Положения: пропан-1-ол и пропан-2-ол, бутен-1 и бутен-2. Разветвления: н-бутан и 2-метилпропан.$ans$,
       answer_status = 'known'
 where id = '5b9df9e2-1490-5d83-a8e6-ab75dcdd0432'::uuid
   and (answer is null or btrim(answer) = '');

-- 25/28 | источник: public/content/portals/mc-chem-archive-l3.json · I-29 | ratio 0.7154
update public.exam_questions
   set answer = $ans$Открытая цепь — чередование кратных и одинарных связей в незамкнутой системе (бутадиен), замкнутая — в цикле (бензол). Эффект, проявляющийся только в сопряжённой системе, — мезомерный. п-Аминобензойная: NH₂ +M, COOH −M; п-сульфобензойная: SO₃H −M/−I; п-гидроксибензойная: OH +M; парацетамол: OH +M, NHAc +M (слабый); п-нитроанилин: NO₂ −M, NH₂ +M.$ans$,
       answer_status = 'known'
 where id = 'f5e082cd-0a38-5e67-800b-8251dfa1c098'::uuid
   and (answer is null or btrim(answer) = '');

-- 26/28 | источник: public/content/portals/mc-chem-archive-l15.json · I-144 | ratio 0.7141
update public.exam_questions
   set answer = $ans$Ацетилхлорид ацилирует сильнее ангидрида: Cl⁻ — лучшая уходящая группа, а сопряжение с карбонилом слабее. Ацетамид из AcCl + 2NH₃; уксусная кислота из малоновой при нагревании; щавелевая + 2NaOH → оксалат натрия; ангидрид + этанол → этилацетат; янтарная при нагревании → янтарный ангидрид.$ans$,
       answer_status = 'known'
 where id = '269a4acb-c667-5405-8c4a-3a0d609bac89'::uuid
   and (answer is null or btrim(answer) = '');

-- 27/28 | источник: public/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-133 | ratio 0.7083
update public.exam_questions
   set answer = $ans$Сульфаниловая кислота → цвиттер-ион → хлорид диазония (NaNO₂/HCl) → метиловый оранжевый с диметиланилином → кислая форма после HCl. Применяют как кислотно-основной индикатор.$ans$,
       answer_status = 'known'
 where id = '1c5209a3-4979-58ed-91e9-b84f3d6afc41'::uuid
   and (answer is null or btrim(answer) = '');

-- 28/28 | источник: public/content/portals/mc-chem-archive-l6.json · I-70 | ratio 0.7068
update public.exam_questions
   set answer = $ans$C₃H₇I с дублетом 2,1 (6H) и мультиплетом 4,3 (1H) — 2-йодпропан CH₃–CH(I)–CH₃. Два метила эквивалентны и расщепляются одним протоном CH, давая дублет; CH расщепляется шестью протонами в септет.$ans$,
       answer_status = 'known'
 where id = '343ab901-1dbd-58c4-ab11-dc651bf4d465'::uuid
   and (answer is null or btrim(answer) = '');

-- -----------------------------------------------------------------------------
-- 2. POSTFLIGHT (select). Ожидание после UPDATE в этой же транзакции:
--    batch28_known = 28, empty_chem_now = 172, empty_total_now = 347.
-- -----------------------------------------------------------------------------
select count(*)::int as batch28_known
  from public.exam_questions
 where id in (
       '944485e0-e4a6-5fcb-a8b2-51d9f3a75aff'::uuid,
       'c60c9624-6eea-5fde-b484-67149c7bac30'::uuid,
       '3bc960f7-9712-51ec-927c-bf3a5546b6b0'::uuid,
       'd384e827-0ba8-5ff9-b7b7-a6b4b33c668c'::uuid,
       '2f055a60-a559-5a3a-a2c2-295cb20836c5'::uuid,
       '7d1493a2-44bd-5dbd-bf5f-df58b5c5552a'::uuid,
       'adb19261-c7ab-5aa6-8bf0-cd68dff22bed'::uuid,
       'aad8f9e2-5671-5a2e-838e-76139e73bfc0'::uuid,
       '7df47eab-5ea2-5409-a474-3af55f8ad01b'::uuid,
       '5d122cc4-bc63-5cb4-965a-81729c1c6663'::uuid,
       '32319618-06b2-5dcc-b5e2-bef1bfa397af'::uuid,
       'ecf97dbc-3a6b-55b9-8e09-fc0959f615f9'::uuid,
       'f16c28e7-6540-546c-b299-ca665dc68cca'::uuid,
       'b6cf0f91-a941-5edb-bd3d-1f9e9d8db4f1'::uuid,
       '7fe8419d-0ea9-5f93-b02f-267a326e8113'::uuid,
       'c2a7dd9f-b9db-5585-8c83-924b539a2a88'::uuid,
       '912afd88-bd4f-57b2-84c4-8f2c2a43705b'::uuid,
       '12a6696e-3110-5ed4-84a3-9a910455613b'::uuid,
       '6113fb08-cd72-5f7f-83f0-e032a7a3bc03'::uuid,
       '58d6a084-57e2-56a0-93c0-950d43bba253'::uuid,
       '1bfea416-1e93-5680-a26f-877380702644'::uuid,
       '9004e8da-dcfc-5035-990a-a33f7ccbf273'::uuid,
       'd0601a8e-ce94-5913-bb3f-66dd6f620551'::uuid,
       '5b9df9e2-1490-5d83-a8e6-ab75dcdd0432'::uuid,
       'f5e082cd-0a38-5e67-800b-8251dfa1c098'::uuid,
       '269a4acb-c667-5405-8c4a-3a0d609bac89'::uuid,
       '1c5209a3-4979-58ed-91e9-b84f3d6afc41'::uuid,
       '343ab901-1dbd-58c4-ab11-dc651bf4d465'::uuid
     )
   and answer_status = 'known';

select count(*)::int as empty_chem_now
  from public.exam_questions
 where subject_slug = 'chemistry_organic_physical'
   and (answer is null or btrim(answer) = '');

select count(*)::int as empty_total_now
  from public.exam_questions
 where answer is null or btrim(answer) = '';

rollback;
