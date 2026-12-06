-- Тест по физиологии крови: восстановление верных вариантов ответа (06.12.2026).
--
-- Что было не так: поле `answer` уже содержало правильный номер («Верный ответ: 2) 0,8-1»),
-- но флаг `correct` в `options` стоял на другом варианте — сайт засчитывал не тот ответ.
-- Эталоны кафедры (263 ответа) совпали с текстом `answer` во всех 16 случаях,
-- поэтому флаги приведены к нему, а не к индексам бумажного бланка.
-- У №231–233 дополнительно восстановлены подписи вариантов, потерянные при распознавании
-- (αβ, «только α», «только β»).
--
-- Миграция идемпотентна: правит только перечисленные id и только `options`.

-- №90: % эритроцитов, которые обновляются каждые сутки:
update public.questions set options = '[{"label": "0,5", "correct": false}, {"label": "0,8-1", "correct": true}, {"label": "2-3", "correct": false}, {"label": "3,8-4", "correct": false}, {"label": "4,5-5", "correct": false}]'::jsonb where id = '9a9e62a9-ec08-48b6-b7cb-f6816a1ce3f5';

-- №91: % ретикулоцитов от общего числа эритроцитов в норме:
update public.questions set options = '[{"label": "0,2-1,2", "correct": true}, {"label": "1,5-1,7", "correct": false}, {"label": "2,1-3,1", "correct": false}, {"label": "2,8-3,5", "correct": false}, {"label": "3,5-4,1", "correct": false}]'::jsonb where id = '6d12a376-79f6-43be-befd-9d6ffb45da6a';

-- №101: Показатель относительного насыщения эритроцитов гемоглобином – это:
update public.questions set options = '[{"label": "цветовой", "correct": true}, {"label": "гематокрит", "correct": false}, {"label": "СОЭ", "correct": false}, {"label": "Сали", "correct": false}, {"label": "количество гемоглобина", "correct": false}]'::jsonb where id = '4a6f0566-c342-48a7-8585-c4e7bb2b387e';

-- №124: Процентное содержание базофилов в крови здорового человека:
update public.questions set options = '[{"label": "0-1", "correct": true}, {"label": "0,5-5", "correct": false}, {"label": "3-11", "correct": false}, {"label": "19-37", "correct": false}, {"label": "47-72", "correct": false}]'::jsonb where id = '7bedd0f9-3ac9-4c27-8afa-2971e6e636e3';

-- №199: Кровяная протромбиназа – ферментативный комплекс, состоящий из активны
update public.questions set options = '[{"label": "YII", "correct": false}, {"label": "Х", "correct": true}, {"label": "YIII", "correct": false}, {"label": "Y", "correct": true}, {"label": "тромбоцитарного тромбопластина", "correct": true}]'::jsonb where id = 'b6c04ecb-b3e4-485e-9306-d66ece58f65f';

-- №209: Расщепление фибрина осуществляет фермент _____.
update public.questions set options = '[{"label": "плазмин", "correct": true}, {"label": "тромбин", "correct": false}, {"label": "гепарин", "correct": false}, {"label": "протромбиназа", "correct": false}, {"label": "фибринстабилизирующий фактор", "correct": false}]'::jsonb where id = '404e1b88-85d1-4a3a-96b8-cfee8782ec6e';

-- №228: Аглютиногены II группы крови:
update public.questions set options = '[{"label": "АВ", "correct": false}, {"label": "(", "correct": false}, {"label": "А", "correct": true}, {"label": "В", "correct": false}, {"label": "отсутствуют", "correct": false}]'::jsonb where id = '7c3b590a-a385-4c3a-bd3a-4f0015de83e9';

-- №229: Аглютиногены III группы крови:
update public.questions set options = '[{"label": "АВ", "correct": false}, {"label": "(", "correct": false}, {"label": "А", "correct": false}, {"label": "В", "correct": true}, {"label": "отсутствуют", "correct": false}]'::jsonb where id = '93e3301a-9046-44d7-ad41-c4e13c5f4a47';

-- №230: Аглютиногены IУ группы крови:
update public.questions set options = '[{"label": "АВ", "correct": true}, {"label": "((", "correct": false}, {"label": "А", "correct": false}, {"label": "В", "correct": false}, {"label": "отсутствуют", "correct": false}]'::jsonb where id = '64049dbe-d313-423b-a39d-2fb7694369ed';

-- №231: В крови I группы агглютинины:
update public.questions set options = '[{"label": "АВ", "correct": false}, {"label": "αβ", "correct": true}, {"label": "только α", "correct": false}, {"label": "только β", "correct": false}, {"label": "отсутствуют", "correct": false}]'::jsonb where id = '2efeb6c1-d540-4086-b2be-38c53486aab7';

-- №232: В крови II группы агглютинины:
update public.questions set options = '[{"label": "АВ", "correct": false}, {"label": "αβ", "correct": false}, {"label": "только α", "correct": false}, {"label": "только β", "correct": true}, {"label": "отсутствуют", "correct": false}]'::jsonb where id = 'f62f5b86-5c9b-48d4-b35f-54a2f63b49b8';

-- №233: В крови III группы агглютинины:
update public.questions set options = '[{"label": "АВ", "correct": false}, {"label": "αβ", "correct": false}, {"label": "только α", "correct": true}, {"label": "только β", "correct": false}, {"label": "отсутствуют", "correct": false}]'::jsonb where id = 'cace5523-dd83-4a51-81be-915bdc2b802b';

-- №240: При отсутствии агглютинации эритроцитов во всех 4-х гемаглютинирующих 
update public.questions set options = '[{"label": "II", "correct": false}, {"label": "I", "correct": true}, {"label": "III", "correct": false}, {"label": "IY", "correct": false}]'::jsonb where id = 'f1313b93-7399-46c7-b0d2-37cfb38fff0a';

-- №248: При определении групп крови агглютинация эритроцитов всегда отсутствуе
update public.questions set options = '[{"label": "II", "correct": false}, {"label": "I", "correct": false}, {"label": "III", "correct": false}, {"label": "IY", "correct": true}]'::jsonb where id = '5d6792c1-2d9c-4df7-85d4-8ae9ddb343d3';

-- №254: Человеку с IУ группой крови можно перелить более 500 мл крови группы:
update public.questions set options = '[{"label": "II", "correct": false}, {"label": "I", "correct": false}, {"label": "III", "correct": false}, {"label": "IY", "correct": true}, {"label": "любой", "correct": false}]'::jsonb where id = '856c6cf5-aa03-47ae-82ac-fd794940123a';

-- №261: При переливании эритроцитарной массы резус–отрицательного донора резус
update public.questions set options = '[{"label": "отсутствует", "correct": true}, {"label": "может быть при переливании большого количества эритромассы", "correct": false}, {"label": "может быть, если реципиент женщина с несколькими беременностями в анамнезе", "correct": false}, {"label": "может быть, если донор - женщина с несколькими беременностями в анамнезе", "correct": false}]'::jsonb where id = '0b6c2ed1-dfbf-4de5-a972-0cb2494bf49b';
