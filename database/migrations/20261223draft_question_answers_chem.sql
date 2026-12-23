-- 20261223draft_question_answers_chem.sql
-- pack-285 (волна 33, 23.12.2026) · Q-CHEM-MISSING
--
-- ПРЕДМЕТ: chemistry_organic_physical (67f64120-ceac-45bf-a0cf-55d07b5379cc).
-- 280 вопросов с пустым эталоном и answer_status = 'missing' (снимок прод-БД:
-- scratch/cycle33/questions-empty.json, 2026-12-23).
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ без ревью: в конце — откат транзакции.
-- Каждый UPDATE защищён guard-условием: id + пустой answer + answer_status = missing.
-- Первоисточник эталонов — те же банки/файлы, что в docs/QUESTION-ANSWERS-CHEM-2026-12-23.md.
--   * dvgmu-2017-p2:N (253 шт.) — тестовые задания методички 2: seeds/content/portals/mc-chem-archive-*.json
--     (id II-N, та же нумерация тестов 1–512; см. docs/CHEM-VISION-AUDIT-2026-12-08.md).
--   * methodichka:* и local:* (25 шт.) — ключ otvety.md / data/chemistry/* / карточки-близнецы public.questions.
--
-- Ожидание после применения: пустых (answer_status='missing') в химии 280 -> 2;
--   два report-вопроса (служебные заметки) остаются пустыми.
-- Отчёт: docs/QUESTION-ANSWERS-CHEM-2026-12-23.md

begin;

UPDATE public.questions SET answer = '1 — В (кетон, CH₃COCH₃); 2 — А (сложный эфир, CH₃COOCH₃). Остальные классы не подходят: простой эфир — R–O–R, альдегид — CHO, кислота — COOH.', answer_status = 'known'
 WHERE id = '6857e601-2cb9-49a7-8bdd-14c70a28f185' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Г (альдегид, CH₃COH = этаналь); 2 — Б (простой эфир, CH₃OCH₃). Кетон и сложный эфир требуют иного окружения карбонила.', answer_status = 'known'
 WHERE id = 'deafcd99-272f-4a40-93c9-74b0d6961f8c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Б (ангидрид, (CH₃CO)₂O); 2 — В (кетон). Сложный эфир содержал бы OR, кислота — OH.', answer_status = 'known'
 WHERE id = 'd0f978b8-6239-4019-a067-5120972a3671' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Г (альдегид); 2 — А (сложный эфир, HCOOCH₃). Простой эфир — CH₃OCH₃, не формиат.', answer_status = 'known'
 WHERE id = 'b2e737be-be88-48fd-afcf-6e92e442862b' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — В (кетон, ацетофенон); 2 — Г (спирт, пропан-2-ол). Ангидрид и сложный эфир не подходят.', answer_status = 'known'
 WHERE id = '14e664e8-06d9-41ac-8f11-d44e7209a751' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2,3,4,5,6-Пентагидроксигексаналь (глюкоза).', answer_status = 'known'
 WHERE id = '6a58cd68-e4e4-4a24-a85d-80ebefb6433e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'NO₂–', answer_status = 'known'
 WHERE id = '875d91ee-2734-44e1-9910-3f1466f6fc28' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '–COOH', answer_status = 'known'
 WHERE id = '381bc56a-6ad3-4392-9459-85167433ac70' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CH₃O–', answer_status = 'known'
 WHERE id = 'e618ab0a-736a-4318-9f77-7b6164f2bc9f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '–CO–', answer_status = 'known'
 WHERE id = 'f17f3477-493a-4c52-9bbd-eff88a42bd0f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '–COC–', answer_status = 'known'
 WHERE id = '60c19b30-5ef3-40a2-bbf0-ad3c14c21164' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '4 стереоизомера (два хиральных центра: 2²).', answer_status = 'known'
 WHERE id = '6c536dfd-68ed-40f5-af1c-61c9cb39fef7' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '3 стереоизомера (D, L и мезоформа).', answer_status = 'known'
 WHERE id = '906c9071-6015-419d-8b38-77e26dd3b9d7' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CH₃–CHCl–COOH', answer_status = 'known'
 WHERE id = '52b89008-bfb5-4644-b5de-75552ca42a99' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CHCl=CHCl', answer_status = 'known'
 WHERE id = 'c2bc9d7c-2256-45d4-b407-0e2f2b58baf2' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CHCl=CBrI', answer_status = 'known'
 WHERE id = '70e1aa9d-70c1-490a-a3a8-e74bf3470977' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'D-глицериновый альдегид', answer_status = 'known'
 WHERE id = '82598e6e-2649-4d19-ae59-5d35e3bab443' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'удельное вращение', answer_status = 'known'
 WHERE id = 'ff84bea2-7862-4d3d-9920-1e72097e9516' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'удельное вращение', answer_status = 'known'
 WHERE id = 'b84c8094-8721-47c3-88d2-2bb35f856c2c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'глицериновый альдегид', answer_status = 'known'
 WHERE id = '65352810-9fe1-48cb-8d61-bf24717736aa' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CH₃–CHCl–COH', answer_status = 'known'
 WHERE id = '1f7ab2f3-df0d-4dae-aecd-b5b707d3ef6d' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'R-глицериновый альдегид', answer_status = 'known'
 WHERE id = '66d22dae-ef2f-4f78-87c3-f0b635d4a7b5' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'R-аланин', answer_status = 'known'
 WHERE id = '35ceb759-1295-4d48-92b7-95f1b900b00a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — В (COOH сверху, OH слева, H справа, CH₃ снизу); 2 — В (L-молочная = S-молочная).', answer_status = 'known'
 WHERE id = 'cb7f00a0-bb53-4844-a4e2-7ef57976352f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Б (COOH сверху, H слева, OH справа); 2 — Б (D-молочная = R-молочная).', answer_status = 'known'
 WHERE id = 'a22ff457-130d-4aeb-9ea0-0d1ce0906190' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — В (COOH сверху, NH₂ слева, H справа); 2 — В (L-аланин = S-аланин).', answer_status = 'known'
 WHERE id = '6de99fe6-b65e-430b-94ae-8abc1199be35' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Б (COOH сверху, H слева, NH₂ справа); 2 — Б (D-аланин = R-аланин).', answer_status = 'known'
 WHERE id = 'a9626f94-2a75-4a08-aa8b-9b84d28bef09' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — В (L-аланин); 2 — Д (CHO сверху, H слева, OH справа, CH₂OH снизу).', answer_status = 'known'
 WHERE id = '82db0cc9-abe1-42d6-bce3-f21b55743dac' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Z-1,2-дииод-1-хлорэтен: Cl и один I — по одну сторону C=C, второй I — по другую.', answer_status = 'known'
 WHERE id = 'a674f2ae-ad9f-4344-b7de-1e2a3d0cf10c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'E-1,2-дииод-1-хлорэтен: Cl при C1 и I при C2 — по разные стороны двойной связи.', answer_status = 'known'
 WHERE id = '8dc7d8cf-d831-4626-b3e7-00d5e1a4a8fe' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'E-бутен-2: CH₃-группы по разные стороны C=C (транс).', answer_status = 'known'
 WHERE id = '5e8e1819-42dd-40db-9d95-5542f10d4a1c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Б (кетон); 2 — Г (сложный эфир). Альдегид, простой эфир и кислота не соответствуют.', answer_status = 'known'
 WHERE id = '72f4fa0f-f6e9-49d2-9558-ebab41f7ccef' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — В (простой эфир, CH₃OCH₃); 2 — Г (сложный эфир, HCOOCH₃).', answer_status = 'known'
 WHERE id = 'dda49e3e-c799-417f-9505-789c87a22485' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — В (этоксиэтан); 2 — Г (метилбензоат).', answer_status = 'known'
 WHERE id = 'd4bb53ff-bfa7-47c1-a269-4fae5137b195' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Б (CH₃COOCH₃); 2 — А (CH₃CH₂CH₂OCH₃). Остальные формулы — другие эфиры.', answer_status = 'known'
 WHERE id = '0970f8c0-b761-4f77-9aa4-a54569039111' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Г (CH₃OOC₂H₅ — единственный вариант с пропионатным фрагментом); 2 — Д (HCOOCH₃).', answer_status = 'known'
 WHERE id = '02968f70-9291-436a-ac35-a948a506252f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Д (изопропил); 2 — В (изобутил).', answer_status = 'known'
 WHERE id = '8afc3b03-e82e-4942-815e-57075d8122bc' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Г (пропил); 2 — А (трет-бутил).', answer_status = 'known'
 WHERE id = 'af8998e3-86b1-41db-81d7-0b8b2a2e18ae' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — В (изобутил); 2 — Б (втор-бутил).', answer_status = 'known'
 WHERE id = '23fc77e4-dc5f-4238-a6cc-9aecaf76473a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Д (изопропил); 2 — Г (н-бутил).', answer_status = 'known'
 WHERE id = '307d1258-5c5c-4e94-bbc1-9192765f3444' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Г (неопентил); 2 — В (изопропил).', answer_status = 'known'
 WHERE id = '9d0a2656-2396-4e7a-81a6-e19fdef188b1' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (CₙH₂ₙ) — Б (этилен); 2 (CₙH₂ₙ₋₂) — А (ацетилен). Пропан и бутан — алканы, диен — CₙH₂ₙ₋₂, но не алкин.', answer_status = 'known'
 WHERE id = '1538355b-3978-4927-8cac-0bf765d79fde' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (CₙH₂ₙ) — В (циклобутан); 2 (CₙH₂ₙ₊₂) — Г (бутан). Пропин и бутин — CₙH₂ₙ₋₂, бутадиен — CₙH₂ₙ₋₂.', answer_status = 'known'
 WHERE id = 'bb3ff8b3-514e-4e9c-9482-0eecbca33b3c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (CₙH₂ₙ₊₂) — В (бутан); 2 (CₙH₂ₙ₋₂) — Д (ацетилен). Циклопропан — CₙH₂ₙ, бензол — CₙH₂ₙ₋₆.', answer_status = 'known'
 WHERE id = '26c31661-ace3-4544-b8de-5b88864d71ad' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (изолированные) — Б (CH₂=CH–CH₂–CH₂–CH=CH₂); 2 (сопряжённые) — В (CH₂=CH–CH=CH₂).', answer_status = 'known'
 WHERE id = '12a0e802-2400-42ec-bedb-b355a72d25e2' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (изопрен) — Д (2-метилбутадиен-1,3); 2 (дивинил) — Г (бутадиен-1,3).', answer_status = 'known'
 WHERE id = '2da49fad-fb52-4d1f-b7ae-24c144b71f08' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CH₂=CH–COCH₃', answer_status = 'known'
 WHERE id = '4138d7a1-ebab-4621-919f-8263705b1301' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CH₂=CH–OCH₃', answer_status = 'known'
 WHERE id = 'd8eb6831-5695-4448-8dbf-6d1693ef3e6b' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CH₂=CH–O–CH₃', answer_status = 'known'
 WHERE id = 'adf98331-1aa8-4a95-8497-82e57e7cf88c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CH₂=CH–NH₂', answer_status = 'known'
 WHERE id = '3eb32339-e5c1-4bd2-837d-444307f8d714' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CH₂=CH–OCOCH₃', answer_status = 'known'
 WHERE id = '74c4e265-5437-40ed-bec3-67739caf1c6a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Вагнер', answer_status = 'known'
 WHERE id = '21923ca5-e89b-4d95-ac9b-eab13fbd2720' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Марковников', answer_status = 'known'
 WHERE id = '079f38c6-3d28-4cc8-afa8-f09852b48c40' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Зайцев', answer_status = 'known'
 WHERE id = '4c8a1817-b7e8-4d3c-8276-94a8a5a8e9cb' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (π,π) — Б (CH₂=CH–COOH); 2 (p,π) — Г (CH₂=CH–OCH₃).', answer_status = 'known'
 WHERE id = '3ba873a1-ca2d-4875-b2f6-3cd09eaf53ad' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (π,π) — Б (CH₂=CH–CH=NH); 2 (p,π) — Г (C₆H₅–NH₂).', answer_status = 'known'
 WHERE id = '784df791-27fc-4f1d-a28d-fd154c3b5c94' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (π,π) — Б (единственный вариант с двумя π-связями; строго они изолированы, но других кандидатов в списке нет); 2 (p,π) — А (C₆H₅–Cl).', answer_status = 'known'
 WHERE id = '6c63db3e-b16a-4d67-b611-4db289100c9e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (NH-кислота) — А (CH₃CONH₂); 2 (SH-кислота) — Д (C₂H₅SH).', answer_status = 'known'
 WHERE id = '2a009f5c-753d-4d3a-a9f7-1a80e7488281' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (Бренстед, OH) — В (CH₃SO₃H); 2 (Льюис) — А (AlCl₃).', answer_status = 'known'
 WHERE id = '76f4b238-de4f-4e4f-8c99-34ea32ac3878' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (Бренстед, OH) — А (H₂SO₄); 2 (Льюис) — В (FeBr₃).', answer_status = 'known'
 WHERE id = 'cb0aaf96-c937-45e6-8020-6b5ecb933dcd' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2 (динитробензол) < 3 (нитробензол) < 1 (анилин).', answer_status = 'known'
 WHERE id = '8e42ae31-9768-4565-bac6-5256ca7f50a6' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (нитробензол) < 2 (бензол) < 3 (фенол).', answer_status = 'known'
 WHERE id = 'fcd0b2d8-1bdc-4c34-b52b-faefd47c834b' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '3 (бензальдегид) < 2 (бензол) < 1 (анилин).', answer_status = 'known'
 WHERE id = '6d4faa59-23db-4491-a7bb-85f2acb78986' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CH₃–', answer_status = 'known'
 WHERE id = '42145035-c93d-4959-9477-370725f7a1d3' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'SO₃H–', answer_status = 'known'
 WHERE id = '663452a5-4843-4966-896e-8d725bda0c83' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CH₃CO–', answer_status = 'known'
 WHERE id = '3efcd7dd-4f6c-475d-bd71-da8f3563c26d' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (этилен/этан) — Д (бромная вода); 2 (пропин/пропен) — В (CuCl, осадок ацетиленида).', answer_status = 'known'
 WHERE id = '8b0cc0d5-f3a3-4d46-a4bb-0373f7d8d20f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (бутин-1/бутин-2) — В (CuCl); 2 (гексан/циклогексен) — А (конц. H₂SO₄ растворяет алкен).', answer_status = 'known'
 WHERE id = '70eaa93b-23d7-42dd-b0a8-2e2ff71996de' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (этилен/этан) — Д; 2 (пентин-1/пентин-2) — В.', answer_status = 'known'
 WHERE id = '2963214a-0905-48ae-88e6-e0328f3f6aa4' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (этан/этилен) — А (конц. H₂SO₄); 2 (этилен/ацетилен) — В (CuCl).', answer_status = 'known'
 WHERE id = '2fe8cd03-fad3-4406-9259-c3e681dd535e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (этилен/ацетилен) — В (CuCl); 2 (пентан/пентен-2) — Д (бромная вода).', answer_status = 'known'
 WHERE id = '3514b62a-b9e2-4792-9637-9580e8d9963a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (нитробензол) < 2 (бензол) < 3 (фенол).', answer_status = 'known'
 WHERE id = 'dec16884-37f1-4d41-878f-e9bebb529aaa' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2 (динитробензол) < 3 (нитробензол) < 1 (анилин).', answer_status = 'known'
 WHERE id = 'e27ad642-7a71-48a3-aaef-ef37ef813b2a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2 (бензол) < 3 (толуол) < 1 (анилин).', answer_status = 'known'
 WHERE id = '134a36f0-6cbc-4b91-ac34-bb1dc3eee71a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'электрофильное присоединение', answer_status = 'known'
 WHERE id = '064cb5c2-6bce-403a-8abd-ea4913924448' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'электрофильное присоединение', answer_status = 'known'
 WHERE id = '192c3764-23e2-48b4-85fa-c1b842c5a67e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'электрофильное замещение', answer_status = 'known'
 WHERE id = 'abd3da0c-e559-4a1a-a1b4-4885762c93e0' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'толуол', answer_status = 'known'
 WHERE id = '14264f00-eaf6-4139-987e-ec542230705a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'нафталин', answer_status = 'known'
 WHERE id = 'a8daacf6-c180-490b-b2d3-50080835c8a3' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'толуол', answer_status = 'known'
 WHERE id = 'd67db49e-38d4-4b18-95df-133109e40be6' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CuCl', answer_status = 'known'
 WHERE id = '922ab703-7fe9-41f8-9ac5-aa9fdcf2d1d1' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'концентрированная H₂SO₄', answer_status = 'known'
 WHERE id = 'b1d3fca7-7eab-410e-b648-951aa9523067' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Br₂', answer_status = 'known'
 WHERE id = 'aa7ab3e8-5434-4756-b98c-3c16f440dd3e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (первичный) — Б (C₆H₅CH₂OH); 2 (вторичный) — Г (CH₃CH₂CHOHCH₃).', answer_status = 'known'
 WHERE id = '204f6794-e4e3-4983-93f5-ec5d1fb7c748' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (третичный) — В ((CH₃)₃COH); 2 (фенол) — А (C₆H₅OH).', answer_status = 'known'
 WHERE id = '7bf1cc97-b025-4d78-b8fb-2262167ed90f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (ароматический спирт) — Б; 2 (простой эфир) — Д (CH₃OCH₃).', answer_status = 'known'
 WHERE id = '1333051c-3186-4be8-96d9-596f944bdc68' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Б (метилизопропиловый эфир); 2 — В (этилизобутиловый эфир).', answer_status = 'known'
 WHERE id = 'fb7123af-c87b-4536-90da-b767ea29274f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Г (1-изобутоксипропан); 2 — А (2-изопропоксибутан).', answer_status = 'known'
 WHERE id = '939e39f5-ab87-49dc-8ffe-5c4e6fe9a6c5' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — В (изопропилэтиловый эфир); 2 — Г (втор-бутилпропиловый эфир).', answer_status = 'known'
 WHERE id = 'a605ed9d-ad1e-4bc7-b11f-606851ad7c8f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (метан/диметиловый эфир) — Г (конц. H₂SO₄); 2 (фенол/этанол) — Б (FeCl₃).', answer_status = 'known'
 WHERE id = '78c2a35d-61bf-436c-bc7b-03ec5c27bf3c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (диизопропиловый/дивиниловый эфир) — Б (бромная вода); 2 (этанол/этантиол) — Д (ацетат свинца).', answer_status = 'known'
 WHERE id = '9b54bee4-36ab-42d5-897c-241571dabb82' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (диэтиловый эфир/этиленгликоль) — А (Cu(OH)₂); 2 (этанол/диэтиловый эфир) — Д (I₂/KOH, иодоформ).', answer_status = 'known'
 WHERE id = '0de4484f-6fab-4d29-a422-45ce02945ebc' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (HCONH₂/CH₃OH) — А (ИК: C=O и N–H); 2 (сопряжённый/изолированный диен) — Б (УФ: λmax).', answer_status = 'known'
 WHERE id = '1c1ed3b6-d577-4855-ae7c-7363c0456eaf' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (CHCl₃/CHBr₃) — В (масс-спектрометрия, разные M); 2 (вторичный/первичный амин) — А (ИК: N–H).', answer_status = 'known'
 WHERE id = '4688d990-0ff8-41e6-aa00-ec8c5e5a515b' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (бензиловый спирт/анизол) — А (ИК: OH); 2 (изомерные кетоны) — Г (ПМР).', answer_status = 'known'
 WHERE id = 'd46f9a5d-62f7-4ed1-84f8-4fbd4f846f18' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'ИК-спектроскопия.', answer_status = 'known'
 WHERE id = '864617af-038d-48c5-81ee-6a439f3a08d1' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '3', answer_status = 'known'
 WHERE id = '45228e60-81de-48a5-81e2-bbf0e8503231' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2', answer_status = 'known'
 WHERE id = '613fcffc-466f-4480-bc6b-66a6d93312fb' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '4', answer_status = 'known'
 WHERE id = '133935b7-e982-48f7-ba52-918c7e121587' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (C=O) — Г (1500–1800); 2 (N–H) — А (3200–3600).', answer_status = 'known'
 WHERE id = '725406be-49c1-4811-81cc-cff2943661b7' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (O–H) — А (3200–3600); 2 (C=C) — Г (1500–1800).', answer_status = 'known'
 WHERE id = 'db0b2540-480f-40b8-b5ab-40c3af0d5592' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (C–O–C) — Д (<1400); 2 (N≡C) — В (1900–2500).', answer_status = 'known'
 WHERE id = '06cb236a-b2ac-4002-8adf-62a0387ff702' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (1,1,1-трихлорэтан) — Г (уксусная кислота); 2 (2,2-дибромпропан) — Б (ацетон).', answer_status = 'known'
 WHERE id = '14edc9c8-07a2-4e21-8647-65c283dde01f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (1,1-дихлорэтан) — А (уксусный альдегид); 2 (1,1,1-трибромбутан) — Д (масляная кислота).', answer_status = 'known'
 WHERE id = 'd0175a3b-fee3-459a-b4a0-8b3201762b81' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (1,1,1-трихлорпропан) — В (пропионовая кислота); 2 (2,2-дииодпропан) — Б (ацетон).', answer_status = 'known'
 WHERE id = 'bc798987-b9fb-4ff5-b8aa-bdd5e48dff47' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'бутанон', answer_status = 'known'
 WHERE id = 'e2d04283-57cc-4174-bfff-ba249beb3745' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'этанол', answer_status = 'known'
 WHERE id = '9efb679d-eea7-4771-bd67-ef744103484a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'ацетон', answer_status = 'known'
 WHERE id = 'f8bcdf9f-8d54-41a3-bd9e-284e4b3a728e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Ацеталь.', answer_status = 'known'
 WHERE id = '3394632d-0a75-4334-8b69-b20b73d8c961' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (бутанон) < 2 (ацетон) < 3 (ацетальдегид).', answer_status = 'known'
 WHERE id = '2b276237-b643-457c-84db-9996f4337266' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (ацетофенон) < 2 (ацетон) < 3 (уксусный альдегид).', answer_status = 'known'
 WHERE id = '13d2cca2-7fad-4e5f-a094-b5d02d7010ec' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2 (ацетон) < 3 (бензальдегид) < 1 (формальдегид).', answer_status = 'known'
 WHERE id = '6655a4c8-6ad4-48c8-b003-8e0f187fbb81' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (п-нитроанилин) — Б (соль диазония); 2 (пропиламин) — Г (спирт).', answer_status = 'known'
 WHERE id = 'd63b5334-26d7-47c0-8a32-f2c2c6c9ca20' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (диметиламин) — А (N-нитрозосоединение); 2 (п-толуидин) — Б (соль диазония).', answer_status = 'known'
 WHERE id = '0317f642-e8b5-4e36-868f-11bc5dcafef8' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (анилин) — Б (соль диазония); 2 (трифениламин) — В (C-нитрозосоединение).', answer_status = 'known'
 WHERE id = '9d4707f4-62b5-4f4c-a211-841824965789' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (метиламин) — Г (спирт + N₂); 2 (диметиламин) — А (N-нитрозосоединение).', answer_status = 'known'
 WHERE id = 'a3b72fd5-e1c8-48b1-8d21-db11e04ee5fb' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (п-аминофенол) — Б (соль диазония); 2 (диэтиламин) — А (N-нитрозосоединение).', answer_status = 'known'
 WHERE id = '7d8ac699-83fc-44e5-b56f-faecf5a54db5' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '3 (ацетамид) < 2 (анилин) < 1 (этанамин).', answer_status = 'known'
 WHERE id = 'ab59c1a1-adbb-48d1-ba2d-77ea14ad74a1' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '3 (п-аминобензойная кислота) < 2 (анилин) < 1 (п-аминофенол).', answer_status = 'known'
 WHERE id = 'd27dd91a-8d62-4293-ab65-dff111254daa' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2 (трифениламин) < 3 (дифениламин) < 1 (анилин).', answer_status = 'known'
 WHERE id = '26641fe7-0a68-4562-a0e1-1d7048420980' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (п-хлорфенол) < 3 (п-аминобензолсульфокислота) < 2 (этанамин).', answer_status = 'known'
 WHERE id = '4c15b762-dd83-4899-a266-06ec7eb8c61a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '3 (анилин) < 1 (N-метиланилин) < 2 (бутанамин-1).', answer_status = 'known'
 WHERE id = '7268214b-9520-42f8-845f-ca8511dd45de' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'C₆H₅COCl + CH₃NH₂ →', answer_status = 'known'
 WHERE id = '81de7aba-555a-4753-8dd1-6c37db15fab8' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '(C₂H₅)₂NC₆H₅ + HCl →', answer_status = 'known'
 WHERE id = '3131f890-175d-4129-b412-b70301d40dae' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '(C₂H₅)₂NC₆H₅ + CH₃Cl →', answer_status = 'known'
 WHERE id = 'b9d54ada-a9aa-4936-8e0a-7968165a5095' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'первичных ароматических аминов с HNO₂ при пониженной температуре', answer_status = 'known'
 WHERE id = '91025ee8-bfe3-4a96-90cd-bf8861d0d2cc' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'третичных ароматических аминов с HNO₂', answer_status = 'known'
 WHERE id = 'ffdf375f-a2f9-4fdc-aeb9-b029400c1f5e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'п-толуидин', answer_status = 'known'
 WHERE id = '79496ce2-aa93-478b-ab5d-828063e0412e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'метилэтиламин', answer_status = 'known'
 WHERE id = '8ca6cbde-bf11-4a28-98b2-b23aaecefa66' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'N-метиланилин', answer_status = 'known'
 WHERE id = 'd5e9c575-5660-4385-b6a2-3e08d908fc64' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'триметиламин', answer_status = 'known'
 WHERE id = 'da067e61-6c56-4e55-bf0f-3bb823ff7b10' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'N-метиланилин', answer_status = 'known'
 WHERE id = '1162de48-817b-4cda-934f-4c77a7c60b94' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'этиламин', answer_status = 'known'
 WHERE id = 'a7c90482-e72b-410a-bb6c-21cd86cd7e93' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CH₃CH=NCH₃', answer_status = 'known'
 WHERE id = 'ae0faee4-b336-4cc5-a009-f26f55c726db' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'сульфаниловая кислота', answer_status = 'known'
 WHERE id = '3c54cc1f-952b-4d68-a0d3-1f171336cbfd' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'C₂H₅CH₂N≡C', answer_status = 'known'
 WHERE id = '79a92ab4-105a-4f21-9b87-c8ac8cd0d3be' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Sₑ', answer_status = 'known'
 WHERE id = '5bd9f734-bc11-4990-aef0-9896d333be4a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'C₂H₅NHC₂H₅ + CH₃Br →', answer_status = 'known'
 WHERE id = '73baf085-85a0-4246-a617-14238fb4d006' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'CH₃CH(CH₃)CH=NC₂H₅ + H₂/Ni →', answer_status = 'known'
 WHERE id = '3c724439-2d25-4d62-8bf0-6c4d1bb35060' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'ClCH₂CH(CH₃)CH₂Cl + 2NH₃ →', answer_status = 'known'
 WHERE id = '77c18ac7-698f-4f88-9477-7a5f3984c1cf' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'гидразон', answer_status = 'known'
 WHERE id = '1f86c28d-43b9-4f1f-be7f-b3b56d3a22ed' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'семикарбазон', answer_status = 'known'
 WHERE id = 'ce136df3-aef6-49ab-a35f-e8d06b4f898b' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'C₆H₅CH=NC₂H₅ + H₂O', answer_status = 'known'
 WHERE id = 'f124f989-e505-4f5e-a39f-c134503a93be' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'C₆H₅CONHC₂H₅ + HCl', answer_status = 'known'
 WHERE id = '4c1da962-2b74-4870-bb95-a6d07f563817' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '(CH₃)₂CHCONH₂ + KOBr →', answer_status = 'known'
 WHERE id = '6f4969ee-9de6-44af-a756-1ff50a30ce36' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'C₆H₅NO₂ + Fe/HCl →', answer_status = 'known'
 WHERE id = 'c65c7bd8-918c-4194-a0b7-59314b3a4e82' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'C₆H₅CH=NCH₃ + H₂O', answer_status = 'known'
 WHERE id = '728a9a61-b8e6-4058-a32c-3e8b12171297' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'C₆H₅CON(C₂H₅)₂ + HCl', answer_status = 'known'
 WHERE id = '6b6ea8e7-6afb-4246-9a70-3b2ce1b843ac' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'C-нитрозосоединение', answer_status = 'known'
 WHERE id = '6355d97b-da9d-472c-9e46-b5b8da98a894' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'N-нитрозосоединение', answer_status = 'known'
 WHERE id = '757e4484-811e-4fc0-a982-6f3037469a6c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'соль диазония', answer_status = 'known'
 WHERE id = 'd195808d-ccc1-4e34-a3ee-103a7cb74d16' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'N-нитрозосоединение', answer_status = 'known'
 WHERE id = '547800e7-63b7-4d1f-b3a1-1467d957b8ea' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (стрептоцид) — Г (хлороформ в щелочной среде, изонитрил); 2 (салициловая) — А (FeCl₃, фиолетовое окрашивание).', answer_status = 'known'
 WHERE id = '36565f29-0549-46b7-a8fc-2d2f31037eb0' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (пропаналь/пентанон-3) — В (Cu(OH)₂ при нагревании); 2 (метилэтилкетон/этилизопропилкетон) — Б (I₂/NaOH, иодоформ только у метилкетона).', answer_status = 'known'
 WHERE id = '6b17b1e7-3a92-4d9c-986c-06c14d54abda' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (альдольно-кротоновая) — Б (ненасыщенное оксосоединение); 2 (кетон + NH₃) — А (имин).', answer_status = 'known'
 WHERE id = '716027fd-f478-4936-92ba-4c234ddcc962' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (изонитрильная) — Г (анилин); 2 (акролеиновая) — А (глицерин).', answer_status = 'known'
 WHERE id = 'c17e48fd-1d0c-450c-ba40-363240c3081a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (ПАСК/салициловая) — В (FeCl₃); 2 (молочная/уксусная) — Д (K₂Cr₂O₇ при нагревании).', answer_status = 'known'
 WHERE id = '183ccdea-b82e-4feb-9ba7-2f4ab704c0e0' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'пировиноградная', answer_status = 'known'
 WHERE id = '18be1290-f3e3-4ef1-bb6a-1a8612a6ce8a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'ацетоуксусная', answer_status = 'known'
 WHERE id = '98ff8bc2-4589-4503-b9a8-c689dbd91456' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'щавелевоуксусная', answer_status = 'known'
 WHERE id = 'c268bef4-bc9b-46d9-a26d-b9978d868938' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'яблочная', answer_status = 'known'
 WHERE id = '799b8149-26c3-43ef-b656-f16ff31569e1' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'молочная', answer_status = 'known'
 WHERE id = 'f5d2d92a-4ba1-4377-8b61-4990f0cfd522' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '3 (п-толуиловая) < 1 (бензойная) < 2 (п-нитробензойная).', answer_status = 'known'
 WHERE id = '55cec07d-d725-49d1-817c-ca9d2a9cf099' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2 (уксусная) < 3 (дихлоруксусная) < 1 (трихлоруксусная).', answer_status = 'known'
 WHERE id = '1bcf9071-698e-484b-bcf0-7719695916c2' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '3 (3-гидроксибутановая) < 1 (2-гидроксипропановая) < 2 (гидроксиуксусная).', answer_status = 'known'
 WHERE id = '4cf8062b-434f-4feb-bc06-59d2251e3d04' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (этанол) < 2 (уксусная) < 3 (дихлоруксусная).', answer_status = 'known'
 WHERE id = 'fb9d34fe-62f1-425a-a762-f065982be04c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (этанол) < 3 (фенол) < 2 (уксусная кислота).', answer_status = 'known'
 WHERE id = '619494cd-3778-4a52-bd3a-1c9a1df434bc' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Д (N-ацетиланилин); 2 — А (N-метилацетамид).', answer_status = 'known'
 WHERE id = 'ad8e28b3-740c-4848-ac0b-547e08da0824' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Б (диметилформамид); 2 — Г (оксим ацетона).', answer_status = 'known'
 WHERE id = 'e64a75d8-bee6-4636-92f0-2296bffb8b7f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Д (бутанамид); 2 — Б (метилацетат).', answer_status = 'known'
 WHERE id = 'd3240064-e658-4d33-b785-bb173a9ea427' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — В (уксусный ангидрид, в вариантах — ацетилацетат); 2 — А (N-фенилбензамид).', answer_status = 'known'
 WHERE id = 'd41d5d12-250c-4036-8c6b-3c09cb898441' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 — Д (диметилацетамид); 2 — Б (этилбензоат).', answer_status = 'known'
 WHERE id = 'ef252444-9375-4e4d-8dff-755ea150b884' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (кето- и дикарбоновая) — Г (2,4-ДНФГ); 2 (кетокислота и альдегидокислота) — Б (Толленс).', answer_status = 'known'
 WHERE id = '965401ca-6753-43ee-929b-2549c03b6c19' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (малоновая/малеиновая) — В (бромная вода); 2 (гидроксикислота/альдегидокислота) — Б (Толленс).', answer_status = 'known'
 WHERE id = '56ab6d0d-b8ff-41aa-8f04-39d6da1c0d75' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (акриловая/щавелевая) — В (бромная вода); 2 (кетокислота/гидроксикислота) — Г (Cu(OH)₂ на холоду).', answer_status = 'known'
 WHERE id = '479b80f1-f295-495a-a9a2-0f5920c4adf8' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (ПАБК/аспирин) — В (FeCl₃); 2 (ацетоуксусная/малоновая) — В (FeCl₃ по енолу).', answer_status = 'known'
 WHERE id = '8045a924-93bf-4e65-aa28-41db70433cb4' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (яблочная/аспирин) — Д (K₂Cr₂O₇); 2 (салициловая/бензойная) — В (FeCl₃).', answer_status = 'known'
 WHERE id = 'b150c3d5-082a-41ce-92d3-865a52a9ab70' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (лактид) — А (α-гидроксикислота); 2 (лактон) — В (γ-гидроксикислота).', answer_status = 'known'
 WHERE id = '2e59b801-805b-4dea-9d00-4dc3682c2450' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (лактид) — В (циклический сложный эфир); 2 (лактам) — А (циклический амид).', answer_status = 'known'
 WHERE id = 'ef941ea8-2e46-463d-9294-e4be5962688d' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (лактон) — В (циклический сложный эфир); 2 (дикетопиперазин) — А (циклический амид).', answer_status = 'known'
 WHERE id = '39c3e840-9aa3-4b29-9324-866bfbead8a3' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (щавелевая) — Б (оксалат); 2 (молочная) — Д (лактат).', answer_status = 'known'
 WHERE id = '3874ce94-05b5-4f26-89c0-36964cc21599' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (пировиноградная) — Г (пируват); 2 (яблочная) — Б (малат).', answer_status = 'known'
 WHERE id = 'd0a9bf62-4b9b-4637-8aba-f49cf6a1c360' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'pH > 7 (щелочная среда).', answer_status = 'known'
 WHERE id = 'c6b6d178-c937-422c-8ea3-2c28cb9cb874' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'pH < 7 (кислая среда).', answer_status = 'known'
 WHERE id = '90951760-fa17-409f-8009-4958c9f9ac1e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (альдогексоза) — А (глюкоза); 2 (альдопентоза) — В (рибоза).', answer_status = 'known'
 WHERE id = '51765ea2-9335-4a65-8687-efa0204c2641' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (кетогексоза) — Б (фруктоза); 2 (альдопентоза) — В (дезоксирибоза).', answer_status = 'known'
 WHERE id = '844aa45c-ddbd-4d34-90f4-c67934802b33' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (альдогексоза) — В (галактоза); 2 (кетопентоза) — Г (ксилулоза).', answer_status = 'known'
 WHERE id = '2d64ec25-c8bb-457d-b07a-de38940b3e81' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (пиррол) — А (азол); 2 (пиразол) — Г (1,2-диазол).', answer_status = 'known'
 WHERE id = '7dad994b-7a51-49bb-92a7-c7570540056d' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (тиофен) — В (тиол); 2 (имидазол) — Д (1,3-диазол).', answer_status = 'known'
 WHERE id = '46a06f67-8bec-4507-871e-e97ee5050f4f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (пиразол) — Г (1,2-диазол); 2 (фуран) — Б (оксол).', answer_status = 'known'
 WHERE id = 'b8fc5e69-6003-4833-a015-61115e064df8' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2 (пиррол) < 1 (пиридин) < 3 (пирролидин).', answer_status = 'known'
 WHERE id = '6b9f3c1c-0675-4992-aef7-0cb57671a2b5' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2 (пиррол) < 1 (пиридин) < 3 (пиперидин).', answer_status = 'known'
 WHERE id = 'f283bb7c-d22b-4fc7-a2c8-23a65b9e03a9' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2 (пиррол) < 3 (пиридин) < 1 (диметиламин).', answer_status = 'known'
 WHERE id = 'c8dcc1b4-3e96-463d-a999-d63a7c99f086' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'фуран', answer_status = 'known'
 WHERE id = '24dd25df-e420-4230-a16e-091f40fff9e7' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'пиразол', answer_status = 'known'
 WHERE id = 'a51d420a-58d6-41ca-9a18-9672e29fb7da' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'пиридин', answer_status = 'known'
 WHERE id = 'a255a8b2-5bbd-48f1-8bc8-f3b370ae7247' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'фуран', answer_status = 'known'
 WHERE id = '97f7a902-050e-4655-9d4f-3d7398e709b0' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'фуран', answer_status = 'known'
 WHERE id = '9b5fa30f-3b19-4883-b8b1-dbd74dc8f87f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'имидазол', answer_status = 'known'
 WHERE id = 'c5ca429d-70ee-4a67-b787-bb600c94e700' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (основные) — Б (H₂SO₄); 2 (нуклеофильные) — Г (NaNH₂).', answer_status = 'known'
 WHERE id = '6bab37df-118b-4386-a923-3fb985b81c8c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (основные) — Д (HCl); 2 (нуклеофильные) — Г (NaNH₂).', answer_status = 'known'
 WHERE id = 'bbdb7f63-78ce-4f49-a674-f9b4b6b0282a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (пикриновая кислота) — Б (хинуклидиновый азот); 2 (олеум) — В (бензольное кольцо).', answer_status = 'known'
 WHERE id = '27f0b0ee-4597-4dbf-955c-b82f91a0a8e0' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (папаверин/хинин) — Б (таллейохинная проба); 2 (кодеин/морфин) — А (FeCl₃).', answer_status = 'known'
 WHERE id = '001e7668-e187-4f5f-b3f4-c6a9cd8bf7ff' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (кофеин) — Д (мурексидная проба); 2 (хинин) — Б (таллейохинная проба).', answer_status = 'known'
 WHERE id = 'f4d09f94-b465-4783-8982-87467f4a949c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Пиран (α-пирон).', answer_status = 'known'
 WHERE id = '31fa1a62-0ab6-42ce-99b9-8a250594d8c8' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'алкалоиды ксантина', answer_status = 'known'
 WHERE id = 'ae7126a6-c7bf-4965-ad49-954cbf070a0f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'хинин', answer_status = 'known'
 WHERE id = '726bdf2a-5e0c-4ec8-acbf-2df07ae67381' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'кофеин', answer_status = 'known'
 WHERE id = 'a70d7b5e-af5f-4f9b-b8c3-b0fc5b1a8b9a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'высшие карбоновые кислоты и глицерин', answer_status = 'known'
 WHERE id = '33fbf4ab-b8f2-45db-bf1f-0f2dbf4d3966' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'щелочного гидролиза', answer_status = 'known'
 WHERE id = '49c194db-47af-4369-a7b1-46f886984951' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'гидрогенизация', answer_status = 'known'
 WHERE id = 'd5d2f719-1270-4076-b5e2-0f29ce915dfe' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (стеролы) — В (холестан); 2 (кортикостероиды) — Д (прегнан).', answer_status = 'known'
 WHERE id = '4d91ff89-cfac-434e-833f-efae7705bcba' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (агликоны сердечных гликозидов) — Б (карденолид); 2 (андрогены) — А (андростан).', answer_status = 'known'
 WHERE id = '71f4f4a5-688a-436c-9952-09d57bd0c1a9' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (желчные кислоты) — В (холестан); 2 (эстрогены) — Г (эстран).', answer_status = 'known'
 WHERE id = 'bd204f0b-f2ce-4656-b14d-99fbcda47652' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (циклический монотерпен) — А (камфора); 2 (дитерпен) — Д (ретинол).', answer_status = 'known'
 WHERE id = 'ded2897f-383c-48fe-aff1-2a8a1bd2d6dd' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (алифатический монотерпен) — Б (гераниол); 2 (тритерпен) — В (сквален).', answer_status = 'known'
 WHERE id = '1d9aa461-f325-4a6b-bdbb-87e279697410' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (циклический монотерпен) — А (пинен); 2 (тетратерпен) — Г (каротин).', answer_status = 'known'
 WHERE id = '61e5a9ac-4cbb-42f1-9016-982339c2d3f9' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (молочная) — А (лактаты); 2 (винная) — Б (тартраты).', answer_status = 'known'
 WHERE id = 'dbb1a1f7-61c9-40f2-aabf-f6f3a8a3f6c7' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (яблочная) — Д (малаты); 2 (салициловая) — В (салицилаты).', answer_status = 'known'
 WHERE id = '037cf28b-b8c8-496c-8728-4ca19a886e0e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (пировиноградная) — Г (пируваты); 2 (винная) — Б (тартраты).', answer_status = 'known'
 WHERE id = '18ea5e9a-b672-494f-9139-60ecd5f5bace' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (кислотное расщепление) — Г (пропановая кислота); 2 (кетонное) — А (бутанон).', answer_status = 'known'
 WHERE id = '8fec4b69-a7c5-408a-acd0-2e52403f6d26' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (кислотное) — Д (изомасляная кислота); 2 (кетонное) — В (3-метилбутанон-2).', answer_status = 'known'
 WHERE id = '3d010417-3c9f-43c8-923b-0bd1511638c1' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (кислотное) — В (уксусная кислота); 2 (кетонное) — Б (ацетон).', answer_status = 'known'
 WHERE id = '7038088d-1225-4480-bef7-8adc1fc5f6bd' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '–COOH и NH₂–', answer_status = 'known'
 WHERE id = 'c457ca4f-bf42-4338-b6d1-91cf72d7ea78' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'сложные эфиры', answer_status = 'known'
 WHERE id = 'ffd5cdd2-8c0e-4f60-a490-a26725e2834a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'сложные эфиры', answer_status = 'known'
 WHERE id = '1a16e664-8883-4b60-bff2-6d4e07a0d5f5' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (эстрадиол/холестерин) — Б (FeCl₃, фенольный OH); 2 (холевая кислота/холан) — Г (NaHCO₃, COOH).', answer_status = 'known'
 WHERE id = '2474fed1-e1a3-4080-a782-4134c5408517' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (эстрадиол/витамин D₂) — В (Br₂, двойная связь); 2 (холевая кислота/прогестерон) — А (K₂Cr₂O₇).', answer_status = 'known'
 WHERE id = '37e1aee3-4ee0-4368-a7c9-f80b2cd4a407' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (холестерин/холестан) — Б (бромная вода); 2 (эстрон/гидрокортизон) — В (гидразин).', answer_status = 'known'
 WHERE id = '2cf042d8-010d-4f94-8778-caea30c1e290' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'A/B — цис, B/C, C/D — транс', answer_status = 'known'
 WHERE id = '67706891-2b38-41c4-a888-28f18826d6ea' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'A/B — цис, B/C, C/D — транс', answer_status = 'known'
 WHERE id = '7e4794fe-6e5a-49f1-9268-120600322a12' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'A/B, B/C, C/D — транс', answer_status = 'known'
 WHERE id = 'd57b4bb8-1863-4ae7-aaeb-bf5f5236bcef' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (pH < 7) — Г (CH₃OH + CH₃COOH); 2 (pH > 7) — Д (CH₃OH + CH₃COONa).', answer_status = 'known'
 WHERE id = '2e750ca2-7fae-4ca9-bc4e-070f12f9d033' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (pH < 7) — А (HCOOH + CH₃OH); 2 (pH > 7) — Д (CH₃OH + HCOONa).', answer_status = 'known'
 WHERE id = '58d51672-299e-41ac-9874-5c84b04aa1a4' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1 (pH < 7) — В (C₆H₅OH + CH₃COOH); 2 (pH > 7) — А (C₆H₅OH + CH₃COONa).', answer_status = 'known'
 WHERE id = '7028f816-a995-494c-89ce-b7ac6706d803' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'гидразид изоникотиновой кислоты', answer_status = 'known'
 WHERE id = '8d18a568-938c-463a-90be-a7e93dd8e653' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'амид никотиновой кислоты', answer_status = 'known'
 WHERE id = 'b9c0f39d-5f8d-465e-8666-934b714370a2' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'изоникотиновая', answer_status = 'known'
 WHERE id = 'f3285535-b5cf-44a9-bc0d-810826586c6d' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'тропан', answer_status = 'known'
 WHERE id = '06d40a84-b717-4c98-b81e-f4d8598e7b50' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'имидазол и пиримидин', answer_status = 'known'
 WHERE id = 'a99df76b-f9c5-41cb-b1a4-e31287fd40c5' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'пиррол', answer_status = 'known'
 WHERE id = '9076b6f9-cfe7-4732-908c-3d72bb72c5cd' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'урацил', answer_status = 'known'
 WHERE id = '635a94fd-1ba7-4db7-8634-ea57ebda0a81' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'сложноэфирная', answer_status = 'known'
 WHERE id = '775cc849-0425-4f17-8806-58f7a0d8050e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'уридин', answer_status = 'known'
 WHERE id = '7f86a448-5749-4992-a15d-2cc49c1217fd' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Уотсон и Крик', answer_status = 'known'
 WHERE id = 'b6e359c3-76a0-4690-83e4-75114e904ebd' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Бутенандт.', answer_status = 'known'
 WHERE id = '96af58a6-c83a-4d61-bc09-a9d6222bf561' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'амино-иминная', answer_status = 'known'
 WHERE id = 'a852c452-501f-485c-972d-d089d7134a75' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'сложноэфирная', answer_status = 'known'
 WHERE id = 'a1dff6ad-bc0b-4aaa-bbbe-8766b3f74f6e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'ксантин', answer_status = 'known'
 WHERE id = 'aba0d26a-3d4d-4198-95a3-479c2101440c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'амино-иминная', answer_status = 'known'
 WHERE id = '7873a0d2-7622-4460-9fa1-138755b320bc' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'тимидин', answer_status = 'known'
 WHERE id = '2c793e31-1274-4a61-8cae-9917ce20bf28' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'гипоксантин', answer_status = 'known'
 WHERE id = '7790cb00-3b32-4c62-b23f-89ad950daeb1' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Амино-иминная таутомерия.', answer_status = 'known'
 WHERE id = 'd1e73227-bfc2-4de9-8da7-fbd39831d473' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'ИК-', answer_status = 'known'
 WHERE id = 'e69b42a3-00f5-5e5a-838f-7ac331fd3f96' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Масс-спектрометрия', answer_status = 'known'
 WHERE id = '8fdbb7ee-00a5-51f4-8113-a4492ca10f02' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'ИК-', answer_status = 'known'
 WHERE id = '93936fff-0cb9-598a-bfd5-09bb26e7a244' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'пиразол', answer_status = 'known'
 WHERE id = '3f094fdb-c27e-5a6f-b713-85f723ad148e' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Имидазол', answer_status = 'known'
 WHERE id = '2ac5f661-3123-5fef-9bd3-f77784cb3f42' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Белый осадок 2,4,6-триброманилина.', answer_status = 'known'
 WHERE id = '10910048-db64-5a83-ab85-8f0e3f7219b3' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Неприятный запах изонитрила (карбиламиновая проба).', answer_status = 'known'
 WHERE id = 'baae58da-8ffd-5be2-a6c4-f89b5ce4499f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Скошенная (гош) конформация: группы HOCH₂, NH₂ и H повёрнуты на 60° друг относительно друга; две связи C–X антиперипланарны.', answer_status = 'known'
 WHERE id = '1bcbbbbc-66b2-44bd-a8d0-4e4aeba6cdd1' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Заслонённая конформация бутана: CH₃-группы совмещены (0°), максимальное отталкивание.', answer_status = 'known'
 WHERE id = '52f4e304-fd47-4479-b715-b19db7a618da' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'Z-1,2-дибром-1-иодэтен: I при C1 и Br при C2 расположены по одну сторону.', answer_status = 'known'
 WHERE id = 'edc532c9-8c9b-409e-8145-97479a9ec117' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '[СТРУКТУРА: C=C; слева: Br (верх), I (низ); справа: Br (верх), H (низ)]', answer_status = 'known'
 WHERE id = '86d59cac-4d69-46dc-bc17-44c6a6ae4fb9' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '1', answer_status = 'known'
 WHERE id = 'a5495d4f-16b6-4fe2-9beb-c18b4b2a714a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '4', answer_status = 'known'
 WHERE id = '4fa91f05-5ea8-4dda-a23a-46810c8236f1' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'ванна (лодка)', answer_status = 'known'
 WHERE id = '07ac5a7a-eff5-4482-98d8-ee55a30ee536' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'кресло, CH3-группа в экваториальном положении', answer_status = 'known'
 WHERE id = '5d83327c-a3b7-4162-b4b0-326cdba66115' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2', answer_status = 'known'
 WHERE id = '441dbaae-c83e-40d2-88ef-d4e738826651' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '3', answer_status = 'known'
 WHERE id = 'fe41f6fa-cdde-46c9-8c87-46edd5843b31' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '4', answer_status = 'known'
 WHERE id = '8b8d97df-941e-454b-ad38-6aa3ee8a6dba' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '2', answer_status = 'known'
 WHERE id = '4d7557b8-2238-4a7e-bc74-0393491af549' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '3', answer_status = 'known'
 WHERE id = 'a003f082-d32b-4ef1-84f3-b0e1fa56f49f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'кресло, CH3-группа в экваториальном положении', answer_status = 'known'
 WHERE id = '644a1f5f-f4ce-44ad-b74d-7cc6a7af6118' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '4', answer_status = 'known'
 WHERE id = '4594428f-3fcd-4138-9acf-5ec7b97280dd' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'C₆H₅COCl+CH₃NH₂→', answer_status = 'known'
 WHERE id = 'e92642c9-6b1e-4283-b8a5-4e5674d0c81c' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = '3, 4, 5', answer_status = 'known'
 WHERE id = 'e56b55c4-3792-483d-999c-e417d32e2497' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

UPDATE public.questions SET answer = 'йодоформ', answer_status = 'known'
 WHERE id = 'adab3ec0-6c25-43f0-bbda-5ce42651982f' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- контроль (только чтение):
-- SELECT count(*) FILTER (WHERE btrim(coalesce(answer,'')) = '') AS still_empty,
--        count(*) AS total
--   FROM public.questions
--  WHERE subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc';

rollback;
