-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без ревью (pack-168 / волна 17, 2026-12-20)
-- У-001d: batch3 — chemistry exam-вопросы, следующие кандидаты архива 0.75–0.85
-- Отчёт: docs/EXAM-ANSWERS-BATCH3-2026-12-20.md
-- Прод-БД: только SELECT (снимок 2026-12-20, DB_URL из .env.local);
-- ничего не применялось и не записывалось.
--
-- ЧТО ДЕЛАЕТ: 30 UPDATE public.exam_questions (subject chemistry_organic_physical):
--   answer <- дословный ответ из public/content/portals/mc-chem-archive-*.json
--   (тот же архив кафедры, что в pack-108 и batch2), answer_status='known',
--   всё guarded по пустому answer. Источник ответа указан в комментарии к UPDATE.
--
-- Что уже сделано ранее (пропущено, в этот черновик не входит):
--   batch2 (pack-136): 28 строк приняты, 2 отклонены (2af9b0e4… I-172,
--   ae4e3b26… I-180), 2 report (6199fc49… I-191, 4209e124… I-200).
--
-- ЧТО НЕ ВОШЛО (сверено вручную, см. отчёт, 10 строк):
--   3 отклонены (содержание вопроса/схемы расходится):
--     2a32ffa9… (архив I-175 — другая схема), 89c3389f… (I-175 — другая схема),
--     771f8cbf… (I-205 — другой реагент, нет пункта «в»);
--   1 report (кандидат-ответ заглушка): 7a784324… (I-194, «формула только на скане»);
--   6 приняты по diff, но вне лимита 30 (следующий батч): 944485e0…, c60c9624…,
--     3bc960f7…, d384e827…, 2f055a60…, 7d1493a2….
--
-- КАК ПРИМЕНЯТЬ (после ревью): выполнить целиком в одной транзакции;
-- в конце файла `rollback;` — заменить на `commit;`, только если postflight
-- совпал с ожидаемым: 30 строк с пустым answer -> 0 по списку id ниже,
-- счётчик пустых chemistry 230 -> 200, всего пустых 405 -> 375.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (select). Снимок 2026-12-20: всего пустых 405,
--    chemistry_organic_physical пустых 230; все 30 id ниже — answer пуст,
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
       '707b2222-2bbb-5f2e-ab76-f05c13975478'::uuid,
       'd1ddc390-02e6-55ad-b126-1807a4cac29b'::uuid,
       '3707b009-843e-5e96-9d63-b1892333bca3'::uuid,
       '761acf16-3e94-5f46-b92e-985673e5380d'::uuid,
       '392f9a3b-ed1b-5764-aaaa-232e5b4568a8'::uuid,
       'e15e1a8d-9676-584f-b8b5-e9230656279b'::uuid,
       '349f0fcf-7e0a-5217-98ef-d875c9c13148'::uuid,
       'd66bd8c2-f85d-5288-b007-9e946f95cc10'::uuid,
       '38ba5682-276f-5a22-9b91-0a75a6095a40'::uuid,
       'a024effc-2b6d-5e5e-8e65-e798a82443a6'::uuid,
       '8c25f5c6-a506-5c03-a0ab-c4c26f5eb955'::uuid,
       'fc8c3580-42c5-5be3-8dde-666cf2970459'::uuid,
       '72bcc355-2120-5da2-82a0-7595900bc582'::uuid,
       'd7fa7301-823a-5a4c-8583-5ae3f25ff3db'::uuid,
       'e966e673-ed7e-5842-aca3-1228c6167e80'::uuid,
       '12118c81-c929-5b49-9c17-927880c90eb9'::uuid,
       '6a914c49-c917-5e8d-b7dc-67e000f1a83e'::uuid,
       'cee8e225-8d10-5ed4-b0f0-793fe8c65649'::uuid,
       'e3159d14-f1d8-5513-8815-621731c56e38'::uuid,
       '3c76fd0d-90ee-5480-a42a-07cfdb80fcfe'::uuid,
       'edc43d63-86e5-5f43-a2e3-218305ca04b5'::uuid,
       '9c865e8c-6265-52ba-a4a9-ffaf87c68f97'::uuid,
       '49096556-3b72-5c7c-8b0f-2db077191b39'::uuid,
       '7868c907-241f-52b9-8345-936931c05a36'::uuid,
       'c0b8c0b4-8473-5336-a5a8-8862d5275e45'::uuid,
       'feea30d3-666e-5367-9a82-f7a81f7505da'::uuid,
       '86475d62-7086-5be4-907a-b6baa82e5e77'::uuid,
       'fac0d06b-b1f7-537b-84d6-e6e491260930'::uuid,
       '91e2a8e8-ba5c-552d-8e79-b24a5e3891ee'::uuid,
       '4df386c6-275b-5c02-b6d9-a7bf3340d32f'::uuid
     )
   and (answer is null or btrim(answer) = '');

-- 1/30 | источник: public/content/portals/mc-chem-archive-t-sintez-lekarstvennyh-veschestv.json · I-177 | ratio 0.8447
update public.exam_questions
   set answer = $ans$Пропен → аллилхлорид → аллиловый спирт → монохлоргидрин → дихлоргидрин → нитроглицерин (нитрование). Препарат — нитроглицерин, вазодилататор при стенокардии; хранят в тёмной таре, взрывоопасен, требует осторожного обращения.$ans$,
       answer_status = 'known'
 where id = '707b2222-2bbb-5f2e-ab76-f05c13975478'::uuid
   and (answer is null or btrim(answer) = '');

-- 2/30 | источник: public/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-125 | ratio 0.8382
update public.exam_questions
   set answer = $ans$Амины — производные аммиака с R-группами; классифицируют по числу R (первичные, вторичные, третичные), природе радикала (алифатические, ароматические, смешанные) и числу атомов N. Этанамин получают алкилированием аммиака по Гофману (C₂H₅Br + NH₃) или восстановлением нитрила; о-толуидин — восстановлением о-нитротолуола (Zn/HCl).$ans$,
       answer_status = 'known'
 where id = 'd1ddc390-02e6-55ad-b126-1807a4cac29b'::uuid
   and (answer is null or btrim(answer) = '');

-- 3/30 | источник: public/content/portals/mc-chem-archive-t-prochie-razdely.json · I-147 | ratio 0.8340
update public.exam_questions
   set answer = $ans$Кислотный гидролиз обратим, щелочной необратим. Этилбутират + H₂O/H⁺ ⇄ бутановая кислота + этанол; + NaOH → бутират натрия + этанол. Малоновая при нагревании → уксусная + CO₂; янтарная + 2NaOH → динатрийсукцинат; бензойная + H₂SO₄ → м-сульфобензойная кислота.$ans$,
       answer_status = 'known'
 where id = '3707b009-843e-5e96-9d63-b1892333bca3'::uuid
   and (answer is null or btrim(answer) = '');

-- 4/30 | источник: public/content/portals/mc-chem-archive-l14.json · I-117 | ratio 0.8316
update public.exam_questions
   set answer = $ans$Бензальдегид из бензола — формилирование (CO/HCl, AlCl₃) или окисление толуола; бутанон из 2,2-дихлорбутана гидролизом. С хлором идёт α-галогенирование, с KMnO₄ — окисление (альдегид → кислота, кетон — жёстко), с NH₂OH — оксим.$ans$,
       answer_status = 'known'
 where id = '761acf16-3e94-5f46-b92e-985673e5380d'::uuid
   and (answer is null or btrim(answer) = '');

-- 5/30 | источник: public/content/portals/mc-chem-archive-l14.json · I-111 | ratio 0.8292
update public.exam_questions
   set answer = $ans$Кетоны — R–CO–R′; классифицируют по радикалам (алифатические, ароматические, смешанные) и числу групп. Пропанон из 2,2-дихлорпропана (гидролиз), ацетофенон из бензола + CH₃COCl/AlCl₃. Ацетофенон + HNO₃/H₂SO₄ → м-нитроацетофенон; пропанон + NaHSO₃ → аддукт; бутанон + N₂H₄ → гидразон.$ans$,
       answer_status = 'known'
 where id = '392f9a3b-ed1b-5764-aaaa-232e5b4568a8'::uuid
   and (answer is null or btrim(answer) = '');

-- 6/30 | источник: public/content/portals/mc-chem-archive-t-kachestvennye-reaktsii.json · I-90 | ratio 0.8285
update public.exam_questions
   set answer = $ans$Бутен-1 обесцвечивает бромную воду (1,2-дибромбутан) и KMnO₄ (бутандиол); бутин-1 даёт осадок с Cu₂Cl₂ (бутинид меди) и обесцвечивает бромную воду. Реакции: а) Коновалова — нитрование алканов HNO₃ (газ) → нитроалканы; б) Кучерова — гидратация алкина Hg²⁺/H₂SO₄ → кетон (ацетилен → ацетальдегид); в) Вюрца — 2R–Hal + 2Na → R–R + 2NaHal.$ans$,
       answer_status = 'known'
 where id = 'e15e1a8d-9676-584f-b8b5-e9230656279b'::uuid
   and (answer is null or btrim(answer) = '');

-- 7/30 | источник: public/content/portals/mc-chem-archive-t-prochie-razdely.json · I-120 | ratio 0.8274
update public.exam_questions
   set answer = $ans$п-Бензохинон — циклический непредельный дикетон; восстанавливается до гидрохинона, присоединяет Br₂ и HCl, образует диоксим. Нафтохинон и антрахинон получают окислением соответствующих аренов. Лекарства: витамин K (нафтохинон), антрахиноновые слабительные, коэнзим Q.$ans$,
       answer_status = 'known'
 where id = '349f0fcf-7e0a-5217-98ef-d875c9c13148'::uuid
   and (answer is null or btrim(answer) = '');

-- 8/30 | источник: public/content/portals/mc-chem-archive-l14.json · I-109 | ratio 0.8231
update public.exam_questions
   set answer = $ans$Радикал влияет через +I и стерику: HCHO активнее этаналя, трихлорэтаналь активнее из-за −I. HCHO + фенилгидразин → фенилгидразон; + PCl₃ → хлорметан; + гидразин → гидразон.$ans$,
       answer_status = 'known'
 where id = 'd66bd8c2-f85d-5288-b007-9e946f95cc10'::uuid
   and (answer is null or btrim(answer) = '');

-- 9/30 | источник: public/content/portals/mc-chem-archive-l14.json · I-106 | ratio 0.8224
update public.exam_questions
   set answer = $ans$Карбонильный углерод sp², плоский, π-связь образована p-орбиталями C и O. Циангидриновый синтез: этаналь + HCN → 2-гидроксипропаннитрил → молочная кислота; образуется рацемат, так как атака возможна с двух сторон. Формальдегид + CH₃MgI → этанол; изомасляный альдегид → изомасляная кислота (окисление); изопропанол → ацетон (дегидрирование).$ans$,
       answer_status = 'known'
 where id = '38ba5682-276f-5a22-9b91-0a75a6095a40'::uuid
   and (answer is null or btrim(answer) = '');

-- 10/30 | источник: public/content/portals/mc-chem-archive-l4.json · I-44 | ratio 0.8205
update public.exam_questions
   set answer = $ans$Формула: (HO)₂C₆H₃–CH(OH)–CH₂–NH–CH₃. Более основный центр — вторичный амин NH–CH₃. С HCl: [(HO)₂C₆H₃–CH(OH)–CH₂–NH₂–CH₃]⁺ Cl⁻.$ans$,
       answer_status = 'known'
 where id = 'a024effc-2b6d-5e5e-8e65-e798a82443a6'::uuid
   and (answer is null or btrim(answer) = '');

-- 11/30 | источник: public/content/portals/mc-chem-archive-t-kachestvennye-reaktsii.json · I-88 | ratio 0.8152
update public.exam_questions
   set answer = $ans$Пропан не реагирует; бутадиен-1,3 обесцвечивает бромную воду (1,4-дибромбутен-2) и даёт аддукт с малеиновым ангидридом; бутин-1 даёт осадок с аммиачным Cu₂Cl₂; бензол нитруется до нитробензола; толуол окисляется KMnO₄ до бензойной кислоты.$ans$,
       answer_status = 'known'
 where id = '8c25f5c6-a506-5c03-a0ab-c4c26f5eb955'::uuid
   and (answer is null or btrim(answer) = '');

-- 12/30 | источник: public/content/portals/mc-chem-archive-t-uglevody.json · I-185 | ratio 0.8149
update public.exam_questions
   set answer = $ans$Сахароза невосстанавливающая (глюкозо-α-1,2-фруктозид), мальтоза восстанавливающая (α-1,4). Отличие: мальтоза даёт серебряное зеркало и Cu₂O, сахароза — нет. Инулин — β-2,1-фруктан; гидролиз → D-фруктоза; применяется как пребиотик и в функциональном питании. Глюкоза ⇄ α/β-пиранозы ⇄ α/β-фуранозы ⇄ открытая форма; лактоза + изб. PhNHNH₂ → озазон; целлобиоза + (CH₃)₂SO₄ → октаметилцеллобиоза.$ans$,
       answer_status = 'known'
 where id = 'fc8c3580-42c5-5be3-8dde-666cf2970459'::uuid
   and (answer is null or btrim(answer) = '');

-- 13/30 | источник: public/content/portals/mc-chem-archive-t-prochie-razdely.json · I-163 | ratio 0.8137
update public.exam_questions
   set answer = $ans$Щавелевоуксусная кислота HOOC–CO–CH₂–COOH существует в кето-енольном равновесии, енол стабилизирован сопряжением с COOH. Кетонная форма реагирует с NH₂OH и HCN, енольная — с FeCl₃ и Br₂. Ацетоуксусная + разб. H₂SO₄ → ацетон + CO₂; пировиноградная + [O] → уксусная + CO₂; HOC–CH₂–COOH + HCN → циангидрин.$ans$,
       answer_status = 'known'
 where id = '72bcc355-2120-5da2-82a0-7595900bc582'::uuid
   and (answer is null or btrim(answer) = '');

-- 14/30 | источник: public/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-135 | ratio 0.8094
update public.exam_questions
   set answer = $ans$п-Гидрокси-п′-карбоксазобензол: HOOC–C₆H₄–N=N–C₆H₄–OH. Диазосоставляющая — п-аминобензойная кислота, азосоставляющая — фенол. При pH > 7 фенол переходит в фенолят-ион, активный в электрофильном замещении.$ans$,
       answer_status = 'known'
 where id = 'd7fa7301-823a-5a4c-8583-5ae3f25ff3db'::uuid
   and (answer is null or btrim(answer) = '');

-- 15/30 | источник: public/content/portals/mc-chem-archive-l1.json · I-13 | ratio 0.7878
update public.exam_questions
   set answer = $ans$1) 3-(3,4-дигидроксифенил)проп-2-еновая кислота (кофейная); 2) (CH₃)₂CH–CH₂–COOH (3-метилбутановая); 3) CH₃–CH(OCH₃)–CH₃ (2-метоксипропан); 4) п-H₂N–C₆H₄–C₂H₅ (4-этиланилин); 5) HC≡C–CH(CH₃)–CH₂–CH₃ (3-метилпентин-1); 6) C₆H₅–CH₂OH (фенилметанол); 7) 1,4-(CH₃)₂C₆H₄ (1,4-диметилбензол); 8) 4-аминобензолсульфоновая кислота; 9) фенилсалицилат (фенил-2-гидроксибензоат); 10) рибоза — альдопентоза.$ans$,
       answer_status = 'known'
 where id = 'e966e673-ed7e-5842-aca3-1228c6167e80'::uuid
   and (answer is null or btrim(answer) = '');

-- 16/30 | источник: public/content/portals/mc-chem-archive-l1.json · I-12 | ratio 0.7856
update public.exam_questions
   set answer = $ans$1) 3-(4-нитрофенил)проп-2-еновая кислота; 2) CH₃–CH₂–CHO (пропаналь); 3) CH₃–CO–CH₂–CH₂–CH₃ (пентан-2-он); 4) 4-гидрокси-3-метоксибензальдегид; 5) C₆H₅–NH–C₆H₅ (дифениламин); 6) H₂N–(CH₂)₆–NH₂ (гексан-1,6-диамин); 7) 2-гидроксибензойная кислота; 8) глюкоза — 2,3,4,5,6-пентагидроксигексаналь; 9) 3-метилбутан-1-ол; 10) HCOOCH₃ (метилметаноат).$ans$,
       answer_status = 'known'
 where id = '12118c81-c929-5b49-9c17-927880c90eb9'::uuid
   and (answer is null or btrim(answer) = '');

-- 17/30 | источник: public/content/portals/mc-chem-archive-l4.json · I-43 | ratio 0.7850
update public.exam_questions
   set answer = $ans$Более кислотный центр — карбоксильная группа (pKa ≈ 4,4), фенольные OH (pKa ≈ 8–9) слабее. С избытком NaOH: 3,4,5-тригидроксибензоат натрия с депротонированием всех OH → тетранатриевая соль.$ans$,
       answer_status = 'known'
 where id = '6a914c49-c917-5e8d-b7dc-67e000f1a83e'::uuid
   and (answer is null or btrim(answer) = '');

-- 18/30 | источник: public/content/portals/mc-chem-archive-l3.json · I-22 | ratio 0.7826
update public.exam_questions
   set answer = $ans$Отрицательный индуктивный эффект (−I) — оттягивание электронов заместителем (галогены, OH, OR, NO₂, CN, COOH); положительный (+I) — отдача электронов (алкилы, металлы). Бензойная кислота сильнее уксусной, так как фенил −I; фенол кислее этанола из-за −I кислорода и +M кольца; анилин слабее этанамина как основание, потому что фенил оттягивает электроны от азота.$ans$,
       answer_status = 'known'
 where id = 'cee8e225-8d10-5ed4-b0f0-793fe8c65649'::uuid
   and (answer is null or btrim(answer) = '');

-- 19/30 | источник: public/content/portals/mc-chem-archive-l1.json · I-11 | ratio 0.7810
update public.exam_questions
   set answer = $ans$1) CH₃–CO–CH₂–CH₃ (бутанон-2, бутан-2-он); 2) CH₃–CH(OH)–CH₂–CH₃ (бутан-2-ол); 3) CH₃–CH₂–COOH (пропановая); 4) CH₂=C(CH₃)–CH=CH₂ (2-метилбутадиен-1,3); 5) CH₃–CH(N(CH₃)(C₂H₅))–CH₃ (N-метил-N-этилпропан-2-амин); 6) CH₃–CH₂–CH₂–COOH (бутановая); 7) HOCH₂–(CHOH)₄–CH₂OH (гексан-1,2,3,4,5,6-гексол); 8) 4-гидрокси-3-метоксибензальдегид; 9) 2-ацетоксибензойная кислота; 10) фруктоза — 1,3,4,5,6-пентагидроксигексан-2-он.$ans$,
       answer_status = 'known'
 where id = 'e3159d14-f1d8-5513-8815-621731c56e38'::uuid
   and (answer is null or btrim(answer) = '');

-- 20/30 | источник: public/content/portals/mc-chem-archive-l1.json · I-54 | ratio 0.7804
update public.exam_questions
   set answer = $ans$Хиральная молекула не совпадает со своим зеркальным отражением; асимметрический атом — атом с четырьмя разными заместителями. Хирален 3-метилбутан-2-ол (C2: H, OH, CH₃, CH(CH₃)₂); 3-метилбутан-1-ол, 2,2-диметилпропан-1-ол и пентан-3-ол не хиральны. R- и S-формы различаются положением OH и H в проекции Фишера.$ans$,
       answer_status = 'known'
 where id = '3c76fd0d-90ee-5480-a42a-07cfdb80fcfe'::uuid
   and (answer is null or btrim(answer) = '');

-- 21/30 | источник: public/content/portals/mc-chem-archive-l14.json · I-114 | ratio 0.7790
update public.exam_questions
   set answer = $ans$Альдегиды легко окисляются до кислот (есть H при карбониле), кетоны устойчивы и окисляются только жёстко с разрывом цепи. Иодоформ даёт ацетофенон (CH₃CO-группа), бензофенон — нет. Метилэтилкетон + N₂H₄ → гидразон; бутанон + HCN → циангидрин.$ans$,
       answer_status = 'known'
 where id = 'edc43d63-86e5-5f43-a2e3-218305ca04b5'::uuid
   and (answer is null or btrim(answer) = '');

-- 22/30 | источник: public/content/portals/mc-chem-archive-l1.json · I-18 | ratio 0.7764
update public.exam_questions
   set answer = $ans$1) HOOC–CH(OH)–CH(OH)–COOH (2,3-дигидроксибутандиовая, винная); 2) HO–CH₂–CH₂–OH (этан-1,2-диол); 3) CH₂=CH–COOH (проп-2-еновая); 4) O₂N–C₆H₉–CHO (3-нитроциклогексанкарбальдегид); 5) (CH₃)₂CH–CH₂Cl (1-хлор-2-метилпропан); 6) C₂H₅–O–C₂H₅ (этоксиэтан); 7) 2-гидроксибензальдегид; 8) HO–CH₂–CH₂–NH₂ (2-аминоэтанол, коламин); 9) H₂N–(CH₂)₅–NH₂ (пентан-1,5-диамин); 10) 2-ацетоксибензойная кислота.$ans$,
       answer_status = 'known'
 where id = '9c865e8c-6265-52ba-a4a9-ffaf87c68f97'::uuid
   and (answer is null or btrim(answer) = '');

-- 23/30 | источник: public/content/portals/mc-chem-archive-l1.json · I-17 | ratio 0.7754
update public.exam_questions
   set answer = $ans$1) (CH₃)₃C–CH=C(CH₃)₂ (2,4,4-триметилпент-2-ен); 2) (CH₃)₂CH–CO–CH(CH₃)₂ (2,4-диметилпентан-3-он); 3) CH₃–CO–CH₂–CO–CH₃ (пентан-2,4-дион); 4) HS–CH₂–CH(NH₂)–COOH (цистеин); 5) BrCH₂–C(CH₃)₃ (1-бром-2,2-диметилпропан); 6) CH₃–CH(OH)–COOH (молочная); 7) C₆H₅–CH₂–CH(NH₂)–COOH (фенилаланин); 8) сорбит; 9) п-CH₃NH–C₆H₄–CHO (4-(метиламино)бензальдегид); 10) HO–C₆H₄–NH–CO–CH₃ (N-(4-гидроксифенил)ацетамид, парацетамол).$ans$,
       answer_status = 'known'
 where id = '49096556-3b72-5c7c-8b0f-2db077191b39'::uuid
   and (answer is null or btrim(answer) = '');

-- 24/30 | источник: public/content/portals/mc-chem-archive-t-uglevody.json · I-186 | ratio 0.7746
update public.exam_questions
   set answer = $ans$Лактоза восстанавливающая (β-1,4-галактозо-глюкоза), сахароза — нет; лактоза даёт реакцию с Фелингом, сахароза только после гидролиза. Метилированная целлюлоза при гидролизе даёт 2,3,6-три-O-метилглюкозу, восстанавливающие свойства сохраняются. Гликоген → глюкоза → Cu₂O; мальтоза + Ac₂O → октаацетат; глюкоза + Фелинг → Cu₂O + глюконовая кислота.$ans$,
       answer_status = 'known'
 where id = '7868c907-241f-52b9-8345-936931c05a36'::uuid
   and (answer is null or btrim(answer) = '');

-- 25/30 | источник: public/content/portals/mc-chem-archive-l1.json · I-20 | ratio 0.7740
update public.exam_questions
   set answer = $ans$1) 3-изопропилциклогексанон; 2) C₆H₅–NH–CH₂–C₆H₅ (N-бензиланилин); 3) CH₂=C(CH₃)–COOH (2-метилпроп-2-еновая); 4) 3-(3-этилциклогекс-2-ен-1-ил)пропановая кислота; 5) (CH₃)₂CH–CH₂–CH=CH₂ (3-метилбут-1-ен); 6) HOOC–CH₂–CH₂–COOH (янтарная); 7) парацетамол; 8) сульфаниловая кислота; 9) — (в задании пропущен пункт); 10) ксилит.$ans$,
       answer_status = 'known'
 where id = 'c0b8c0b4-8473-5336-a5a8-8862d5275e45'::uuid
   and (answer is null or btrim(answer) = '');

-- 26/30 | источник: public/content/portals/mc-chem-archive-l4.json · I-45 | ratio 0.7709
update public.exam_questions
   set answer = $ans$Формула: HOOC–C(NH₂)(CH₃)–CH(SH)–CH₃ (2-амино-3-меркапто-3-метилбутановая кислота, пеницилламин). Центры кислотности: COOH, SH, NH₃⁺. Наиболее кислотный — COOH. С NaOH → натриевая соль по карбоксилу (при избытке — и по SH).$ans$,
       answer_status = 'known'
 where id = 'feea30d3-666e-5367-9a82-f7a81f7505da'::uuid
   and (answer is null or btrim(answer) = '');

-- 27/30 | источник: public/content/portals/mc-chem-archive-l1.json · I-14 | ratio 0.7672
update public.exam_questions
   set answer = $ans$1) HOOC–CH(Cl)–CH(OH)–CH₂OH (3,4-дигидрокси-2-хлорбутановая); 2) (CH₃)₂CH–CH₂OH (2-метилпропан-1-ол); 3) CH₃–CO–CH(CH₃)–CH₃ (3-метилбутан-2-он); 4) цис-HOOC–CH=CH–COOH (малеиновая); 5) C₆H₆Cl₆ (гексахлорциклогексан, линдан); 6) C₂H₅–O–C₂H₅ (этоксиэтан); 7) 2-ацетоксибензойная кислота; 8) нафталин-2-ол; 9) 4-аминобензолсульфонамид; 10) HOCH₂–(CHOH)₃–CH₂OH (пентан-1,2,3,4,5-пентол).$ans$,
       answer_status = 'known'
 where id = '86475d62-7086-5be4-907a-b6baa82e5e77'::uuid
   and (answer is null or btrim(answer) = '');

-- 28/30 | источник: public/content/portals/mc-chem-archive-l14.json · I-105 | ratio 0.7665
update public.exam_questions
   set answer = $ans$Кислотный катализ протонирует кислород и усиливает электрофильность карбонила; основной — повышает нуклеофильность реагента. Валериановый альдегид + HCN (основной катализ) → циангидрин; этаналь + этанол (H⁺) → полуацеталь/ацеталь; бензальдегид в реакции Канниццаро → бензиловый спирт + бензоат.$ans$,
       answer_status = 'known'
 where id = 'fac0d06b-b1f7-537b-84d6-e6e491260930'::uuid
   and (answer is null or btrim(answer) = '');

-- 29/30 | источник: public/content/portals/mc-chem-archive-l1.json · I-15 | ratio 0.7612
update public.exam_questions
   set answer = $ans$1) CH₃–C(CH₃)₂–C(Cl)₂–CH₂–CH₃ (2,2-диметил-3,3-дихлорпентан); 2) CH₂=CH–CH₂OH (проп-2-ен-1-ол); 3) CH₂=C(CH₃)–CH=CH₂ (2-метилбутадиен-1,3); 4) CH₂=CH–CHO (проп-2-еналь); 5) HOCH₂–(CHOH)₄–CH₂OH (гексан-1,2,3,4,5,6-гексол); 6) п-O₂N–C₆H₄–CHO (4-нитробензальдегид); 7) HOOC–CH₂–C(OH)(COOH)–CH₂–COOH (2-гидроксипропан-1,2,3-трикарбоновая); 8) CH₃COOC₂H₅ (этилэтаноат); 9) цикло-C₆H₁₀O (циклогексанон); 10) сорбит — гексан-1,2,3,4,5,6-гексол.$ans$,
       answer_status = 'known'
 where id = '91e2a8e8-ba5c-552d-8e79-b24a5e3891ee'::uuid
   and (answer is null or btrim(answer) = '');

-- 30/30 | источник: public/content/portals/mc-chem-archive-t-prochie-razdely.json · I-78 | ratio 0.7595
update public.exam_questions
   set answer = $ans$Гомолитический разрыв даёт радикалы (энергия ~200–400 кДж/моль, свет, нагревание), гетеролитический — ионы (в полярных растворителях). Гомолиз реализуется в SR (хлорирование метана), гетеролиз — в SN1, SN2, AdE, E1, E2.$ans$,
       answer_status = 'known'
 where id = '4df386c6-275b-5c02-b6d9-a7bf3340d32f'::uuid
   and (answer is null or btrim(answer) = '');

-- -----------------------------------------------------------------------------
-- 2. POSTFLIGHT (select). Ожидание после UPDATE в этой же транзакции:
--    batch30_known = 30, empty_chem_now = 200, empty_total_now = 375.
-- -----------------------------------------------------------------------------
select count(*)::int as batch30_known
  from public.exam_questions
 where id in (
       '707b2222-2bbb-5f2e-ab76-f05c13975478'::uuid,
       'd1ddc390-02e6-55ad-b126-1807a4cac29b'::uuid,
       '3707b009-843e-5e96-9d63-b1892333bca3'::uuid,
       '761acf16-3e94-5f46-b92e-985673e5380d'::uuid,
       '392f9a3b-ed1b-5764-aaaa-232e5b4568a8'::uuid,
       'e15e1a8d-9676-584f-b8b5-e9230656279b'::uuid,
       '349f0fcf-7e0a-5217-98ef-d875c9c13148'::uuid,
       'd66bd8c2-f85d-5288-b007-9e946f95cc10'::uuid,
       '38ba5682-276f-5a22-9b91-0a75a6095a40'::uuid,
       'a024effc-2b6d-5e5e-8e65-e798a82443a6'::uuid,
       '8c25f5c6-a506-5c03-a0ab-c4c26f5eb955'::uuid,
       'fc8c3580-42c5-5be3-8dde-666cf2970459'::uuid,
       '72bcc355-2120-5da2-82a0-7595900bc582'::uuid,
       'd7fa7301-823a-5a4c-8583-5ae3f25ff3db'::uuid,
       'e966e673-ed7e-5842-aca3-1228c6167e80'::uuid,
       '12118c81-c929-5b49-9c17-927880c90eb9'::uuid,
       '6a914c49-c917-5e8d-b7dc-67e000f1a83e'::uuid,
       'cee8e225-8d10-5ed4-b0f0-793fe8c65649'::uuid,
       'e3159d14-f1d8-5513-8815-621731c56e38'::uuid,
       '3c76fd0d-90ee-5480-a42a-07cfdb80fcfe'::uuid,
       'edc43d63-86e5-5f43-a2e3-218305ca04b5'::uuid,
       '9c865e8c-6265-52ba-a4a9-ffaf87c68f97'::uuid,
       '49096556-3b72-5c7c-8b0f-2db077191b39'::uuid,
       '7868c907-241f-52b9-8345-936931c05a36'::uuid,
       'c0b8c0b4-8473-5336-a5a8-8862d5275e45'::uuid,
       'feea30d3-666e-5367-9a82-f7a81f7505da'::uuid,
       '86475d62-7086-5be4-907a-b6baa82e5e77'::uuid,
       'fac0d06b-b1f7-537b-84d6-e6e491260930'::uuid,
       '91e2a8e8-ba5c-552d-8e79-b24a5e3891ee'::uuid,
       '4df386c6-275b-5c02-b6d9-a7bf3340d32f'::uuid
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
