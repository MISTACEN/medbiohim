-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без ревью (pack-224 / волна 23, 2026-12-21)
-- У-001f: batch5 — chemistry exam-вопросы: 30 кандидатов архива (ratio 0.625–0.705)
-- Отчёт: docs/EXAM-ANSWERS-BATCH5-2026-12-21.md
-- Прод-БД: только SELECT (снимок 2026-12-21, DB_URL из .env.local);
-- ничего не применялось и не записывалось.
--
-- ЧТО ДЕЛАЕТ: 30 UPDATE public.exam_questions (subject chemistry_organic_physical):
--   answer <- дословный ответ из seeds/content/portals/mc-chem-archive-*.json
--   (контент перенесён из public/content в seeds/content; тот же архив кафедры,
--   что в pack-108, batch2–batch4), answer_status='known',
--   всё guarded по пустому answer. Источник ответа указан в комментарии к UPDATE.
--
-- Что уже сделано ранее (пропущено, в этот черновик не входит):
--   batch4 (pack-174): 28 UPDATE (ratio 0.7068–0.7539), 3 отклонены
--   (f5dd88dd, 5841189a, 5c155f86), 1 report (889140b5).
--   batch3 (pack-168): 30 UPDATE (0.7595–0.8447), 3 отклонены, 1 report.
--   batch2 (pack-136): 28 UPDATE (0.85–0.95), 2 отклонены, 2 report.
--
-- ЧТО НЕ ВОШЛО (сверено вручную, см. отчёт, 5 строк из кандидатов ≤0.71):
--   отклонены (содержание расходится):
--     6edf0a47… (I-175: в БД 4 стадии без —C₂H₅Br→, в источнике 5 стадий с —C₂H₅Br→;
--                ответ источника — для 5-стадийной схемы),
--     daa3cae8… (I-59: в БД яблочная кислота R,S/D,L, в источнике молочная и винная D,L),
--     4ac048ec… (I-153: в БД п. б «α-гидроксимасляная + H₂SO₄», в источнике
--                «α-гидроксикоричная + H₂SO₄»; ответ источника — про кумарин),
--     90e479bc… (I-187: в БД связь [1,4]-α-D, в источнике [2,1]-β,D; другой дисахарид);
--   report: 4578d26c… (I-193: ответ-заглушка «формула соединения приведена только
--           на скане», формула есть в тексте вопроса; как эталон неполон).
--
-- КАК ПРИМЕНЯТЬ (после ревью): выполнить целиком в одной транзакции;
-- в конце файла `rollback;` — заменить на `commit;`, только если postflight
-- совпал с ожидаемым: 30 строк с пустым answer -> 0 по списку id ниже,
-- счётчик пустых chemistry 172 -> 142, всего пустых 347 -> 317.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (select). Снимок 2026-12-21: всего пустых 347,
--    chemistry_organic_physical пустых 172; все 30 id ниже — answer пуст,
--    answer_status='missing'.
-- -----------------------------------------------------------------------------
select count(*)::int as empty_total_now
  from public.exam_questions
 where answer is null or btrim(answer) = '';

select count(*)::int as empty_chem_now
  from public.exam_questions
 where subject_slug = 'chemistry_organic_physical'
   and (answer is null or btrim(answer) = '');

select count(*)::int as batch30_empty_now
  from public.exam_questions
 where id in (
       '2a216ae2-8534-59f5-9e93-3299f3f9632f'::uuid,
       'c0560fd8-9379-55d2-bafc-163eda86b239'::uuid,
       '87703001-e439-5a36-9d9b-3d3389eed031'::uuid,
       '4f4659d3-f258-550f-9071-62a216f1ba22'::uuid,
       '78cf45e5-2b8f-5544-8c4f-36b6b4e10e3d'::uuid,
       '658fe16b-41b8-5b31-a4eb-193b08ff73a0'::uuid,
       'a701a86d-fd6c-56c6-9eab-f7ed098906ce'::uuid,
       'c2365818-cb77-5385-a6df-52c12fa89639'::uuid,
       'ed5aa135-0a1e-5fb1-9600-0cf979f1da02'::uuid,
       '802a1431-547a-5489-91bd-78be24d1ca97'::uuid,
       'fcbb4280-7d2f-5178-a3ed-7352c432463d'::uuid,
       'da6c3eae-74d7-555f-bf4e-cf14571fb8d3'::uuid,
       'cdfe95f3-fa0a-5932-83ac-1d0e495be947'::uuid,
       'b25ab0aa-ce9f-5342-84f2-52e4fc7ba542'::uuid,
       'cf8d9344-c017-5c98-94cd-ca637cafa263'::uuid,
       'ffe8d009-d62d-5141-9895-bcbf64ddcf76'::uuid,
       '9c979f60-a9b3-5626-b4bd-2b55e4c4912d'::uuid,
       'b68ab89d-9a5b-5b6b-9885-e5e130c7dedb'::uuid,
       'b4d0e413-7d02-5844-b54c-83d3c98a0700'::uuid,
       'b85d369f-2d85-5f6b-b36d-4de3bacbefac'::uuid,
       '60db3efc-53ec-5fd0-be5b-55dc5ad2716d'::uuid,
       'd3323065-2133-54a4-b581-71985c03ec47'::uuid,
       '5a126d86-006e-5cad-ae12-4245e6705614'::uuid,
       '7f5e5700-71ec-5eda-a116-a20c5342b2f6'::uuid,
       '904e84ed-754c-50d6-bec6-9739ce36aec8'::uuid,
       '3a3493d7-e96c-5a3f-811d-5be903138763'::uuid,
       '4c92ca71-0c51-5ec9-bc8b-63464784d707'::uuid,
       'fb3ebf77-b3cc-5fa4-b5b4-c4a6ca09d1e4'::uuid,
       '2203173e-c28d-5b97-9fe8-c32106242c8b'::uuid,
       '9e413c62-04f9-551e-b8a4-1d7fec4e68f3'::uuid
     )
   and (answer is null or btrim(answer) = '');

-- 1/30 | источник: seeds/content/portals/mc-chem-archive-l4.json · I-49 | ratio 0.7054
update public.exam_questions
   set answer = $ans$Формула: п-H₂N–C₆H₄–COO–CH₂–CH₂–N(C₂H₅)₂ (новокаин). Основные центры: диэтиламиногруппа (сильноосновная) и ароматическая NH₂ (слабая). С H₂SO₄: [п-H₂N–C₆H₄–COOCH₂CH₂N(C₂H₅)₂H⁺]₂SO₄²⁻.$ans$,
       answer_status = 'known'
 where id = '2a216ae2-8534-59f5-9e93-3299f3f9632f'::uuid
   and (answer is null or btrim(answer) = '');

-- 2/30 | источник: seeds/content/portals/mc-chem-archive-l4.json · I-33 | ratio 0.7051
update public.exam_questions
   set answer = $ans$Ряд по возрастанию кислотности: п-аминобензойная {{eff:nh2}} (4,87) < фенилуксусная (4,31) < бензойная (4,20) < п-нитробензойная{{eff:no2}} (3,44). Факторы: индуктивный и мезомерный эффекты заместителя, его положение, сольватация аниона, температура. п-Аминобензойная кислота существует как цвиттер-ион ⁺H₃N–C₆H₄–COO⁻; фенилуксусная + Ca(OH)₂ → (C₆H₅CH₂COO)₂Ca.$ans$,
       answer_status = 'known'
 where id = 'c0560fd8-9379-55d2-bafc-163eda86b239'::uuid
   and (answer is null or btrim(answer) = '');

-- 3/30 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-146 | ratio 0.6989
update public.exam_questions
   set answer = $ans$Этерификация — обратимое взаимодействие кислоты и спирта с образованием эфира. Механизм: протонирование карбонила, атака спирта, перенос протона, отщепление воды; H₂SO₄ повышает электрофильность. Пропилпропаноат: CH₃CH₂COOH + C₃H₇OH ⇄ CH₃CH₂COOC₃H₇ + H₂O. Малоновая → уксусная + CO₂; ацетамид + HgO → ацетонитрил; масляная + PCl₅ → бутирилхлорид; муравьиная + Толленс → CO₂ + Ag.$ans$,
       answer_status = 'known'
 where id = '87703001-e439-5a36-9d9b-3d3389eed031'::uuid
   and (answer is null or btrim(answer) = '');

-- 4/30 | источник: seeds/content/portals/mc-chem-archive-l14.json · I-110 | ratio 0.6932
update public.exam_questions
   set answer = $ans$По возрастанию активности: 2,2-диметилпропаналь < пропионовый альдегид < 2,3-дибромпропаналь (−I брома повышает, трет-бутил экранирует). Пропаналь + NaHSO₃ → гидросульфитное производное; + NH₂OH → оксим; + Cu(OH)₂ → Cu₂O + пропановая кислота.$ans$,
       answer_status = 'known'
 where id = '4f4659d3-f258-550f-9071-62a216f1ba22'::uuid
   and (answer is null or btrim(answer) = '');

-- 5/30 | источник: seeds/content/portals/mc-chem-archive-t-steroidy.json · I-211 | ratio 0.6900
update public.exam_questions
   set answer = $ans$Стероиды — производные циклопентанпергидрофенантрена (стерана, C₁₇H₂₈). Холестерин + H₂/Pt → холестанол (5α-холестан-3β-ол); стереохимическая номенклатура указывает α/β-положение заместителей.$ans$,
       answer_status = 'known'
 where id = '78cf45e5-2b8f-5544-8c4f-36b6b4e10e3d'::uuid
   and (answer is null or btrim(answer) = '');

-- 6/30 | источник: seeds/content/portals/mc-chem-archive-l1.json · I-57 | ratio 0.6891
update public.exam_questions
   set answer = $ans$σ-Диастереомерия — изомерия с несколькими chiral центрами, не являющаяся зеркальной. Винная кислота: D-, L- и мезо-формы (два центра); треонин имеет два центра (C2 и C3), поэтому существуют D- и L-треонин и D-, L-аллотреонин.$ans$,
       answer_status = 'known'
 where id = '658fe16b-41b8-5b31-a4eb-193b08ff73a0'::uuid
   and (answer is null or btrim(answer) = '');

-- 7/30 | источник: seeds/content/portals/mc-chem-archive-l4.json · I-46 | ratio 0.6873
update public.exam_questions
   set answer = $ans$Формула: HO–C₆H₃(I)–CH₂–CH(NH₂)–COOH. Более основный центр — α-аминогруппа. С одним эквивалентом H₂SO₄: [HO–C₆H₃(I)–CH₂–CH(NH₃⁺)–COOH]₂SO₄²⁻.$ans$,
       answer_status = 'known'
 where id = 'a701a86d-fd6c-56c6-9eab-f7ed098906ce'::uuid
   and (answer is null or btrim(answer) = '');

-- 8/30 | источник: seeds/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-132 | ratio 0.6866
update public.exam_questions
   set answer = $ans$Анилин → ацетанилид → п-ацетаминобензолсульфокислота → сульфаниловая кислота → хлорид диазония → азокраситель с фенолом. Азосочетание — предпоследняя стадия; механизм — электрофильная атака ArN₂⁺ по пара-положению фенолята.$ans$,
       answer_status = 'known'
 where id = 'c2365818-cb77-5385-a6df-52c12fa89639'::uuid
   and (answer is null or btrim(answer) = '');

-- 9/30 | источник: seeds/content/portals/mc-chem-archive-l15.json · I-148 | ratio 0.6821
update public.exam_questions
   set answer = $ans$По возрастанию кислотности: янтарная (5,6) < глутаровая (4,3) < малоновая (2,8) < щавелевая (1,2). Муравьиная отличается от уксусной восстановлением Толленса; акриловая от пропионовой — обесцвечиванием бромной воды. Названия: метановая, этановая, проп-2-еновая, пропановая. Аммонолиз этилацетата → ацетамид; гидролиз пропаннитрила → пропионат; бензойная + NaOH → бензоат натрия.$ans$,
       answer_status = 'known'
 where id = 'ed5aa135-0a1e-5fb1-9600-0cf979f1da02'::uuid
   and (answer is null or btrim(answer) = '');

-- 10/30 | источник: seeds/content/portals/mc-chem-archive-l4.json · I-32 | ratio 0.6812
update public.exam_questions
   set answer = $ans$Кислота Бренстеда — частица, отдающая протон; типы: O–H (спирты, кислоты), S–H (тиолы), N–H (амины, амиды), C–H (углеводороды). Соединения: этанол, этанамин, анилин, этантиол. По убыванию кислотности: этантиол (pKa ≈ 10,5) > этанол (16) > анилин (27) > этанамин (35). Этанамин + HI → C₂H₅NH₃⁺I⁻ (иодид этиламмония); этантиол + HgO → (C₂H₅S)₂Hg (диэтилмеркуртиол) + H₂O.$ans$,
       answer_status = 'known'
 where id = '802a1431-547a-5489-91bd-78be24d1ca97'::uuid
   and (answer is null or btrim(answer) = '');

-- 11/30 | источник: seeds/content/portals/mc-chem-archive-l11.json · I-156 | ratio 0.6805
update public.exam_questions
   set answer = $ans$Гидроксикислоты содержат OH у алифатического углерода, фенолокислоты — у арены. β-Гидроксимасляную получают восстановлением ацетоуксусной (NaBH₄), салициловую — из фенолята натрия карбоксилированием. Гидроксибутандиовая + K₂Cr₂O₇ → щавелевоуксусная; лимонная + H₂SO₄ → ацетон + CO₂; молочная + HCl → 2-хлорпропановая кислота.$ans$,
       answer_status = 'known'
 where id = 'fcbb4280-7d2f-5178-a3ed-7352c432463d'::uuid
   and (answer is null or btrim(answer) = '');

-- 12/30 | источник: seeds/content/portals/mc-chem-archive-t-prochie-razdely.json · I-157 | ratio 0.6774
update public.exam_questions
   set answer = $ans$Гетерофункциональные кислоты содержат COOH и ещё одну группу (OH, NH₂, C=O). Классификация: гидрокси-, амино-, оксокислоты, непредельные. Лимонную получают альдольным присоединением ацетил-КоА к щавелевоуксусной (цикл Кребса) или конденсацией. 3-Гидроксипропановая дегидратируется до акриловой; γ-гидроксивалериановая лактонизуется; гидроксиуксусная окисляется до глиоксалевой.$ans$,
       answer_status = 'known'
 where id = 'da6c3eae-74d7-555f-bf4e-cf14571fb8d3'::uuid
   and (answer is null or btrim(answer) = '');

-- 13/30 | источник: seeds/content/portals/mc-chem-archive-l14.json · I-103 | ratio 0.6766
update public.exam_questions
   set answer = $ans$C=O: длина 1,21 Å, энергия ~750 кДж/моль, сильно поляризована (Cδ⁺–Oδ⁻). 2-Метилпропаналь + HCN → 2-гидрокси-2-метилпропаннитрил; бутен-3-аль по Кижнеру — Вольфу → бутен-1; формальдегид + гидразин → гидразон.$ans$,
       answer_status = 'known'
 where id = 'cdfe95f3-fa0a-5932-83ac-1d0e495be947'::uuid
   and (answer is null or btrim(answer) = '');

-- 14/30 | источник: seeds/content/portals/mc-chem-archive-l4.json · I-50 | ratio 0.6758
update public.exam_questions
   set answer = $ans$Формула: п-H₂N–C₆H₃(OH)–COOH (4-амино-2-гидроксибензойная кислота, ПАСК). Кислотные центры: COOH и фенольный OH; основной — NH₂. С HCl → гидрохлорид по аминогруппе; с NaOH → натриевая соль по карбоксилу.$ans$,
       answer_status = 'known'
 where id = 'b25ab0aa-ce9f-5342-84f2-52e4fc7ba542'::uuid
   and (answer is null or btrim(answer) = '');

-- 15/30 | источник: seeds/content/portals/mc-chem-archive-t-terpeny-i-terpenoidy.json · I-201 | ratio 0.6746
update public.exam_questions
   set answer = $ans$Терпены — природные углеводороды и их производные, построенные из изопреновых звеньев C₅H₈; классифицируют по числу звеньев (моно-, сескви-, ди-, три-, тетратерпены) и строению скелета (ациклические, моно-, бициклические). Цитраль — ациклический монотерпен (два изопреновых звена), лимонен — моноциклический. Камфора из пинена: пинен → борнеол → камфора (окисление).$ans$,
       answer_status = 'known'
 where id = 'cf8d9344-c017-5c98-94cd-ca637cafa263'::uuid
   and (answer is null or btrim(answer) = '');

-- 16/30 | источник: seeds/content/portals/mc-chem-archive-l14.json · I-113 | ratio 0.6721
update public.exam_questions
   set answer = $ans$Пентанон-2 по Кучерову — гидратация пентина-1 (Hg²⁺/H₂SO₄); метилизопропилкетон + LiAlH₄ → 3-метилбутан-2-ол; ацетон + NaHSO₃ → гидросульфитный аддукт; бутанон + HCN → 2-гидрокси-2-метилбутаннитрил.$ans$,
       answer_status = 'known'
 where id = 'ffe8d009-d62d-5141-9895-bcbf64ddcf76'::uuid
   and (answer is null or btrim(answer) = '');

-- 17/30 | источник: seeds/content/portals/mc-chem-archive-t-prochie-razdely.json · I-145 | ratio 0.6705
update public.exam_questions
   set answer = $ans$Нуклеофил атакует карбонильный углерод, образуется тетраэдрический интермедиат, уходящая группа отщепляется; кислотный катализ активирует карбонил, основной — депротонирует спирт. Глутаровая кислота при нагревании → глутаровый ангидрид; пропионилхлорид + мочевина → пропионилуреид; бензойная + CH₃Cl/AlCl₃ → метилбензоат.$ans$,
       answer_status = 'known'
 where id = '9c979f60-a9b3-5626-b4bd-2b55e4c4912d'::uuid
   and (answer is null or btrim(answer) = '');

-- 18/30 | источник: seeds/content/portals/mc-chem-archive-t-prochie-razdely.json · I-79 | ratio 0.6695
update public.exam_questions
   set answer = $ans$Свободнорадикальное замещение включает инициирование (гомолиз Cl₂ под действием hv), рост цепи (Cl· + RH → R· + HCl; R· + Cl₂ → RCl + Cl·) и обрыв (рекомбинация радикалов). Хлорирование метана даёт смесь CH₃Cl, CH₂Cl₂, CHCl₃, CCl₄.$ans$,
       answer_status = 'known'
 where id = 'b68ab89d-9a5b-5b6b-9885-e5e130c7dedb'::uuid
   and (answer is null or btrim(answer) = '');

-- 19/30 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-221 | ratio 0.6622
update public.exam_questions
   set answer = $ans$Гетероциклы содержат в цикле атомы кроме углерода; классифицируют по числу членов, числу и природе гетероатомов, ароматичности. Пиррол ароматичен (6 π-электронов: 4 от C, 2 от N). Сульфирование пиррола (SO₃·пиридин) → пиррол-2-сульфокислота; нитрование (HNO₃/Ac₂O) → 2-нитропиррол. Антипирин → нитрозоантипирин → аминоантипирин → с бензальдегидом → → метилирование → анальгин.$ans$,
       answer_status = 'known'
 where id = 'b4d0e413-7d02-5844-b54c-83d3c98a0700'::uuid
   and (answer is null or btrim(answer) = '');

-- 20/30 | источник: seeds/content/portals/mc-chem-archive-l15.json · I-142 | ratio 0.6613
update public.exam_questions
   set answer = $ans$Карбоксил: sp²-углерод, сопряжение C=O с OH; карбоксилат симметричен, заряд делокализован. Пропионовая кислота — из этилхлорида через нитрил, из 1,1,1-трихлорпропана, из эфира. Ацетамид + H₂O/H⁺ → уксусная кислота + NH₄⁺; уксусная + PCl₃ → ацетилхлорид.$ans$,
       answer_status = 'known'
 where id = 'b85d369f-2d85-5f6b-b36d-4de3bacbefac'::uuid
   and (answer is null or btrim(answer) = '');

-- 21/30 | источник: seeds/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-128 | ratio 0.6580
update public.exam_questions
   set answer = $ans$Примеры: а) C₂H₅NH₂; б) C₆H₅NH₂; в) H₂N(CH₂)₆NH₂; г) C₆H₅NHC₂H₅; д) C₆H₅N(CH₃)₂. Анилин + NaNO₂/HCl → хлорид фенилдиазония; этиламин + CHCl₃/KOH → этилизонитрил; гексан-1,6-диамин + H₂SO₄ → сульфат гександиаммония.$ans$,
       answer_status = 'known'
 where id = '60db3efc-53ec-5fd0-be5b-55dc5ad2716d'::uuid
   and (answer is null or btrim(answer) = '');

-- 22/30 | источник: seeds/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-136 | ratio 0.6548
update public.exam_questions
   set answer = $ans$Нитробензол → анилин → сульфаниловая кислота → фенолят натрия (щелочное плавление) → фенол → азокраситель с N,N-диэтиланилином. Сочетание с аминами ведут при pH 4–5.$ans$,
       answer_status = 'known'
 where id = 'd3323065-2133-54a4-b581-71985c03ec47'::uuid
   and (answer is null or btrim(answer) = '');

-- 23/30 | источник: seeds/content/portals/mc-chem-archive-l3.json · I-28 | ratio 0.6509
update public.exam_questions
   set answer = $ans$Знание эффектов позволяет предсказывать реакционную способность, устойчивость лекарств, ионизацию и проницаемость через мембраны, а также объяснять «структура — активность». Анилин: NH₂ +M; бензальдегид: CHO −M/−I; акролеин: C=C сопряжена с CHO (−M); салициловая кислота: OH +M, COOH −I; этанол: OH −I, C₂H₅ +I.$ans$,
       answer_status = 'known'
 where id = '5a126d86-006e-5cad-ae12-4245e6705614'::uuid
   and (answer is null or btrim(answer) = '');

-- 24/30 | источник: seeds/content/portals/mc-chem-archive-l4.json · I-87 | ratio 0.6477
update public.exam_questions
   set answer = $ans$По возрастанию кислотности: метанол (15,5) < этанол (16) < глицерин (14,4) < фенол (10). Различение: метанол — окисление до формальдегида без иодоформа; этанол — иодоформ; глицерин — Cu(OH)₂ (синий раствор) и акролеин; фенол — FeCl₃ (фиолетовый) и бромная вода (2,4,6-трибромфенол).$ans$,
       answer_status = 'known'
 where id = '7f5e5700-71ec-5eda-a116-a20c5342b2f6'::uuid
   and (answer is null or btrim(answer) = '');

-- 25/30 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-61 | ratio 0.6466
update public.exam_questions
   set answer = $ans$Хромофор — группа, поглощающая УФ/видимый свет (C=O, C=C, NO₂); ауксохром — группа, усиливающая поглощение (OH, NH₂, OR); батохромный сдвиг — в длинноволновую область, гипсохромный — в коротковолновую; оптическая плотность A = εcl, ε — коэффициент экстинкции. В УФ фиксируют π→π* и n→π* переходы; алканы прозрачны, поэтому используются как растворители. C₆H₁₂ с одним сигналом δ 0,82 — циклогексан.$ans$,
       answer_status = 'known'
 where id = '904e84ed-754c-50d6-bec6-9739ce36aec8'::uuid
   and (answer is null or btrim(answer) = '');

-- 26/30 | источник: seeds/content/portals/mc-chem-archive-l1.json · I-58 | ratio 0.6400
update public.exam_questions
   set answer = $ans$Конфигурационная изомерия — разное пространственное расположение групп. Бутендиовая кислота: цис- (малеиновая) и транс- (фумаровая) формы; по Z/E малеиновая — Z, фумаровая — E. D-глицериновый альдегид: OH справа; L-форма: OH слева.$ans$,
       answer_status = 'known'
 where id = '3a3493d7-e96c-5a3f-811d-5be903138763'::uuid
   and (answer is null or btrim(answer) = '');

-- 27/30 | источник: seeds/content/portals/mc-chem-archive-l3.json · I-23 | ratio 0.6381
update public.exam_questions
   set answer = $ans$Сопряжение — взаимодействие π-связей и p-орбиталей через одинарную связь с делокализацией электронов; цепь открытая (бутадиен-1,3) или замкнутая (бензол). Мезомерный эффект: в нитробензоле NO₂ −M (оттягивает от кольца), в бензальдегиде C=O −M, в п-аминобензойной кислоте NH₂ +M и COOH −M (противоположно направлены), в пропанале C=O −M, в пропанамине-2 +I, мезомерный эффект отсутствует.$ans$,
       answer_status = 'known'
 where id = '4c92ca71-0c51-5ec9-bc8b-63464784d707'::uuid
   and (answer is null or btrim(answer) = '');

-- 28/30 | источник: seeds/content/portals/mc-chem-archive-l15.json · I-141 | ratio 0.6319
update public.exam_questions
   set answer = $ans$Кислоты RCOOH; классификация по числу групп (моно-, ди-, три-) и радикалу. По возрастанию кислотности: пропионовая (4,87) < муравьиная (3,75) < щавелевая (1,2). Масляная из малонового эфира и из пропилхлорида через нитрил. Этилацетат + NH₃ → ацетамид; пропионовая + этанол → этилпропионат.$ans$,
       answer_status = 'known'
 where id = 'fb3ebf77-b3cc-5fa4-b5b4-c4a6ca09d1e4'::uuid
   and (answer is null or btrim(answer) = '');

-- 29/30 | источник: seeds/content/portals/mc-chem-archive-l14.json · I-107 | ratio 0.6277
update public.exam_questions
   set answer = $ans$В основном катализе енолят-ион атакует карбонил другой молекулы: пропаналь → 3-гидрокси-2-метилпентаналь. Идентификация этаналя: иодоформная проба (CHI₃), Cu(OH)₂ при нагревании (Cu₂O), аммиачный AgNO₃ (серебряное зеркало).$ans$,
       answer_status = 'known'
 where id = '2203173e-c28d-5b97-9fe8-c32106242c8b'::uuid
   and (answer is null or btrim(answer) = '');

-- 30/30 | источник: seeds/content/portals/mc-chem-archive-l3.json · I-26 | ratio 0.6253
update public.exam_questions
   set answer = $ans$+M — донорный мезомерный эффект (отдача p-пары в сопряжённую систему), −M — акцепторный (притяжение π-электронов). 3-Гидроксипропановая: OH −I; салициловая: OH −I/+M, COOH −I; пропанол-2: OH −I; фенол: OH +M и −I; акриловая: COOH −I, −M.$ans$,
       answer_status = 'known'
 where id = '9e413c62-04f9-551e-b8a4-1d7fec4e68f3'::uuid
   and (answer is null or btrim(answer) = '');

-- -----------------------------------------------------------------------------
-- 2. POSTFLIGHT (select). Ожидание после UPDATE в этой же транзакции:
--    batch30_known = 30, empty_chem_now = 142, empty_total_now = 317.
-- -----------------------------------------------------------------------------
select count(*)::int as batch30_known
  from public.exam_questions
 where id in (
       '2a216ae2-8534-59f5-9e93-3299f3f9632f'::uuid,
       'c0560fd8-9379-55d2-bafc-163eda86b239'::uuid,
       '87703001-e439-5a36-9d9b-3d3389eed031'::uuid,
       '4f4659d3-f258-550f-9071-62a216f1ba22'::uuid,
       '78cf45e5-2b8f-5544-8c4f-36b6b4e10e3d'::uuid,
       '658fe16b-41b8-5b31-a4eb-193b08ff73a0'::uuid,
       'a701a86d-fd6c-56c6-9eab-f7ed098906ce'::uuid,
       'c2365818-cb77-5385-a6df-52c12fa89639'::uuid,
       'ed5aa135-0a1e-5fb1-9600-0cf979f1da02'::uuid,
       '802a1431-547a-5489-91bd-78be24d1ca97'::uuid,
       'fcbb4280-7d2f-5178-a3ed-7352c432463d'::uuid,
       'da6c3eae-74d7-555f-bf4e-cf14571fb8d3'::uuid,
       'cdfe95f3-fa0a-5932-83ac-1d0e495be947'::uuid,
       'b25ab0aa-ce9f-5342-84f2-52e4fc7ba542'::uuid,
       'cf8d9344-c017-5c98-94cd-ca637cafa263'::uuid,
       'ffe8d009-d62d-5141-9895-bcbf64ddcf76'::uuid,
       '9c979f60-a9b3-5626-b4bd-2b55e4c4912d'::uuid,
       'b68ab89d-9a5b-5b6b-9885-e5e130c7dedb'::uuid,
       'b4d0e413-7d02-5844-b54c-83d3c98a0700'::uuid,
       'b85d369f-2d85-5f6b-b36d-4de3bacbefac'::uuid,
       '60db3efc-53ec-5fd0-be5b-55dc5ad2716d'::uuid,
       'd3323065-2133-54a4-b581-71985c03ec47'::uuid,
       '5a126d86-006e-5cad-ae12-4245e6705614'::uuid,
       '7f5e5700-71ec-5eda-a116-a20c5342b2f6'::uuid,
       '904e84ed-754c-50d6-bec6-9739ce36aec8'::uuid,
       '3a3493d7-e96c-5a3f-811d-5be903138763'::uuid,
       '4c92ca71-0c51-5ec9-bc8b-63464784d707'::uuid,
       'fb3ebf77-b3cc-5fa4-b5b4-c4a6ca09d1e4'::uuid,
       '2203173e-c28d-5b97-9fe8-c32106242c8b'::uuid,
       '9e413c62-04f9-551e-b8a4-1d7fec4e68f3'::uuid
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
