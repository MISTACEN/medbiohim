# Q-PHYSIO-MISSING — разбор 19 вопросов физиологии без эталона (23.12.2026, wave 33 / pack-290)

## Счётчики

| Показатель | Значение |
|---|---|
| Выборка `subject_id='6957e370-…28a9'`, `answer_status='missing'` из questions-empty.json | **19** |
| Принято эталонов (ratio ≥ 0.62, дословное совпадение) | **0** |
| candidate-lecture (тема покрыта лекцией в репо) | **16** |
| Отклонено (ложные совпадения ≥ 0.62-порога по качеству, т.е. спорные кандидаты) | **0** |
| Нет источника (mcq-двусоставные / расширенный long_answer) | **3** |

Фактическая разбивка выборки (сверена с брифом): типы — theory 8, open 8, mcq 2, long_answer 1; `is_published=true` — 1 (d3983281); все 19 `source='manual'`, `provenance_source=NULL`, `source_item_id=NULL`. Совпадает с брифом.

## Характер выборки

16 из 19 вопросов — «титульные» (текст = название темы лекции), по 2 дубля (open + theory) на 8 тем; это импорт из плана/билета, а не из банка MCQ. Дословных пар в `questions-all.json` / `exam-all.json` / `index-file-pairs.json` нет: лучший ratio при точном алгоритме (`difflib.SequenceMatcher(autojunk=False)` после Дайс-предфильтра 4-грамм ≥ 0.30, топ-30) — 0.73, но это ложное совпадение с другим вопросом («При увеличении потенциала покоя амплитуда потенциала действия»), а не эталон. Поэтому **принятых 0** — догадки не сочинялись.

## Таблица вердиктов (все 19)

| id | type | pub | текст (начало) | ratio топ-кандидата | вердикт | источник (file:line) |
|---|---|---|---|---|---|---|
| 02a70534 | theory | false | Физиология сердца. Сердечный цикл. Проводящая система сердца. | нет (0) | candidate-lecture | seeds/content/physiology/serdce-sosudistaya.json:4 (subtitle «Сердечный цикл…»); digests/serdce-sosudistaya.json:50 «Понятие "сердечный цикл"…» |
| 0a8f7a45 | mcq | false | Вставьте пропущенные слова: 10. Введение атропина будет……..потоотделение… | 0.27 | нет источника | — |
| 103d64e0 | open | false | Возбудимые ткани. Потенциал покоя и потенциал действия. | 0.73 (ложное) | candidate-lecture | seeds/content/physiology/vozbudimye-sistemy.json:159; digests/vozbudimye-sistemy.json:381; attestations/kr-1.json:86 |
| 197b7b8c | open | false | Строение и свойства биологических мембран. Транспорт веществ… | 0.46 | candidate-lecture | seeds/content/physiology/vozbudimye-sistemy.json (раздел мембран); exam-all: «Биологические мембраны, их строение…» (конспект, r=0.33) |
| 1e64acff | open | false | Пищеварение. Функции ЖКТ. Регуляция пищеварения. | 0.56 | candidate-lecture | seeds/content/physiology/pishchevarenie-obmen.json («Основные принципы регуляции процессов пищеварения», r=0.56) |
| 249a4d99 | theory | false | Гомеостаз. Нервная и гуморальная регуляция функций организма. | 0.61 (ложное) | candidate-lecture | seeds/content/physiology/exam-questions-2026-12-04.json:26; digests/vozbudimye-sistemy.json:25 |
| 4b9fda59 | open | false | Предмет и задачи физиологии. Методы физиологических исследований. | 0.55 | candidate-lecture | seeds/content/physiology/vozbudimye-sistemy.json:39; attestations/kr-1.json:25 (ответ «Физиология изучает функции…») |
| 8d6a590c | theory | false | Строение и свойства биологических мембран. Транспорт веществ… | 0.46 | candidate-lecture | seeds/content/physiology/vozbudimye-sistemy.json (раздел мембран) |
| a0f74645 | open | false | Дыхательная система. Механизм вдоха и выдоха. Газообмен. | 0.53 | candidate-lecture | seeds/content/physiology/dyhanie-vydelenie.json:4; «Механизм и биомеханика вдоха и выдоха» (r=0.51) |
| a362451e | open | false | Гомеостаз. Нервная и гуморальная регуляция функций организма. | 0.61 (ложное) | candidate-lecture | как 249a4d99 |
| b219bb84 | open | false | Физиология сердца. Сердечный цикл. Проводящая система сердца. | нет (0) | candidate-lecture | serdce-sosudistaya.json:4; digests/serdce-sosudistaya.json:50 |
| b2db5ee6 | mcq | false | Количество белка животного происхождения в пище должно составлять не менее: | нет (0) | нет источника | — |
| b5223659 | theory | false | Дыхательная система. Механизм вдоха и выдоха. Газообмен. | 0.53 | candidate-lecture | dyhanie-vydelenie.json:4; digests/dyhanie-vydelenie.json:45 |
| c3ea6040 | theory | false | Пищеварение. Функции ЖКТ. Регуляция пищеварения. | 0.56 | candidate-lecture | pishchevarenie-obmen.json |
| c4801b80 | theory | false | Возбудимые ткани. Потенциал покоя и потенциал действия. | 0.73 (ложное) | candidate-lecture | vozbudimye-sistemy.json:159; digests/vozbudimye-sistemy.json:381 |
| d3983281 | long_answer | **true** | Опишите механизм секреции соляной кислоты обкладочными клетками желудка… | нет (0) | candidate-lecture (частично) | pishchevarenie-obmen.json:499 (роль соляной кислоты), digests/pishchevarenie-obmen.json:477 (обкладочные клетки); полного механизма (H+/HCO3−, «щелочная волна») в источниках нет |
| e0376c04 | theory | false | Предмет и задачи физиологии. Методы физиологических исследований. | 0.54 | candidate-lecture | vozbudimye-sistemy.json:39; attestations/kr-1.json:25 |
| ec015d08 | open | false | Системы крови. Функции и состав крови. | 0.62 (ложное — «Роль гормонов эпифиза…» / «Кровь как система, функции крови» r=0.62) | candidate-lecture | krov-endokrin.json:35 «Кровь как внутренняя среда организма, состав крови»; attestations/kr-3.json:23 |
| f411aa21 | theory | false | Системы крови. Функции и состав крови. | 0.62 (ложное) | candidate-lecture | krov-endokrin.json:35; kr-3.json:23 |

## Что дал каждый источник

- **questions-all.json / exam-all.json (join по тексту)**: точных пар 0; лучшие совпадения — тематические (r ≤ 0.62, все ложные). Парная физиология не содержит ни одной из 8 тем под таким названием.
- **index-file-pairs.json (4404 пар)**: ни одного совпадения выше предфильтра по этим 19.
- **seeds/content/physiology/**: главный источник класса candidate-lecture — все 8 тем присутствуют как лекции/подзаголовки/аттестационные вопросы (vozbudimye-sistemy, serdce-sosudistaya, dyhanie-vydelenie, pishchevarenie-obmen, krov-endokrin, exam-questions-2026-12-04, attestations/kr-1/kr-3/kr-4).
- **docs/physiology-digests, docs/physiology-explanations**: подтверждают покрытие тем (digests/*.json).

## Остаток и почему

Осталось без эталона **19/19**: 16 — темы лекций (ответ = пересказ лекции; для записи в `questions.answer` нужна склейка/переработка текста лекции, а не дословный перенос — это отдельная работа по классу candidate-lecture), 3 (0a8f7a45, b2db5ee6, d3983281-partial) — нет дословного или достаточного источника в репо. Честный 0 вместо догадки.

**SQL**: `database/migrations/20261223draft_question_answers_physio.sql` создан пустым (шапка + `begin; rollback;`), UPDATE 0 — применяться не должен и не применялся.
