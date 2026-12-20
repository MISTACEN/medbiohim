-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без ревью (pack-136 / волна 14, 2026-12-20)
-- У-001c: chemistry exam-вопросы — ручная сверка кандидатов эталона 0.85–0.95
-- Отчёт: docs/EXAM-ANSWERS-BATCH2-2026-12-20.md
-- Прод-БД: только SELECT (снимок 2026-12-20, DB_URL из .env.local);
-- ничего не применялось и не записывалось.
--
-- ЧТО ДЕЛАЕТ: 28 UPDATE public.exam_questions (subject chemistry_organic_physical):
--   answer <- дословный ответ из public/content/portals/mc-chem-archive-*.json
--   (тот же архив кафедры, что и для 9 строк pack-108), answer_status='known',
--   всё guarded по пустому answer. Источник ответа указан в комментарии к UPDATE.
--
-- ЧТО НЕ ВОШЛО (сверено вручную, см. отчёт):
--   2 отклонены (содержание схемы синтеза расходится): 2af9b0e4… (I-172),
--   ae4e3b26… (I-180, исключён ещё в pack-108);
--   2 report (кандидат-ответ заглушка, неполон): 6199fc49… (I-191), 4209e124… (I-200).
--
-- КАК ПРИМЕНЯТЬ (после ревью): выполнить целиком в одной транзакции;
-- в конце файла `rollback;` — заменить на `commit;`, только если postflight
-- совпал с ожидаемым: 28 строк с пустым answer -> 0 по списку id ниже,
-- счётчик пустых chemistry 258 -> 230, всего пустых 433 -> 405.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (select). Снимок 2026-12-20: всего пустых 433,
--    chemistry_organic_physical пустых 258; все 32 id ниже — answer пуст,
--    answer_status='missing'.
-- -----------------------------------------------------------------------------
select count(*)::int as empty_total_now
  from public.exam_questions
 where answer is null or btrim(answer) = '';

select count(*)::int as empty_chem_now
  from public.exam_questions
 where subject_slug = 'chemistry_organic_physical'
   and (answer is null or btrim(answer) = '');

select count(*)::int as batch32_empty_now
  from public.exam_questions
 where id in (
       '5b35def1-d31e-598c-819d-ab082812a606'::uuid,
       '5e7fb634-61f3-5087-8c14-d045a89318dc'::uuid,
       'e1caa696-db75-59fa-a324-077575ee5b8c'::uuid,
       'dc62092e-915d-5207-b8ee-6fb8b777fd72'::uuid,
       '64adb9a0-2d2c-5958-882e-5d290618d301'::uuid,
       'c5beef01-81f3-5495-88d1-dc9bbcdc3d9c'::uuid,
       '6199fc49-4acc-565a-bfa5-77ae42488c82'::uuid,
       '04c2b0a7-6b2c-5590-9760-30cd0807da68'::uuid,
       '23b7a1d4-19d0-56b7-b7a7-735039b3941e'::uuid,
       '3dce25ee-9cff-5364-9b50-6f9cecdf514a'::uuid,
       '8126b02c-877f-5841-b456-f221632de059'::uuid,
       'eb9c5ce5-ab78-52b0-9489-d2d5d486f9c9'::uuid,
       '35bd027f-1a0f-5d4b-8a81-3e67a2bda1ca'::uuid,
       'a36ca53a-19e4-5226-b47e-58828093f9d7'::uuid,
       '4209e124-8fe6-5c62-91d5-0755c10377fb'::uuid,
       '013a5e17-a569-5de3-a6d2-c50776ae7367'::uuid,
       '928fc581-2a60-58f1-a9ec-de242a99c9c1'::uuid,
       '4275ea75-9454-55ae-948a-cbf9cd5c0ab1'::uuid,
       'f35ba0bd-3f29-56b0-9bb9-c37a064f8b90'::uuid,
       '928b1f59-7271-5f56-8087-56ed8c29551b'::uuid,
       'f9cdfc9d-2704-5758-bf8d-66820eddf93e'::uuid,
       '8880a0ce-5596-55db-b354-1ffda10d6569'::uuid,
       'c2a6ff06-b939-5862-b8ec-d1dec35794e0'::uuid,
       'ded1983d-dde1-5c2a-af1d-9b22baea41eb'::uuid,
       '99ba9b8a-0dd2-5919-961e-dcc50c0911f4'::uuid,
       '6f5b1f0e-0c34-5dce-9252-ff86e72df0b0'::uuid,
       'a3c63b55-097b-57ef-9169-f3fc2d49e020'::uuid,
       '2af9b0e4-d6cb-5d01-901c-c805f92ed2ba'::uuid,
       'cf05268f-8c82-5abf-811d-2af08487f650'::uuid,
       '200f7a2b-b984-5cd5-bf6c-c25bf47aa4b3'::uuid,
       '52636a4a-eb80-5d2b-bc3a-42c30eb6ca8a'::uuid,
       'ae4e3b26-846c-5d14-9e47-20501be8ca67'::uuid
     )
   and (answer is null or btrim(answer) = '');

-- 1/28 | источник: public/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-131 | ratio 0.9436
update public.exam_questions
   set answer = $ans$Нитробензол → анилин (Zn + HCl) → ацетанилид (CH₃COCl) → п-ацетаминобензолсульфокислота (H₂SO₄) → сульфаниловая кислота (гидролиз) → хлорид диазония (NaNO₂ + HCl). Последняя стадия — диазотирование.$ans$,
       answer_status = 'known'
 where id = '5b35def1-d31e-598c-819d-ab082812a606'::uuid
   and (answer is null or btrim(answer) = '');

-- 2/28 | источник: public/content/portals/mc-chem-archive-l3.json · I-25 | ratio 0.9399
update public.exam_questions
   set answer = $ans$Мезомерный эффект — передача электронного влияния по сопряжённой системе. В бутадиен-1,3-амине-1 NH₂ сопряжена с диеновой цепью (+M), в п-аминобензойной кислоте NH₂ +M в кольце и COOH −M, в пропанамине-2 аминогруппа у насыщенного углерода — только +I, в коламине NH₂ у sp³-углерода — +I без сопряжения.$ans$,
       answer_status = 'known'
 where id = '5e7fb634-61f3-5087-8c14-d045a89318dc'::uuid
   and (answer is null or btrim(answer) = '');

-- 3/28 | источник: public/content/portals/mc-chem-archive-t-nukleinovye-kisloty-i-nukleotidy.json · I-258 | ratio 0.9381
update public.exam_questions
   set answer = $ans$Нуклеиновая кислота — полимер нуклеотидов, первичная структура — последовательность остатков. При полном гидролизе 5-тимидиловой кислоты образуются тимин, дезоксирибоза и фосфат; при неполном — тимидин и фосфат (в зависимости от pH). Гуанозин-5-фосфат и АМФ гидролизуются аналогично.$ans$,
       answer_status = 'known'
 where id = 'e1caa696-db75-59fa-a324-077575ee5b8c'::uuid
   and (answer is null or btrim(answer) = '');

-- 4/28 | источник: public/content/portals/mc-chem-archive-l3.json · I-21 | ratio 0.9357
update public.exam_questions
   set answer = $ans$Индуктивный эффект — смещение электронной плотности по σ-связям под влиянием заместителя, затухающее через 3–4 связи. Этил проявляет +I (электронодонорный), этоксигруппа — −I по связи C–O и +M по неподелённой паре. В этаноле и этилате натрия у кислорода −I, в тетраэтиламмонийхлориде у азота +I, в этилбензоле этил слабо +I к кольцу; в диэтиловом эфире и ванилине этоксигруппа проявляет −I и +M.$ans$,
       answer_status = 'known'
 where id = 'dc62092e-915d-5207-b8ee-6fb8b777fd72'::uuid
   and (answer is null or btrim(answer) = '');

-- 5/28 | источник: public/content/portals/mc-chem-archive-l1.json · I-59 | ratio 0.9218
update public.exam_questions
   set answer = $ans$Энантиомерия — зеркальные изомеры, σ-диастереомерия — незеркальные стереоизомеры с несколькими центрами. Молочная кислота: D- (OH справа) и L- (OH слева). Винная: D-, L- и мезоформа.$ans$,
       answer_status = 'known'
 where id = '64adb9a0-2d2c-5958-882e-5d290618d301'::uuid
   and (answer is null or btrim(answer) = '');

-- 6/28 | источник: public/content/portals/mc-chem-archive-l7.json · I-71 | ratio 0.9147
update public.exam_questions
   set answer = $ans$Гомологическая разность — CH₂, гомологический ряд — соединения одного класса, различающиеся на CH₂. Названия: пропин, бутадиен-1,3, пентин-2, бутен-1-ин-3, пропен. Гомологи — 1 и 3 (алкины).$ans$,
       answer_status = 'known'
 where id = 'c5beef01-81f3-5495-88d1-dc9bbcdc3d9c'::uuid
   and (answer is null or btrim(answer) = '');

-- 7/28 | источник: public/content/portals/mc-chem-archive-t-kachestvennye-reaktsii.json · I-82 | ratio 0.9017
update public.exam_questions
   set answer = $ans$Пропан не реагирует; пропен обесцвечивает бромную воду (1,2-дибромпропан); пропин даёт осадок с аммиачным Cu₂Cl₂ (пропинид меди) и обесцвечивает бромную воду; бензол не обесцвечивает бромную воду, но нитруется до нитробензола.$ans$,
       answer_status = 'known'
 where id = '04c2b0a7-6b2c-5590-9760-30cd0807da68'::uuid
   and (answer is null or btrim(answer) = '');

-- 8/28 | источник: public/content/portals/mc-chem-archive-l1.json · I-6 | ratio 0.8991
update public.exam_questions
   set answer = $ans$Структурная изомерия — разный порядок соединения атомов при одинаковом составе. Межклассовые: этанол C₂H₆O и диметиловый эфир; пропаналь и пропанон; пропеновая кислота и метилформиат. Изомеры положения: пропан-1-ол и пропан-2-ол; бутен-1 и бутен-2; о- и м-ксилол. Изомеры разветвления: н-бутан и 2-метилпропан; н-пентан, 2-метилбутан, 2,2-диметилпропан.$ans$,
       answer_status = 'known'
 where id = '23b7a1d4-19d0-56b7-b7a7-735039b3941e'::uuid
   and (answer is null or btrim(answer) = '');

-- 9/28 | источник: public/content/portals/mc-chem-archive-l6.json · I-65 | ratio 0.899
update public.exam_questions
   set answer = $ans$УФ- и ИК-спектрометры содержат источник света, монохроматор, кювету, детектор и регистратор; методы называют оптическими, так как основаны на взаимодействии вещества с электромагнитным излучением. ПМР диэтилового эфира: триплет 1,2 (6H, CH₃) и квартет 3,5 (4H, OCH₂); 4-метокситолуола: синглеты 2,3 (3H, ArCH₃) и 3,8 (3H, OCH₃), ароматические протоны 6,8–7,2 (4H).$ans$,
       answer_status = 'known'
 where id = '3dce25ee-9cff-5364-9b50-6f9cecdf514a'::uuid
   and (answer is null or btrim(answer) = '');

-- 10/28 | источник: public/content/portals/mc-chem-archive-l6.json · I-67 | ratio 0.8988
update public.exam_questions
   set answer = $ans$Бензиловый спирт: 7,3 (5H, Ph), 4,6 (2H, CH₂), 2,5 (1H, OH); фенилацетилен: 3,1 (1H, ≡CH), 7,3–7,5 (5H, Ph); анизол: 3,8 (3H, OCH₃), 6,8–7,3 (5H, ArH).$ans$,
       answer_status = 'known'
 where id = '8126b02c-877f-5841-b456-f221632de059'::uuid
   and (answer is null or btrim(answer) = '');

-- 11/28 | источник: public/content/portals/mc-chem-archive-l11.json · I-98 | ratio 0.8985
update public.exam_questions
   set answer = $ans$Бутилацетат получают этерификацией бутанола и уксусной кислоты (H₂SO₄), фенилацетат — ацилированием фенола уксусным ангидридом или ацетилхлоридом в щелочной среде. Фенолы менее активны в SN, потому что пара кислорода сопряжена с кольцом и менее доступна. Реакции: пропан-2-ол → пропен; фенол → п-бензохинон (окисление); этерификация.$ans$,
       answer_status = 'known'
 where id = 'eb9c5ce5-ab78-52b0-9489-d2d5d486f9c9'::uuid
   and (answer is null or btrim(answer) = '');

-- 12/28 | источник: public/content/portals/mc-chem-archive-t-aminy-i-azokrasiteli.json · I-134 | ratio 0.8953
update public.exam_questions
   set answer = $ans$Бензол → бромбензол → п-бромнитробензол → п-броманилин → хлорид диазония → азокраситель с β-нафтолом. Диазотирование — четвёртая стадия.$ans$,
       answer_status = 'known'
 where id = '35bd027f-1a0f-5d4b-8a81-3e67a2bda1ca'::uuid
   and (answer is null or btrim(answer) = '');

-- 13/28 | источник: public/content/portals/mc-chem-archive-l3.json · I-3 | ratio 0.8939
update public.exam_questions
   set answer = $ans$Механизм реакции — последовательность элементарных стадий с указанием частиц, разрыва и образования связей; схема реакции показывает только исходные вещества и продукты. Карбкатион — положительно заряженный атом углерода с шестью электронами, плоский, sp², стабилизирован алкилами и сопряжением; карбанион — отрицательный, пирамидальный, sp³, стабилизирован электроноакцепторами; свободный радикал — частица с неспаренным электроном, плоская или пирамидальная, стабилизирована гиперконъюгацией.$ans$,
       answer_status = 'known'
 where id = 'a36ca53a-19e4-5226-b47e-58828093f9d7'::uuid
   and (answer is null or btrim(answer) = '');

-- 14/28 | источник: public/content/portals/mc-chem-archive-t-prochie-razdely.json · I-10 | ratio 0.8883
update public.exam_questions
   set answer = $ans$Ковалентная связь образуется перекрыванием орбиталей с обобществлением пары электронов; характеристики — энергия (прочность), длина (равновесное расстояние), полярность (смещение электронной плотности) и поляризуемость (лёгкость смещения под внешним полем). а) Бутен-2 + Br₂ — электрофильное присоединение AdE через бромониевый ион, обесцвечивание брома, растворитель CCl₄, без света. б) Бутан + Br₂ (hv) — радикальное замещение SR: инициирование светом, рост цепи, продукт 2-бромбутан преимущественно. в) Циклогексан + Cl₂ (hv) — SR с образованием хлорциклогексана и HCl.$ans$,
       answer_status = 'known'
 where id = '013a5e17-a569-5de3-a6d2-c50776ae7367'::uuid
   and (answer is null or btrim(answer) = '');

-- 15/28 | источник: public/content/portals/mc-chem-archive-l11.json · I-97 | ratio 0.8858
update public.exam_questions
   set answer = $ans$Спирты — R–OH; номенклатура: метанол, бутан-2-ол, 2-метилпропан-1-ол. Кислотные свойства — соли с Na, основные — с HCl (оксониевые соли), нуклеофильные — SN с HBr. Реакции: бензолсульфокислота + NaOH (сплавление) → фенолят → фенол; диэтиловый эфир + HI → этанол + йодэтан; пропанол + пропановая кислота → пропилпропионат.$ans$,
       answer_status = 'known'
 where id = '928fc581-2a60-58f1-a9ec-de242a99c9c1'::uuid
   and (answer is null or btrim(answer) = '');

-- 16/28 | источник: public/content/portals/mc-chem-archive-l14.json · I-115 | ratio 0.8835
update public.exam_questions
   set answer = $ans$Альдегиды: 2,4-ДНФГ, Толленс, Cu(OH)₂; кетоны: 2,4-ДНФГ, иодоформ для CH₃CO-. ИК: C=O 1720 см⁻¹, CHO дополнительно 2720 и 2820; ПМР альдегида 9–10 м.д. Фенилэтилкетон по Клемменсену → пропилбензол; ацетон + NH₂OH → оксим; бутанон + 2,4-ДНФГ → гидразон.$ans$,
       answer_status = 'known'
 where id = '4275ea75-9454-55ae-948a-cbf9cd5c0ab1'::uuid
   and (answer is null or btrim(answer) = '');

-- 17/28 | источник: public/content/portals/mc-chem-archive-l4.json · I-165 | ratio 0.8743
update public.exam_questions
   set answer = $ans$CH-Кислотность — способность отдавать протон от углерода с образованием стабилизированного карбаниона. Ацетоуксусный эфир в щёлочи алкилируется по CH₂, что позволяет вводить радикалы. COOH–CO–CH₂CH₂–COOH + фенилгидразин → гидразон по кетогруппе; HOOC–CH(OH)–CH₂–COOH + K₂Cr₂O₇ → щавелевоуксусная; ацетондикарбоновая при нагревании → ацетон + 2CO₂.$ans$,
       answer_status = 'known'
 where id = 'f35ba0bd-3f29-56b0-9bb9-c37a064f8b90'::uuid
   and (answer is null or btrim(answer) = '');

-- 18/28 | источник: public/content/portals/mc-chem-archive-l8.json · I-76 | ratio 0.8722
update public.exam_questions
   set answer = $ans$Нафталин — плоская бициклическая система с 10 π-электронами, что удовлетворяет правилу Хюккеля (4n+2 при n=2). Нитрование (HNO₃/H₂SO₄) даёт 1-нитронафталин (α-изомер); сульфирование при 80 °C — нафталин-1-сульфокислоту, при 160 °C — нафталин-2-сульфокислоту.$ans$,
       answer_status = 'known'
 where id = '928b1f59-7271-5f56-8087-56ed8c29551b'::uuid
   and (answer is null or btrim(answer) = '');

-- 19/28 | источник: public/content/portals/mc-chem-archive-t-prochie-razdely.json · I-96 | ratio 0.8722
update public.exam_questions
   set answer = $ans$Гидроксисоединения: спирты (алифатические OH), фенолы (OH у арена), многоатомные спирты, енолы. Общие свойства: кислотность, образование простых и сложных эфиров, окисление, дегидратация. Фенол + NaOH → фенолят натрия (кислотные свойства); фенол + CH₃COCl/NaOH → фенилацетат (нуклеофильное ацилирование). Этанол получают восстановлением ацетальдегида и гидролизом этилацетата.$ans$,
       answer_status = 'known'
 where id = 'f9cdfc9d-2704-5758-bf8d-66820eddf93e'::uuid
   and (answer is null or btrim(answer) = '');

-- 20/28 | источник: public/content/portals/mc-chem-archive-t-terpeny-i-terpenoidy.json · I-203 | ratio 0.8699
update public.exam_questions
   set answer = $ans$Бициклический монотерпен — пинен, дитерпен — ретинол (витамин A), тетратерпен — β-каротин. Лимонен от ментола отличают по бромной воде (лимонен обесцвечивает), пинен от камфоры — по реакции с 2,4-ДНФГ (камфора даёт гидразон).$ans$,
       answer_status = 'known'
 where id = '8880a0ce-5596-55db-b354-1ffda10d6569'::uuid
   and (answer is null or btrim(answer) = '');

-- 21/28 | источник: public/content/portals/mc-chem-archive-l4.json · I-41 | ratio 0.8667
update public.exam_questions
   set answer = $ans$Более основный центр — вторичный алифатический амин NH–CH₃ (пара азота не сопряжена с кольцом {{eff:nh2}}), а не гидроксильная группа. Реакция: [C₆H₅–CH(OH)–CH(CH₃)–NH₂–CH₃]⁺ Cl⁻ (эфедрина гидрохлорид).$ans$,
       answer_status = 'known'
 where id = 'c2a6ff06-b939-5862-b8ec-d1dec35794e0'::uuid
   and (answer is null or btrim(answer) = '');

-- 22/28 | источник: public/content/portals/mc-chem-archive-l4.json · I-86 | ratio 0.8636
update public.exam_questions
   set answer = $ans$По убыванию кислотности: фенол (pKa 10) > ацетилен (25) > этанол (16) > этилен (~44) > этан (50). Реакции: фенол + NaOH → фенолят; ацетилен + Na → C₂HNa; этанол + Na → этилат; этилен и этан со щелочными металлами не реагируют.$ans$,
       answer_status = 'known'
 where id = 'ded1983d-dde1-5c2a-af1d-9b22baea41eb'::uuid
   and (answer is null or btrim(answer) = '');

-- 23/28 | источник: public/content/portals/mc-chem-archive-l4.json · I-47 | ratio 0.8631
update public.exam_questions
   set answer = $ans$Формула: HS–CH₂–CH(SH)–CH₂OH (2,3-димеркаптопропанол-1, БАЛ). Кислотные центры — две тиольные группы SH; OH слабокислый. С HgO: образуется меркаптид ртути (хелат) с выделением воды.$ans$,
       answer_status = 'known'
 where id = '99ba9b8a-0dd2-5919-961e-dcc50c0911f4'::uuid
   and (answer is null or btrim(answer) = '');

-- 24/28 | источник: public/content/portals/mc-chem-archive-t-kachestvennye-reaktsii.json · I-84 | ratio 0.8571
update public.exam_questions
   set answer = $ans$Метанол окисляется до формальдегида (реактив Шиффа, «серебряное зеркало»), но не даёт иодоформа; этанол даёт иодоформ; этиленгликоль и глицерин растворяют Cu(OH)₂ с образованием синего раствора, глицерин дополнительно даёт акролеин при нагревании с KHSO₄.$ans$,
       answer_status = 'known'
 where id = '6f5b1f0e-0c34-5dce-9252-ff86e72df0b0'::uuid
   and (answer is null or btrim(answer) = '');

-- 25/28 | источник: public/content/portals/mc-chem-archive-t-prochie-razdely.json · I-166 | ratio 0.8545
update public.exam_questions
   set answer = $ans$Синтезы кислот основаны на алкилировании по CH₂, щелочном гидролизе и кетонном расщеплении. Масляная кислота: этилирование ацетоуксусного эфира, гидролиз, расщепление. COOH–CO–CH₂–COOH + разб. H₂SO₄ → ацетон + CO₂; CH₃CCl₂COOH + 2H₂O → пировиноградная; CH₃COOC₂H₅ + C₂H₅ONa → ацетоуксусный эфир (Claisen).$ans$,
       answer_status = 'known'
 where id = 'a3c63b55-097b-57ef-9169-f3fc2d49e020'::uuid
   and (answer is null or btrim(answer) = '');

-- 26/28 | источник: public/content/portals/mc-chem-archive-t-uglevody.json · I-182 | ratio 0.8522
update public.exam_questions
   set answer = $ans$Пентозы имеют 3 хиральных центра, поэтому 8 стереоизомеров (4 пары энантиомеров), различающихся как энантиомеры и σ-диастереомеры (рибоза, арабиноза, ксилоза, ликсоза). D-Глюкоза + H₂ → сорбит; + Br₂/H₂O → глюконовая кислота; + HNO₃ → сахарная. Сахароза + H₂O/H⁺ → глюкоза + фруктоза → с резорцином/HCl → красно-фиолетовое окрашивание (проба Селиванова).$ans$,
       answer_status = 'known'
 where id = 'cf05268f-8c82-5abf-811d-2af08487f650'::uuid
   and (answer is null or btrim(answer) = '');

-- 27/28 | источник: public/content/portals/mc-chem-archive-t-kachestvennye-reaktsii.json · I-83 | ratio 0.852
update public.exam_questions
   set answer = $ans$Доброкачественность хлороформа: отсутствие мути с AgNO₃ (нет Cl⁻), отсутствие фосгена (проба с AgNO₃/спиртом), нейтральная реакция; эфира — отсутствие пероксидов (KI/крахмал), отсутствие воды и кислот. Этанол: иодоформная проба (I₂/NaOH → CHI₃), окисление до ацетальдегида, выделение H₂ с Na.$ans$,
       answer_status = 'known'
 where id = '200f7a2b-b984-5cd5-bf6c-c25bf47aa4b3'::uuid
   and (answer is null or btrim(answer) = '');

-- 28/28 | источник: public/content/portals/mc-chem-archive-l6.json · I-183 | ratio 0.8517
update public.exam_questions
   set answer = $ans$Цикло-оксотаутомерия — равновесие открытой карбонильной и циклической полуацетальной форм. В растворе моносахарид существует в виде α- и β-пиранозных, α- и β-фуранозных форм и открытой цепи. D-Рибоза ⇄ α/β-рибофураноза ⇄ α/β-рибопираноза. D-Глюкоза → сорбит → глюконовая кислота → сахарная кислота → аскорбиновая кислота (промышленный синтез).$ans$,
       answer_status = 'known'
 where id = '52636a4a-eb80-5d2b-bc3a-42c30eb6ca8a'::uuid
   and (answer is null or btrim(answer) = '');
-- -----------------------------------------------------------------------------
-- POSTFLIGHT (select) — ожидаемо: batch28_empty_now 0, empty_chem_now 230,
-- empty_total_now 405, batch28_known 28.
-- -----------------------------------------------------------------------------
select count(*)::int as batch28_empty_now
  from public.exam_questions
 where id in (
       '5b35def1-d31e-598c-819d-ab082812a606'::uuid,
       '5e7fb634-61f3-5087-8c14-d045a89318dc'::uuid,
       'e1caa696-db75-59fa-a324-077575ee5b8c'::uuid,
       'dc62092e-915d-5207-b8ee-6fb8b777fd72'::uuid,
       '64adb9a0-2d2c-5958-882e-5d290618d301'::uuid,
       'c5beef01-81f3-5495-88d1-dc9bbcdc3d9c'::uuid,
       '04c2b0a7-6b2c-5590-9760-30cd0807da68'::uuid,
       '23b7a1d4-19d0-56b7-b7a7-735039b3941e'::uuid,
       '3dce25ee-9cff-5364-9b50-6f9cecdf514a'::uuid,
       '8126b02c-877f-5841-b456-f221632de059'::uuid,
       'eb9c5ce5-ab78-52b0-9489-d2d5d486f9c9'::uuid,
       '35bd027f-1a0f-5d4b-8a81-3e67a2bda1ca'::uuid,
       'a36ca53a-19e4-5226-b47e-58828093f9d7'::uuid,
       '013a5e17-a569-5de3-a6d2-c50776ae7367'::uuid,
       '928fc581-2a60-58f1-a9ec-de242a99c9c1'::uuid,
       '4275ea75-9454-55ae-948a-cbf9cd5c0ab1'::uuid,
       'f35ba0bd-3f29-56b0-9bb9-c37a064f8b90'::uuid,
       '928b1f59-7271-5f56-8087-56ed8c29551b'::uuid,
       'f9cdfc9d-2704-5758-bf8d-66820eddf93e'::uuid,
       '8880a0ce-5596-55db-b354-1ffda10d6569'::uuid,
       'c2a6ff06-b939-5862-b8ec-d1dec35794e0'::uuid,
       'ded1983d-dde1-5c2a-af1d-9b22baea41eb'::uuid,
       '99ba9b8a-0dd2-5919-961e-dcc50c0911f4'::uuid,
       '6f5b1f0e-0c34-5dce-9252-ff86e72df0b0'::uuid,
       'a3c63b55-097b-57ef-9169-f3fc2d49e020'::uuid,
       'cf05268f-8c82-5abf-811d-2af08487f650'::uuid,
       '200f7a2b-b984-5cd5-bf6c-c25bf47aa4b3'::uuid,
       '52636a4a-eb80-5d2b-bc3a-42c30eb6ca8a'::uuid
     )
   and (answer is null or btrim(answer) = '');

select count(*)::int as empty_chem_now
  from public.exam_questions
 where subject_slug = 'chemistry_organic_physical'
   and (answer is null or btrim(answer) = '');

select count(*)::int as empty_total_now
  from public.exam_questions
 where answer is null or btrim(answer) = '';

select count(*)::int as batch28_known
  from public.exam_questions
 where id in (
       '5b35def1-d31e-598c-819d-ab082812a606'::uuid,
       '5e7fb634-61f3-5087-8c14-d045a89318dc'::uuid,
       'e1caa696-db75-59fa-a324-077575ee5b8c'::uuid,
       'dc62092e-915d-5207-b8ee-6fb8b777fd72'::uuid,
       '64adb9a0-2d2c-5958-882e-5d290618d301'::uuid,
       'c5beef01-81f3-5495-88d1-dc9bbcdc3d9c'::uuid,
       '04c2b0a7-6b2c-5590-9760-30cd0807da68'::uuid,
       '23b7a1d4-19d0-56b7-b7a7-735039b3941e'::uuid,
       '3dce25ee-9cff-5364-9b50-6f9cecdf514a'::uuid,
       '8126b02c-877f-5841-b456-f221632de059'::uuid,
       'eb9c5ce5-ab78-52b0-9489-d2d5d486f9c9'::uuid,
       '35bd027f-1a0f-5d4b-8a81-3e67a2bda1ca'::uuid,
       'a36ca53a-19e4-5226-b47e-58828093f9d7'::uuid,
       '013a5e17-a569-5de3-a6d2-c50776ae7367'::uuid,
       '928fc581-2a60-58f1-a9ec-de242a99c9c1'::uuid,
       '4275ea75-9454-55ae-948a-cbf9cd5c0ab1'::uuid,
       'f35ba0bd-3f29-56b0-9bb9-c37a064f8b90'::uuid,
       '928b1f59-7271-5f56-8087-56ed8c29551b'::uuid,
       'f9cdfc9d-2704-5758-bf8d-66820eddf93e'::uuid,
       '8880a0ce-5596-55db-b354-1ffda10d6569'::uuid,
       'c2a6ff06-b939-5862-b8ec-d1dec35794e0'::uuid,
       'ded1983d-dde1-5c2a-af1d-9b22baea41eb'::uuid,
       '99ba9b8a-0dd2-5919-961e-dcc50c0911f4'::uuid,
       '6f5b1f0e-0c34-5dce-9252-ff86e72df0b0'::uuid,
       'a3c63b55-097b-57ef-9169-f3fc2d49e020'::uuid,
       'cf05268f-8c82-5abf-811d-2af08487f650'::uuid,
       '200f7a2b-b984-5cd5-bf6c-c25bf47aa4b3'::uuid,
       '52636a4a-eb80-5d2b-bc3a-42c30eb6ca8a'::uuid
     )
   and answer_status = 'known';

rollback;
