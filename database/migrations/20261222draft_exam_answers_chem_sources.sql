-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без ревью (pack-279 / волна 32, 2026-12-22)
-- У-022b ч.1: эталоны exam_questions химии из локальных источников — 52 кандидата
-- Отчёт: docs/EXAM-ANSWERS-CHEM-SOURCES-2026-12-22.md
-- Прод-БД: только SELECT (снимок 2026-12-22, DB_URL из .env.local);
-- ничего не применялось и не записывалось.
--
-- ЧТО ДЕЛАЕТ: 52 UPDATE public.exam_questions (subject chemistry_organic_physical):
--   answer <- дословный ответ источника; answer_status='known';
--   guard: answer пуст И answer_status='missing'.
--   51 — seeds/content/portals/mc-chem-archive-*.json (банки кафедры);
--    1 — seeds/content/portals/ticket-banks/inorganic_chemistry.json (4f16c70d).
--
-- Что уже сделано ранее (в этот черновик не входит): batch2 (pack-136, 28),
--   batch3 (pack-168, 30), batch4 (pack-174, 28), batch5 (pack-224, 30).
--   Вне пакета: 34 id с лучшим архивным ratio 0.50–0.62 (EXAM-BATCH6) и 22 id без
--   источника — см. отчёт.
--
-- КАК ПРИМЕНЯТЬ (после ревью): выполнить целиком в одной транзакции;
-- в конце файла `rollback;` — заменить на `commit;`, только если postflight
-- совпал с ожидаемым: 52 строки с пустым answer -> 0 по списку id ниже,
-- счётчик пустых chemistry 142 -> 90, всего пустых 317 -> 265.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (select). Снимок 2026-12-22: всего пустых 317,
--    chemistry_organic_physical пустых 142; все 52 id ниже — answer пуст,
--    answer_status='missing'.
-- -----------------------------------------------------------------------------
select count(*)::int as empty_total_now
  from public.exam_questions
 where answer is null or btrim(answer) = '';

select count(*)::int as empty_chem_now
  from public.exam_questions
 where subject_slug = 'chemistry_organic_physical'
   and (answer is null or btrim(answer) = '');

select count(*)::int as batch52_empty_now
  from public.exam_questions
 where id in (
       '9043a920-62bd-5e5d-ba5a-42f5b73fabf1'::uuid,
       '23421f14-b1ca-5fa4-bb32-4cf66cfdc395'::uuid,
       '23e9f92c-4664-593a-a0cd-cf9a5385ec9c'::uuid,
       'ee20742c-dc86-57e2-917c-67f7d725ad08'::uuid,
       '2dd278a6-9642-5c4b-9a45-e70626348b08'::uuid,
       '3bf08cad-45ed-5621-9123-289195cbb34f'::uuid,
       'd22fc8a6-f108-57ae-ad19-74fc9efb9e15'::uuid,
       '254d73ab-6e16-50e4-b6cc-7a2f0da2f823'::uuid,
       'd10cf54c-53f2-5157-b534-730b8ec61a32'::uuid,
       'fccf325f-3942-571f-9cc0-1afc2221f067'::uuid,
       'd9a4c1bf-cd6b-58a0-9bbd-d68225e400ef'::uuid,
       'df028c68-b169-59e7-b11f-77d3411a8b8e'::uuid,
       '84cf1a12-7088-550f-a861-c7f2a9bb98be'::uuid,
       '61b67dd3-a4d3-591b-b382-49f8e39d25a7'::uuid,
       '25910d6f-7ca3-5a82-94ac-e4a99539d48e'::uuid,
       '6fb2bf2a-84c5-5635-89cd-40e9460ec5a4'::uuid,
       '4f16c70d-c17f-f416-de59-946a5bd3bcc5'::uuid,
       '617161e6-483b-50c9-a0ee-8b2c5ca2164e'::uuid,
       'a467c281-7041-5095-bc66-d8aa699b80e5'::uuid,
       '7385bdb8-becf-5b0a-8e01-653612b784a8'::uuid,
       'ee40289c-8978-5cc8-b4aa-330bb21d5a6a'::uuid,
       'f60e068a-632b-593b-83e0-4ae7cb883790'::uuid,
       'cb99c380-2aa0-5026-99cc-2502ae348f54'::uuid,
       '33f42a2e-59bb-5c76-9ff7-891b4adf6040'::uuid,
       '2d7a363f-7f70-53e4-a25c-d01422157673'::uuid,
       '3a623a12-b009-5bca-b6f5-58d9efa978a6'::uuid,
       '1147fd55-699b-5615-8104-08d9b6c2c928'::uuid,
       '9ec4a7e7-ea48-5672-b9ac-05f8b974c3a9'::uuid,
       '56ffacad-ea3a-5891-b208-8a00ecb4bc85'::uuid,
       '871fe544-3b61-51a2-81ed-baa8a26a3791'::uuid,
       '7866e889-1306-5e37-b8a2-48a9aeae58c3'::uuid,
       '7a73fa8f-9c43-567a-8dc6-97ca05114e62'::uuid,
       'd5395fa4-1965-56c0-b7d5-c5893937da97'::uuid,
       'a23c17a5-1af4-5ec0-a79d-106e6456afbd'::uuid,
       '6d1ef917-c59a-5e0c-94a7-94138f415eb4'::uuid,
       '091f8007-4bc3-5e0f-826b-7794bbbdb1f6'::uuid,
       '421cca41-98a8-5292-a2ba-9150f8a31aae'::uuid,
       '0cca8d33-b155-5b72-bda9-13403e75e455'::uuid,
       'd36b3e6d-9722-5c66-ae90-1b3ecf7b1274'::uuid,
       '579e4285-4400-59a8-9958-1c92f8c86dc3'::uuid,
       '49582d21-102f-51cd-b236-152ba690d98d'::uuid,
       'dc5e994c-02eb-5238-8ec2-4709445612eb'::uuid,
       'ceda962e-9a1e-56cf-97f1-ac6da4433d1a'::uuid,
       'dcf03f53-8805-536c-9685-0221e91a40be'::uuid,
       'e9b62ac0-8add-5916-a158-449c133744cb'::uuid,
       '439ada69-f780-5dcb-8f81-929e68cf353a'::uuid,
       'f31dd4ea-7ea3-5727-b3db-6c50b130f155'::uuid,
       '05e43dbc-5169-54d7-a5ad-1ecc99342b6f'::uuid,
       '102ca12d-4569-5683-8dc1-ed9c7554bb1b'::uuid,
       '94c11728-0fb8-5f8f-b763-0d4188d95c6b'::uuid,
       'ea4d2cf1-ca45-50a6-9850-7dcf2abed62b'::uuid,
       'db19fdae-7d04-5902-ad8f-7a773de90cd6'::uuid
     )
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 1/52 | источник: seeds/content/portals/mc-chem-archive-t-nukleinovye-kisloty-i-nukleotidy.json · I-256 | ratio 0.9883
update public.exam_questions
   set answer = $ans$Аденин и гуанин существуют в виде амино-иминной и лактам-лактимной таутомеров; в НК — амино-лактамные формы. НАДН + пировиноградная кислота → молочная кислота + НАД⁺.$ans$,
       answer_status = 'known'
 where id = '9043a920-62bd-5e5d-ba5a-42f5b73fabf1'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 2/52 | источник: seeds/content/portals/mc-chem-archive-t-uglevody.json · I-189 | ratio 0.8639
update public.exam_questions
   set answer = $ans$Гомополисахариды состоят из остатков одного моносахарида: крахмал, гликоген, целлюлоза, декстран. Простые эфиры целлюлозы: метилцеллюлоза, карбоксиметилцеллюлоза, ДЭА-целлюлоза (диэтиламиноэтилцеллюлоза) — загустители, ионообменники, носители. Целлюлоза → целлобиоза → глюкоза → этанол. Инверсия сахарозы — гидролиз до глюкозы и фруктозы с изменением знака вращения; природный инвертный сахар — мёд.$ans$,
       answer_status = 'known'
 where id = '23421f14-b1ca-5fa4-bb32-4cf66cfdc395'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 3/52 | источник: seeds/content/portals/mc-chem-archive-t-steroidy.json · I-212 | ratio 0.7873
update public.exam_questions
   set answer = $ans$Гонан — предельный углеводород C₁₇H₂₈ (стерановый скелет без метилов). Основа кортикостероидов — прегнан, сердечных агликонов — карденолид. Холевая кислота + K₂Cr₂O₇ → 3-кетопроизводное; + CH₃OH/H⁺ → метиловый эфир холевой кислоты.$ans$,
       answer_status = 'known'
 where id = '23e9f92c-4664-593a-a0cd-cf9a5385ec9c'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 4/52 | источник: seeds/content/portals/mc-chem-archive-t-uglevody.json · I-188 | ratio 0.7745
update public.exam_questions
   set answer = $ans$Олигосахариды содержат 3–10 моносахаридных остатков. Восстанавливающие сахара имеют свободный полуацетальный OH (лактоза, мальтоза), невосстанавливающие — нет (сахароза). Лактоза реагирует с Фелингом, сахароза — нет. Названия: лактоза — 4-O-β-D-галактопиранозил-D-глюкоза; сахароза — α-D-глюкопиранозил-β-D-фруктофуранозид. Крахмал + H₂O/H⁺ → глюкоза (восстанавливающая). Щелочная целлюлоза + CS₂ → ксантогенат; амилопектин → глюкоза → озазон.$ans$,
       answer_status = 'known'
 where id = 'ee20742c-dc86-57e2-917c-67f7d725ad08'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 5/52 | источник: seeds/content/portals/mc-chem-archive-t-uglevody.json · I-190 | ratio 0.7667
update public.exam_questions
   set answer = $ans$Аномеры — стереоизомеры, различающиеся конфигурацией аномерного (полуацетального) центра: α- и β-D-глюкопиранозы, α- и β-D-фруктофуранозы. Устойчивая конформация β-D-глюкозы — кресло с экваториальными OH. Крахмал → мальтоза → глюкоза → этанол. Свекловичный сахар — сахароза, мёд — смесь глюкозы и фруктозы (инвертный сахар).$ans$,
       answer_status = 'known'
 where id = '2dd278a6-9642-5c4b-9a45-e70626348b08'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 6/52 | источник: seeds/content/portals/mc-chem-archive-t-terpeny-i-terpenoidy.json · I-202 | ratio 0.7556
update public.exam_questions
   set answer = $ans$Терпеноиды — кислородсодержащие производные терпенов; изопреновое правило — скелет кратен C₅H₈. α-Пинен — бициклический монотерпен, лимонен — моноциклический. Цитраль + этанол (H⁺) → ацеталь; + HCN → циангидрин; + NH₂OH → оксим.$ans$,
       answer_status = 'known'
 where id = '3bf08cad-45ed-5621-9123-289195cbb34f'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 7/52 | источник: seeds/content/portals/mc-chem-archive-l14.json · I-118 | ratio 0.7441
update public.exam_questions
   set answer = $ans$По убыванию активности: этаналь > 1-хлорбутанон > пропанон (альдегид активнее кетона, −I хлора повышает активность кетона). Семикарбазон диметилкетона; гидроксинитрил бутанона; ацетофенон + PCl₃ → дихлорид; диизопропилкетон + NH₂OH → оксим.$ans$,
       answer_status = 'known'
 where id = 'd22fc8a6-f108-57ae-ad19-74fc9efb9e15'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 8/52 | источник: seeds/content/portals/mc-chem-archive-l14.json · I-112 | ratio 0.7395
update public.exam_questions
   set answer = $ans$Альдегиды активнее кетонов: меньше стерических препятствий и нет двух +I-групп. Диэтилкетон + NH₂OH·HCl → оксим; бутанон + CH₃MgBr → 2-метилбутан-2-ол; ацетофенон + CH₃MgBr → 2-фенилпропан-2-ол.$ans$,
       answer_status = 'known'
 where id = '254d73ab-6e16-50e4-b6cc-7a2f0da2f823'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 9/52 | источник: seeds/content/portals/mc-chem-archive-l14.json · I-116 | ratio 0.7385
update public.exam_questions
   set answer = $ans$Таутомерия — обратимая изомерия с переносом протона. Кето-енольная таутомерия ацетилацетона: CH₃COCH₂COCH₃ ⇄ CH₃C(OH)=CHCOCH₃, енол стабилизирован сопряжением и внутримолекулярной H-связью. Ацетофенон + NH₂OH → оксим; пентанон-3 + семикарбазид → семикарбазон; ацетон + I₂/NaOH → иодоформ.$ans$,
       answer_status = 'known'
 where id = 'd10cf54c-53f2-5157-b534-730b8ec61a32'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 10/52 | источник: seeds/content/portals/mc-chem-archive-t-prochie-razdely.json · I-161 | ratio 0.7375
update public.exam_questions
   set answer = $ans$Оксокислоты содержат C=O и COOH; классифицируют по положению карбонила (α, β, γ) и числу групп. Пировиноградную из пропионовой получают по Гелю — Фольгарду — Зелинскому (Br₂/P, затем гидролиз). Глиоксалевая + изб. PCl₅ → дихлорангидрид; β-оксобутановая + H₂/Pt → 3-гидроксибутановая; α-кетопропионовая + CaO → ацетальдегид + CaCO₃.$ans$,
       answer_status = 'known'
 where id = 'fccf325f-3942-571f-9cc0-1afc2221f067'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 11/52 | источник: seeds/content/portals/mc-chem-archive-l3.json · I-24 | ratio 0.7345
update public.exam_questions
   set answer = $ans$Мезомерный эффект — делокализация π-электронов по сопряжённой системе; π,π-сопряжение — между двумя π-связями (бутадиен, бензальдегид), p,π — между p-орбиталью гетероатома и π-связью (фенол, анилин). В 1-нитропропанамине-2 нитрогруппа −I (мезомерного сопряжения с амином нет), в 4-нитроанилине NO₂ −M и NH₂ +M в одном кольце, в п-нитробензойной кислоте обе группы −M, в β-нафтиламине +M амина в нафталиновой системе.$ans$,
       answer_status = 'known'
 where id = 'd9a4c1bf-cd6b-58a0-9bbd-d68225e400ef'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 12/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-66 | ratio 0.7307
update public.exam_questions
   set answer = $ans$Бензоилхлорид: C=O 1780, Ar 1600, C–Cl 700; уксусный ангидрид: два C=O 1820 и 1760, C–O 1120; ацетамид: N–H 3350 и 3180, C=O 1650, N–H деформ. 1550; ацетат натрия: COO⁻ 1550 и 1410; этилбензоат: C=O 1720, C–O 1270, Ar 1600.$ans$,
       answer_status = 'known'
 where id = 'df028c68-b169-59e7-b11f-77d3411a8b8e'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 13/52 | источник: seeds/content/portals/mc-chem-archive-l14.json · I-102 | ratio 0.7182
update public.exam_questions
   set answer = $ans$Aₙ — присоединение нуклеофила по C=O с переносом протона. Активность: формальдегид > глиоксаль > уксусный альдегид, так как алкил даёт +I, а вторая CHO — −I. Уксусный альдегид + избыток спирта → ацеталь (1,1-диэтоксиэтан); формальдегид полимеризуется в параформ; бензальдегид + 2,4-ДНФГ → гидразон.$ans$,
       answer_status = 'known'
 where id = '84cf1a12-7088-550f-a861-c7f2a9bb98be'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 14/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-237 | ratio 0.7136
update public.exam_questions
   set answer = $ans$Диазины — шестичленные гетероциклы с двумя атомами N (пиридазин, пиримидин, пиразин). Пиримидин менее ароматичен, чем пиридин, и легче вступает в Sₑ. Кумарин + HNO₃ → 6-нитрокумарин; + H₂SO₄ → 6-сульфокумарин; + NaOH → цис-о-гидроксикоричная кислота (соль). Малоновый эфир + мочевина → барбитуровая кислота → барбитал/фенобарбитал.$ans$,
       answer_status = 'known'
 where id = '61b67dd3-a4d3-591b-b382-49f8e39d25a7'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 15/52 | источник: seeds/content/portals/mc-chem-archive-t-steroidy.json · I-215 | ratio 0.7107
update public.exam_questions
   set answer = $ans$5α- и 5β-стераны различаются конфигурацией H у C5 (транс- и цис-сочленение колец A/B). Дезоксихолевая кислота + изб. AcCl → 3,12-диацетат; + NaOH → натриевая соль по COOH.$ans$,
       answer_status = 'known'
 where id = '25910d6f-7ca3-5a82-94ac-e4a99539d48e'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 16/52 | источник: seeds/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-139 | ratio 0.7098
update public.exam_questions
   set answer = $ans$п-Аминобензойная кислота → хлорид диазония → азокраситель с N,N-диметиланилином → восстановление до п-аминофенил-п′-диметиламинофениламина. Сочетание с аминами ведут в слабокислой среде.$ans$,
       answer_status = 'known'
 where id = '6fb2bf2a-84c5-5635-89cd-40e9460ec5a4'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 17/52 | источник: seeds/content/portals/ticket-banks/inorganic_chemistry.json · inorganic-t-83963453f5 | ratio 0.7059
update public.exam_questions
   set answer = $ans$<strong>Химическая кинетика. Молекулярная и формальная кинетика, скорость химических реакций.</strong>
Химическая кинетика – раздел химии, изучающий скорости и механизмы химических реакций.
Молекулярная кинетика – рассматривает процессы на молекулярном уровне (элементарные акты столкновения, перестройка связей).
Формальная (феноменологическая) кинетика – изучает зависимость скорости реакции от концентраций реагентов, температуры и других факторов без детального рассмотрения молекулярного механизма.
Скорость химической реакции (v) – изменение концентрации одного из реагирующих веществ или одного из продуктов реакции в единицу времени.
Средняя скорость: v ср. = ± ΔC / Δt.
Мгновенная скорость: v = ± dC / dt.
Для реакции aA + bB → ... : v = -(1/a)*(d[A]/dt) = -(1/b)*(d[B]/dt).

<strong>Зависимость скорости простой реакции от концентрации. Закон действующих масс (ЗДМ). Порядок реакции. Константа скорости реакции.</strong>
Закон действующих масс (ЗДМ) для скорости элементарной реакции: При постоянной температуре скорость элементарной (простой) химической реакции пропорциональна произведению концентраций реагирующих веществ в степенях, равных их стехиометрическим коэффициентам.
Для элементарной реакции: aA + bB → продукты: v = k * [A]ᵃ * [B]ᵇ.
Порядок реакции:
Порядок реакции по данному веществу – показатель степени при концентрации этого вещества в кинетическом уравнении.
Общий (суммарный) порядок реакции (n) – сумма показателей степеней в кинетическом уравнении: n = a + b.
Для сложных реакций порядок определяется экспериментально и может не совпадать со стехиометрическими коэффициентами (быть дробным, нулевым).
Константа скорости реакции (k) – коэффициент пропорциональности в кинетическом уравнении. Численно равна скорости реакции при концентрациях всех реагентов, равных 1 моль/л. Зависит от природы реагентов, температуры и наличия катализатора, но не зависит от концентраций.$ans$,
       answer_status = 'known'
 where id = '4f16c70d-c17f-f416-de59-946a5bd3bcc5'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 18/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-222 | ratio 0.7055
update public.exam_questions
   set answer = $ans$Пятичленные гетероциклы с двумя гетероатомами (пиразол, имидазол, тиазол) ароматичны: 6 π-электронов, один гетероатом даёт пару. Цикл Юрьева — превращения фурана, пиррола, тиофена через гидрирование/дегидрирование и замещение. Препараты: антипирин, амидопирин, анальгин, бутадион; качественные реакции — с FeCl₃, AgNO₃, реактивом Драгендорфа.$ans$,
       answer_status = 'known'
 where id = '617161e6-483b-50c9-a0ee-8b2c5ca2164e'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 19/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-232 | ratio 0.7035
update public.exam_questions
   set answer = $ans$В пирроле p,π-сопряжение, в бензоле и пиридине π,π; ароматичность пиррола выше, пиридин дезактивирован. Малоновый эфир → натриймалоновый эфир → этилмалоновый → диэтилмалоновый → барбитуровая кислота (5, с мочевиной). Барбитуровая кислота — основа барбитуратов.$ans$,
       answer_status = 'known'
 where id = 'a467c281-7041-5095-bc66-d8aa699b80e5'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 20/52 | источник: seeds/content/portals/mc-chem-archive-t-steroidy.json · I-220 | ratio 0.7023
update public.exam_questions
   set answer = $ans$Основа женских половых гормонов — эстран, желчных кислот — холан. Гидрокортизон + изб. AcCl → тетраацетат (по трём OH и, при жёстких условиях, по C21); + PhNHNH₂ → гидразон по C3-кетону.$ans$,
       answer_status = 'known'
 where id = '7385bdb8-becf-5b0a-8e01-653612b784a8'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 21/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-62 | ratio 0.7019
update public.exam_questions
   set answer = $ans$УФ-переходы: σ→σ* (высокая энергия), π→π* и n→π* (200–400 нм); параметры — λmax, ε, форма полосы; сдвиги вызываются сопряжением, заместителями, растворителем. Закон Бугера — Ламберта — Бера: A = εcl. 4-Гидрокси-4-метилпентанон-2 CH₃COCH₂C(OH)(CH₃)₂ даёт три сигнала: 2,1 (3H, CH₃CO), 2,6 (2H, CH₂), 1,2 (6H, два CH₃) — 3:2:6, OH — уширенный сигнал.$ans$,
       answer_status = 'known'
 where id = 'ee40289c-8978-5cc8-b4aa-330bb21d5a6a'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 22/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-229 | ratio 0.6973
update public.exam_questions
   set answer = $ans$Пиразол, имидазол, тиазол ароматичны (6 π-электронов); π-избыточность облегчает Sₑ и делает кольцо ацидофобным. Фуран + Ac₂O → 2-ацетилфуран; пиррол + H₂/Ni → пирролидин. 4-Аминобутановая кислота → γ-бутиролактам → N-винилпирролидон → поливинилпирролидон (плазмозаменитель).$ans$,
       answer_status = 'known'
 where id = 'f60e068a-632b-593b-83e0-4ae7cb883790'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 23/52 | источник: seeds/content/portals/mc-chem-archive-t-steroidy.json · I-216 | ratio 0.6839
update public.exam_questions
   set answer = $ans$Группы стероидов: стерины, желчные кислоты, кортикостероиды, половые гормоны, сердечные гликозиды, витамины D. Андростерон — 3α-гидрокси-5α-андростан-17-он; + PhNHNH₂ → фенилгидразон; + Ac₂O → ацетат.$ans$,
       answer_status = 'known'
 where id = 'cb99c380-2aa0-5026-99cc-2502ae348f54'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 24/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-235 | ratio 0.6747
update public.exam_questions
   set answer = $ans$Хромон — бензо-γ-пирон; псевдоароматичен из-за частичной делокализации. Метилирование даёт соль пирилия, солеобразование — по кислороду. Флавон — 2-фенилхромон; гидроксифлавоны (кверцетин) — антиоксиданты, катехины — дубильные вещества. β-Пиколин → никотиновая кислота → никотиноилхлорид → диэтиламид (кордиамин).$ans$,
       answer_status = 'known'
 where id = '33f42a2e-59bb-5c76-9ff7-891b4adf6040'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 25/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-230 | ratio 0.6716
update public.exam_questions
   set answer = $ans$Ароматичность падает в ряду пиррол > тиофен > фуран (разная степень p,π-сопряжения). Фуран + H₂SO₄ → полимеризация/сульфирование; + H₂/Pd → тетрагидрофуран; пиррол + NaNH₂ → пирролят; + HCl → полимер; фуран + NH₃/Al₂O₃ → пиррол. Природные производные пиррола — гем, хлорофилл, витамин B₁₂.$ans$,
       answer_status = 'known'
 where id = '2d7a363f-7f70-53e4-a25c-d01422157673'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 26/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-63 | ratio 0.6699
update public.exam_questions
   set answer = $ans$ИК-колебания: валентные (изменение длины связи) и деформационные (изменение угла); характеристические частоты — 3300 (≡C–H), 2100 (C≡C), 1700 (C=O), 1600 (ароматика). Продукт тримеризации пропина — мезитилен (1,3,5-триметилбензол): ПМР 2,2 (9H, CH₃) и 6,8 (3H, ArH), отношение 3:1; ИК 2900–3010 и 1600 см⁻¹ подтверждают ароматику.$ans$,
       answer_status = 'known'
 where id = '3a623a12-b009-5bca-b6f5-58d9efa978a6'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 27/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-154 | ratio 0.6696
update public.exam_questions
   set answer = $ans$Основность — число COOH, атомность — число OH. Яблочная — двухосновная двухатомная, винная — двухосновная двухатомная, лимонная — трёхосновная одноатомная. Молочная из этаналя циангидриновым синтезом — рацемат, оптически неактивен. α-Гидроксимасляная + H₂SO₄ → α-оксимасляная? (лактат/лактид); гидроксиуксусная + Na → гликолят натрия; глиоксалевая + H₂ → гликолевая кислота.$ans$,
       answer_status = 'known'
 where id = '1147fd55-699b-5615-8104-08d9b6c2c928'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 28/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-233 | ratio 0.6653
update public.exam_questions
   set answer = $ans$Пиридин склонен к нуклеофильному замещению (аминирование по Чичибабину, гидроксилирование), так как кольцо электронодефицитно. 2- и 4-гидроксипиридины таутомерны (пиридон ⇄ гидроксипиридин). Пурин + Na → натриевая соль; + HCl → соль; γ-пирон + CH₃I → соль пирилия; пиридин + Ac₂O → 1-ацетилпиридиний.$ans$,
       answer_status = 'known'
 where id = '9ec4a7e7-ea48-5672-b9ac-05f8b974c3a9'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 29/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-152 | ratio 0.6640
update public.exam_questions
   set answer = $ans$Гидроксикислоты — соединения с OH и COOH; классифицируют по положению OH (α, β, γ, δ) и числу групп. Молочная кислота окисляется до пировиноградной, дегидратируется до акриловой, образует лактид. β-Гидроксимасляная при нагревании → кротоновая кислота; гликолевая + изб. PCl₅ → хлорацетилхлорид; акриловая + KMnO₄ → глицериновая кислота.$ans$,
       answer_status = 'known'
 where id = '56ffacad-ea3a-5891-b208-8a00ecb4bc85'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 30/52 | источник: seeds/content/portals/mc-chem-archive-t-terpeny-i-terpenoidy.json · I-210 | ratio 0.6638
update public.exam_questions
   set answer = $ans$Лимонен — моноциклический монотерпен, ретинол — дитерпен. Борнеол + K₂Cr₂O₇/H₂SO₄ → камфора; + Ac₂O → борнилацетат; + C₂H₅OH/H₂SO₄ → борнилэтиловый эфир.$ans$,
       answer_status = 'known'
 where id = '871fe544-3b61-51a2-81ed-baa8a26a3791'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 31/52 | источник: seeds/content/portals/mc-chem-archive-l15.json · I-150 | ratio 0.6618
update public.exam_questions
   set answer = $ans$Ангидриды RCO–O–COR′; ацилий-катион RCO⁺ линейный и сильно электрофильный, поэтому ангидриды ацилируют активнее кислот. Ангидрид пропионовой кислоты + спирт → эфир; + NH₃ → амид; + N₂H₄ → гидразид. Идентификация: щавелевая (CaC₂O₄), акриловая (Br₂), уксусная (эфирная проба).$ans$,
       answer_status = 'known'
 where id = '7866e889-1306-5e37-b8a2-48a9aeae58c3'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 32/52 | источник: seeds/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-124 | ratio 0.6610
update public.exam_questions
   set answer = $ans$Формулы: п-O₂NC₆H₄NH₂, (CH₃)₃CNH₂, (C₂H₅)₂NCH(CH₃)₂, (C₆H₅)₂NH, C₆H₅NHCH₃. Классификация: первичный ароматический, первичный алифатический, третичный смешанный, вторичный ароматический, вторичный смешанный. Карбиламиновую пробу дают первичные амины (п-нитроанилин, трет-бутиламин, метилфениламин — только алифатические/первичные); диазотирование — ароматические первичные. Трет-бутиламин и метилфениламин различают диазотированием.$ans$,
       answer_status = 'known'
 where id = '7a73fa8f-9c43-567a-8dc6-97ca05114e62'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 33/52 | источник: seeds/content/portals/mc-chem-archive-t-lipidy.json · I-196 | ratio 0.6603
update public.exam_questions
   set answer = $ans$Фосфолипиды — сложные липиды, содержащие фосфатную группу; фосфатидилхолин построен из глицерина, стеариновой и линолевой кислот, фосфата и холина. Класс — сложные эфиры фосфорной кислоты. Физиологическая роль — структурный компонент мембран, эмульгатор, источник холина. Щелочной гидролиз → глицерин, стеарат, линолеат, фосфат и холин.$ans$,
       answer_status = 'known'
 where id = 'd5395fa4-1965-56c0-b7d5-c5893937da97'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 34/52 | источник: seeds/content/portals/mc-chem-archive-t-prochie-razdely.json · I-60 | ratio 0.6601
update public.exam_questions
   set answer = $ans$Конформационная изомерия — изомерия форм, возникающих при повороте вокруг σ-связей. Бутан: анти (180°), гош (60°), заслонённая (0°) конформации; этаноламин: аналогично, с водородными связями. Наиболее устойчива анти-форма; для ментана — кресло с экваториальными заместителями.$ans$,
       answer_status = 'known'
 where id = 'a23c17a5-1af4-5ec0-a79d-106e6456afbd'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 35/52 | источник: seeds/content/portals/mc-chem-archive-l14.json · I-108 | ratio 0.6555
update public.exam_questions
   set answer = $ans$Изомасляный альдегид + этанамин → N-этил-2-метилимидопропан (основание Шиффа) через карбиноламин. Бензальдегид + конц. KOH → бензиловый спирт + бензоат калия; бутаналь + метанол (H⁺) → дибутилацеталь; этаналь + 2,4-ДНФГ → гидразон.$ans$,
       answer_status = 'known'
 where id = '6d1ef917-c59a-5e0c-94a7-94138f415eb4'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 36/52 | источник: seeds/content/portals/mc-chem-archive-t-nukleinovye-kisloty-i-nukleotidy.json · I-253 | ratio 0.6545
update public.exam_questions
   set answer = $ans$Нуклеотид — фосфорилированный нуклеозид. Урацил, тимин, цитозин существуют в лактам-лактимной таутомерии (преобладают лактамы). С ними связаны D-рибоза или 2-дезоксирибоза. Этанол + НАДФ⁺ → ацетальдегид + НАДФН + H⁺.$ans$,
       answer_status = 'known'
 where id = '091f8007-4bc3-5e0f-826b-7794bbbdb1f6'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 37/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-226 | ratio 0.6538
update public.exam_questions
   set answer = $ans$Таутомерия — обратимая изомерия с переносом протона; у имидазола и пиразола реализуется азольная таутомерия (перенос H между атомами N). Фурфурол + HNO₃ → 2-фуранкарбоновая (пирослизевая) кислота; серотонин + адипиновая кислота → соль (адипинат серотонина). Синтез: тиазол → 2-аминотиазол → сульфатиазол (норсульфазол).$ans$,
       answer_status = 'known'
 where id = '421cca41-98a8-5292-a2ba-9150f8a31aae'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 38/52 | источник: seeds/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-138 | ratio 0.6528
update public.exam_questions
   set answer = $ans$Бензальдегид → м-нитробензальдегид → м-аминобензальдегид → хлорид диазония → азокраситель с фенолом. Сочетание с фенолами — в щелочной среде. Соединение 4 + NH₂OH → оксим; соединение 2 + CH₃I → N-метильное производное.$ans$,
       answer_status = 'known'
 where id = '0cca8d33-b155-5b72-bda9-13403e75e455'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 39/52 | источник: seeds/content/portals/mc-chem-archive-t-alkaloidy.json · I-250 | ratio 0.6474
update public.exam_questions
   set answer = $ans$Алкалоиды — азотсодержащие основания растительного происхождения; физические свойства — кристаллические или маслянистые, часто оптически активные; химические — основность, соли с кислотами, осадки с реактивами Драгендорфа, Майера, Вагнера. Анабазин — пиридиновый алкалоид; энергичное окисление → никотиновая кислота (амфотерна), с NaOH и CH₃COOH даёт соли.$ans$,
       answer_status = 'known'
 where id = 'd36b3e6d-9722-5c66-ae90-1b3ecf7b1274'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 40/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-64 | ratio 0.6449
update public.exam_questions
   set answer = $ans$В масс-спектре молекулярный ион даёт пик M⁺, изотопные ионы — пики M+1, M+2; фрагментация отражает строение. C₂H₄O₂ (M 60) с пиками 45 (M–CH₃), 43 CH₃CO⁺, 29 CHO⁺, 15 CH₃⁺ — уксусная кислота CH₃COOH. Спектр А (270 нм, ε 17) — бутанон-2 (n→π*), спектр Б (315 нм, ε 28) — бутен-3-он-2 (сопряжённый енон).$ans$,
       answer_status = 'known'
 where id = '579e4285-4400-59a8-9958-1c92f8c86dc3'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 41/52 | источник: seeds/content/portals/mc-chem-archive-t-terpeny-i-terpenoidy.json · I-208 | ratio 0.6421
update public.exam_questions
   set answer = $ans$Сквален — тритерпен (шесть изопреновых звеньев), камфен — бициклический монотерпен. Борнеол из пинена — гидратацией; камфора + 2,4-ДНФГ → гидразон; лимонен + Br₂ → тетрабромид.$ans$,
       answer_status = 'known'
 where id = '49582d21-102f-51cd-b236-152ba690d98d'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 42/52 | источник: seeds/content/portals/mc-chem-archive-t-alkaloidy.json · I-241 | ratio 0.6407
update public.exam_questions
   set answer = $ans$Алкалоиды — азотсодержащие природные основания, обладающие физиологической активностью; классифицируют по строению (пиридин, тропан, хинолин, изохинолин, пурин, индол). Никотин — производное пиридина и пирролидина. Окисление KMnO₄ → никотиновая кислота; никотин + яблочная кислота → никотина малат.$ans$,
       answer_status = 'known'
 where id = 'dc5e994c-02eb-5238-8ec2-4709445612eb'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 43/52 | источник: seeds/content/portals/mc-chem-archive-t-steroidy.json · I-213 | ratio 0.6393
update public.exam_questions
   set answer = $ans$Пространственное строение стероидов определяют конфигурационная (α/β) и конформационная изомерия. У незамещённого стерана теоретически 2⁶ = 64 стереоизомера, в природе — ограниченное число из-за транс-сочленения колец. Тестостерон + NH₂OH → оксим; + H₂/Pt → дигидротестостерон.$ans$,
       answer_status = 'known'
 where id = 'ceda962e-9a1e-56cf-97f1-ac6da4433d1a'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 44/52 | источник: seeds/content/portals/mc-chem-archive-t-terpeny-i-terpenoidy.json · I-207 | ratio 0.6322
update public.exam_questions
   set answer = $ans$Ментол — моноциклический монотерпен с OH, ретиналь — дитерпеновый альдегид. Камфора + Br₂ → 3-бромкамфора; + PhNHNH₂ → фенилгидразон; + NH₂OH·HCl → оксим.$ans$,
       answer_status = 'known'
 where id = 'dcf03f53-8805-536c-9685-0221e91a40be'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 45/52 | источник: seeds/content/portals/mc-chem-archive-l6.json · I-240 | ratio 0.6314
update public.exam_questions
   set answer = $ans$Барбитуровая и мочевая кислоты — слабые NH-кислоты (енолизация, стабилизация аниона). С NaOH дают соли; мочевая кислота растворяется в щелочах. Качественная реакция — мурексидная проба (HNO₃, затем NH₃ → пурпурное окрашивание). γ-Пиколин → изоникотиновая кислота → хлорангидрид → гидразид (изониазид).$ans$,
       answer_status = 'known'
 where id = 'e9b62ac0-8add-5916-a158-449c133744cb'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 46/52 | источник: seeds/content/portals/mc-chem-archive-t-nukleinovye-kisloty-i-nukleotidy.json · I-251 | ratio 0.6303
update public.exam_questions
   set answer = $ans$Нуклеозид — N-гликозид пуринового или пиримидинового основания и моносахарида. Тимидин, цитидин, аденозин содержат β-D-рибозу (или 2-дезоксирибозу) у N1 пиримидина/N9 пурина; основания входят в лактамной форме. Лактат + НАД⁺ → пируват + НАДН + H⁺.$ans$,
       answer_status = 'known'
 where id = '439ada69-f780-5dcb-8f81-929e68cf353a'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 47/52 | источник: seeds/content/portals/mc-chem-archive-t-steroidy.json · I-218 | ratio 0.6297
update public.exam_questions
   set answer = $ans$Соединение 3β,5β,14β-тригидрокси-19-оксокард-20(22)-енолид — строфантидин, агликон сердечных гликозидов (карденолидов). С гидроксиламином → оксим по альдегидной группе; с избытком пропионилхлорида → трипропионат.$ans$,
       answer_status = 'known'
 where id = 'f31dd4ea-7ea3-5727-b3db-6c50b130f155'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 48/52 | источник: seeds/content/portals/mc-chem-archive-t-steroidy.json · I-214 | ratio 0.6275
update public.exam_questions
   set answer = $ans$Основа мужских половых гормонов — андростан, стеринов — стеран (холестан). Эстрадиол + изб. пропионовой кислоты (H₂SO₄) → эстрадиолдипропионат; + (CH₃)₂SO₄/NaOH → эстрадиол-3-метиловый эфир.$ans$,
       answer_status = 'known'
 where id = '05e43dbc-5169-54d7-a5ad-1ecc99342b6f'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 49/52 | источник: seeds/content/portals/mc-chem-archive-t-steroidy.json · I-219 | ratio 0.6256
update public.exam_questions
   set answer = $ans$5β-Стерановое ядро лежит в основе желчных кислот и некоторых карденолидов. Эстран с гидразином в мягких условиях не реагирует (нет карбонила); с (CH₃)₂SO₄/NaOH даёт метоксипроизводное по фенольному OH.$ans$,
       answer_status = 'known'
 where id = '102ca12d-4569-5683-8dc1-ed9c7554bb1b'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 50/52 | источник: seeds/content/portals/mc-chem-archive-l4.json · I-35 | ratio 0.6247
update public.exam_questions
   set answer = $ans$Типы: CH₃NH₂ — N–H-кислота, CH₃OH — O–H-кислота, CH₃CH₃ и ClCH₂CH₃ — C–H-кислоты. По убыванию кислотности: CH₃OH (16) > CH₃NH₂ (35) > ClCH₂CH₃ (~40) > CH₃CH₃ (50). Названия: метанамин, метанол, этан, хлорэтан. Хлорэтан + KOH(спирт) → этен + KCl + H₂O; метанол + Na → CH₃ONa + ½H₂.$ans$,
       answer_status = 'known'
 where id = '94c11728-0fb8-5f8f-b763-0d4188d95c6b'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 51/52 | источник: seeds/content/portals/mc-chem-archive-t-prochie-razdely.json · I-151 | ratio 0.6227
update public.exam_questions
   set answer = $ans$Гетерофункциональные соединения содержат две и более разные функциональные группы (молочная, яблочная, лимонная, салициловая). Яблочная кислота из хлорбутандиовой — гидролизом, α-гидроксипропионовая из пировиноградной — восстановлением. γ-Гидроксивалериановая при нагревании → γ-валеролактон; лактид + щёлочь → лактат натрия; кротоновая + KMnO₄ → 2,3-дигидроксибутановая кислота.$ans$,
       answer_status = 'known'
 where id = 'ea4d2cf1-ca45-50a6-9850-7dcf2abed62b'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- 52/52 | источник: seeds/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-129 | ratio 0.6216
update public.exam_questions
   set answer = $ans$Метиламин + H₂SO₄ → сульфат метиламмония; дифениламин + HNO₂ → N-нитрозодифениламин; п-толуидин + CHCl₃/KOH → п-толилизонитрил; анилин + CH₃COCl → ацетанилид; этанамин + CHCl₃ → этилизонитрил.$ans$,
       answer_status = 'known'
 where id = 'db19fdae-7d04-5902-ad8f-7a773de90cd6'::uuid
   and (answer is null or btrim(answer) = '')
   and answer_status = 'missing';

-- -----------------------------------------------------------------------------
-- 2. POSTFLIGHT (select). Ожидание после UPDATE в этой же транзакции:
--    batch52_known = 52, empty_chem_now = 90, empty_total_now = 265.
-- -----------------------------------------------------------------------------
select count(*)::int as batch52_known
  from public.exam_questions
 where id in (
       '9043a920-62bd-5e5d-ba5a-42f5b73fabf1'::uuid,
       '23421f14-b1ca-5fa4-bb32-4cf66cfdc395'::uuid,
       '23e9f92c-4664-593a-a0cd-cf9a5385ec9c'::uuid,
       'ee20742c-dc86-57e2-917c-67f7d725ad08'::uuid,
       '2dd278a6-9642-5c4b-9a45-e70626348b08'::uuid,
       '3bf08cad-45ed-5621-9123-289195cbb34f'::uuid,
       'd22fc8a6-f108-57ae-ad19-74fc9efb9e15'::uuid,
       '254d73ab-6e16-50e4-b6cc-7a2f0da2f823'::uuid,
       'd10cf54c-53f2-5157-b534-730b8ec61a32'::uuid,
       'fccf325f-3942-571f-9cc0-1afc2221f067'::uuid,
       'd9a4c1bf-cd6b-58a0-9bbd-d68225e400ef'::uuid,
       'df028c68-b169-59e7-b11f-77d3411a8b8e'::uuid,
       '84cf1a12-7088-550f-a861-c7f2a9bb98be'::uuid,
       '61b67dd3-a4d3-591b-b382-49f8e39d25a7'::uuid,
       '25910d6f-7ca3-5a82-94ac-e4a99539d48e'::uuid,
       '6fb2bf2a-84c5-5635-89cd-40e9460ec5a4'::uuid,
       '4f16c70d-c17f-f416-de59-946a5bd3bcc5'::uuid,
       '617161e6-483b-50c9-a0ee-8b2c5ca2164e'::uuid,
       'a467c281-7041-5095-bc66-d8aa699b80e5'::uuid,
       '7385bdb8-becf-5b0a-8e01-653612b784a8'::uuid,
       'ee40289c-8978-5cc8-b4aa-330bb21d5a6a'::uuid,
       'f60e068a-632b-593b-83e0-4ae7cb883790'::uuid,
       'cb99c380-2aa0-5026-99cc-2502ae348f54'::uuid,
       '33f42a2e-59bb-5c76-9ff7-891b4adf6040'::uuid,
       '2d7a363f-7f70-53e4-a25c-d01422157673'::uuid,
       '3a623a12-b009-5bca-b6f5-58d9efa978a6'::uuid,
       '1147fd55-699b-5615-8104-08d9b6c2c928'::uuid,
       '9ec4a7e7-ea48-5672-b9ac-05f8b974c3a9'::uuid,
       '56ffacad-ea3a-5891-b208-8a00ecb4bc85'::uuid,
       '871fe544-3b61-51a2-81ed-baa8a26a3791'::uuid,
       '7866e889-1306-5e37-b8a2-48a9aeae58c3'::uuid,
       '7a73fa8f-9c43-567a-8dc6-97ca05114e62'::uuid,
       'd5395fa4-1965-56c0-b7d5-c5893937da97'::uuid,
       'a23c17a5-1af4-5ec0-a79d-106e6456afbd'::uuid,
       '6d1ef917-c59a-5e0c-94a7-94138f415eb4'::uuid,
       '091f8007-4bc3-5e0f-826b-7794bbbdb1f6'::uuid,
       '421cca41-98a8-5292-a2ba-9150f8a31aae'::uuid,
       '0cca8d33-b155-5b72-bda9-13403e75e455'::uuid,
       'd36b3e6d-9722-5c66-ae90-1b3ecf7b1274'::uuid,
       '579e4285-4400-59a8-9958-1c92f8c86dc3'::uuid,
       '49582d21-102f-51cd-b236-152ba690d98d'::uuid,
       'dc5e994c-02eb-5238-8ec2-4709445612eb'::uuid,
       'ceda962e-9a1e-56cf-97f1-ac6da4433d1a'::uuid,
       'dcf03f53-8805-536c-9685-0221e91a40be'::uuid,
       'e9b62ac0-8add-5916-a158-449c133744cb'::uuid,
       '439ada69-f780-5dcb-8f81-929e68cf353a'::uuid,
       'f31dd4ea-7ea3-5727-b3db-6c50b130f155'::uuid,
       '05e43dbc-5169-54d7-a5ad-1ecc99342b6f'::uuid,
       '102ca12d-4569-5683-8dc1-ed9c7554bb1b'::uuid,
       '94c11728-0fb8-5f8f-b763-0d4188d95c6b'::uuid,
       'ea4d2cf1-ca45-50a6-9850-7dcf2abed62b'::uuid,
       'db19fdae-7d04-5902-ad8f-7a773de90cd6'::uuid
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
