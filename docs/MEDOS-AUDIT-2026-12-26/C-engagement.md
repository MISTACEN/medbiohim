# C. Вовлечённость студента и обязательные состояния UI — read-only аудит

**Объект:** `C:\Users\MISTACEN\Documents\deepseek-harness\default-workspace\medbiohim-main`, ветка main, HEAD на входе ~`c4dcaa56`.
**Режим:** только чтение кода. git/npm/миграции/прод-запросы не запускались; создан только этот файл.
**Требования:** Том VI §2 (стр. 35–51), §5.1–5.4 (165–243), §26 (1101–1131), §31 (1309–1333); Том VII §29 (1704–1740); `docs/MEDOS-REMEDIATION-PLAN-2026-12-25.md` §7 (279–301); «Конспект непрочитанного… (26.12.2026)», разд. B (107–147), D (190–261).
**Уточнение по §5.2:** порядок 10 блоков Главной пронумерован в Конспекте (стр. 114) и Томе V §34.3 (стр. 1827–1847); в Томе VI §5.2–5.3 (стр. 181–225) заданы состав карточки «Следующий шаг» и перечень остальных блоков без порядка.

## 1. Главная «Сегодня»: блоки, порядок, рекомендация

| Пункт (порядок Конспекта §D/Том V §34.3) | Том VI/VII | Статус | Доказательство file:line | Разрыв |
|---|---|---|---|---|
| 1. Шапка «Сегодня» | VI §5.1 | ЧАСТИЧНО | `src/app/page.tsx:64`; `src/components/home/HomeHero.tsx:39-121` | Нет даты и индикатора нагрузки дня; синхронизация только в TopBar (`src/components/layout/TopBar.tsx:99`), офлайн-данные в шапке не показаны; «Продолжить» вынесено отдельно ниже, а не в шапку |
| 2. Ближайшее событие | VI §5.3 | ЧАСТИЧНО | `src/components/home/TodaySummary.tsx:249-457`; `src/lib/home-layout.ts:99` | Виджет `today` показывает пары/аттестации дня или завтра; при пустом дне — только текст (`TodaySummary.tsx:272-275`); ближайший дедлайн/экзамен отдельно не выведен |
| 3. Следующий полезный шаг | VI §5.2 | ЧАСТИЧНО | `src/components/home/NextStepCard.tsx:35-128`; `src/lib/api/next-step.ts:11-13`; `workers/api/src/routes/me-next-step.ts:50-281` | Есть одна кнопка и серверный выбор, но нет «почему мне это предложено?», оценки времени, отложить/заменить (детали ниже) |
| 4. Продолжить | VI §5.1 | ЧАСТИЧНО | В шапке нет; `src/components/tests/hub/ContinueCard.tsx:28-75`; `src/app/page.tsx:66-69` | Продолжается только незавершённая попытка теста; последняя лекция, тема или колода SRS не продолжаются; ошибки API молча скрывают карточку (`ContinueCard.tsx:36`) |
| 5. Мои предметы | VI §5.3 | ЕСТЬ | `src/components/home/HomeWidgets.tsx:109-176`; `src/lib/home-layout.ts:106` | В дефолтной раскладке блок на 8-м месте (после тестов, химии, вопроса дня, заданий), а не 5-м |
| 6. Повторить сегодня | VII §29, MEDOS §7 | НЕТ | `src/components/study/SrsDueCard.tsx:13-49`; `src/app/study/page.tsx:123` | Очередь SRS («Карточки к повторению») есть только на `/study`; в Главной и в `DEFAULT_LAYOUT` её нет |
| 7. Слабые места | VI §5.3 | НЕТ на Главной | `src/components/study/WeakTopics.tsx:11-51`; `src/app/study/page.tsx:122`; `workers/api/src/routes/me-next-step.ts:241-255` | Список слабых тем есть только на `/study` (и в `/progress`); на Главной — только текст марафона в `NextStepCard` при ≥5 провалах |
| 8. Задачи и дедлайны | VI §5.3 | ЧАСТИЧНО | `src/components/home/HomeWidgets.tsx:178-205,228-246`; `src/components/home/TodaySummary.tsx:376-408`; `src/lib/home-layout.ts:105` | Есть `homeworkList` (до 6 строк) и ДЗ в карточках занятий; единого блока «дедлайны» с сортировкой по сроку нет |
| 9. Недавние материалы | VI §5.3 | НЕТ по умолчанию | `src/components/home/HomeLauncherWidgets.tsx:22-51`; `src/lib/home-layout.ts:24-28,98-109` | Виджет `recent` реализован, но не входит в `DEFAULT_LAYOUT` — виден только после ручного «Настроить» |
| 10. Быстрые действия | VI §5.3, V §34.3 | ЕСТЬ | `src/components/home/QuickActionsWidget.tsx:7-42`; `src/lib/home-layout.ts:100` | 5 ссылок; в дефолте стоит 2-м блоком, а не последним; микро-сессии и SRS в него не входят |
| Фактический порядок | Конспект §B (стр. 114) | НЕ СОВПАДАЕТ | `src/app/page.tsx:62-94`; `src/lib/home-layout.ts:98-109` | Факт: шапка → `HomeStateBanner` → Hero → ContinueCard → NextStepCard → ссылки → today → quickActions → academic → tests → chemistry → questionOfDay → homeworkList → subjects → announcements → debts. Нет 4 из 10 блоков; `recent` и `platformState` не в дефолте (13 id, 10 в дефолте) |

### 1.1. Карточка «Следующий шаг» против Тома VI §5.2

| Пункт | Том VI | Статус | Доказательство file:line | Разрыв |
|---|---|---|---|---|
| «Почему это предложено» | §5.2 | ЧАСТИЧНО | `NextStepCard.tsx:75-83`; `me-next-step.ts:14-17,241-275` | Объяснение есть только шаблонным текстом по `kind` («вы ошибались в N заданиях», «самая крупная тема»); нет данных, почему выбрана эта тема/предмет |
| Действие «почему мне это предложено?» | §5.2 | НЕТ | `NextStepCard.tsx:85-127` | Нет раскрытия/панели с источником рекомендации |
| Оценка времени | §5.2 | НЕТ | `NextStepCard.tsx:8-17` | В типе и ответе API нет оценки длительности; показывается только число вопросов (`question_count`) |
| Связь с предметом/экзаменом | §5.2 | ЧАСТИЧНО | `NextStepCard.tsx:70-83` | Названия предмета/темы в подписи, но нет ссылки на предмет и привязки к ближайшему экзамену/аттестации |
| Кнопка «начать» | §5.2 | ЕСТЬ | `NextStepCard.tsx:117-125` | Одна CTA по готовому `action_url`; нормально |
| «Отложить» / «заменить» | §5.2 | НЕТ | `NextStepCard.tsx:8-17`; поиск `snooze`, `postpone`, `отложить` по `src/` — 0 совпадений | Нет ни полей API, ни UI, ни хранилища; альтернативную рекомендацию выбрать нельзя |
| Не показывать без объяснения | §5.2 | ЧАСТИЧНО | `NextStepCard.tsx:66` | При ошибке карточка исчезает (`return null`), то есть ошибка выглядит как отсутствие рекомендации |

## 2. Цикл вовлечённости: что есть в коде

| Пункт | Том VI/VII/MEDOS | Статус | Доказательство file:line | Разрыв |
|---|---|---|---|---|
| Next best action | VI §2, §5.2; MEDOS §7 | ЕСТЬ | `workers/api/src/routes/me-next-step.ts:50-281`; `workers/api/src/index.ts:239`; `src/components/home/NextStepCard.tsx:35-128`; `src/components/today/TodayMode.tsx:125-151` | Решение серверное (start/marathon/practice/done/lab), но без причины, альтернатив и откладывания; при `done` принудительно предлагает `/labs` (`me-next-step.ts:224-236`) |
| Слабые темы | VI §5.3; MEDOS §7 | ЕСТЬ вне Главной | `src/components/study/WeakTopics.tsx:11-51`; `src/components/study/ProgressPage.tsx:312-331,377-401` | На `/study` (темы <70% и долги) и `/progress` («Что подтянуть», «Радар ошибок»); на Главной нет |
| SRS из ошибок | VI §15; MEDOS §7 | ЧАСТИЧНО | `src/components/questions/TopicPractice.tsx:271-294`; `src/components/test-prep/useAttemptRunner.ts:205-214`; `src/lib/features-api.ts:163-172`; `workers/api/src/routes/srs/01-summary.ts:40-97` | Карточки создаются только по кнопке в практике или попытке теста (`question_ids`); дневник ошибок (`MistakeLog.tsx:176-183`) умеет только «Повторить всё»; автоматического SRS из ошибок нет |
| Дневная норма | VI §5.3; MEDOS §7 | ЕСТЬ, но две разные | `workers/api/src/routes/me-next-step.ts:62,74,83`; `workers/api/src/lib/study-daily.ts:17-18`; `workers/api/src/routes/study-prep/daily-goal-routes.ts:92-121`; `src/components/home/NextStepCard.tsx:96-115`; `src/components/study/DailyGoalCard.tsx:142-150` | Главная и `/today` считают норму из `users.daily_target` (дефолт 12), «Учёба» — из `user_preferences.daily_goal_questions` (дефолт 20); пользователь видит два разных «X из N» |
| XP | MEDOS §7 | ЕСТЬ | `workers/api/src/lib/study-daily.ts:20-22,169-175`; `workers/api/src/routes/study-prep/daily-goal-routes.ts:116-121`; `src/components/home/NextStepCard.tsx:110-112`; `src/components/study/DailyGoalCard.tsx:152-154` | XP за верный 10, за неверный 2; считается из ответов; отдельного экрана/истории XP нет |
| Streak (серия) | VI §31 | ЕСТЬ, 3 серии + лига | `workers/api/src/routes/me-next-step.ts:70,84-85`; `workers/api/src/lib/study-daily.ts:113-144`; `workers/api/src/routes/study-prep/micro-session-routes.ts:107-146`; `src/components/cards/SrsReview.tsx:54-87`; `src/components/study/StreakHeatmap.tsx:37-90` | Серверная серия дня, отдельная серия микро-сессий, локальная серия SRS в `localStorage`, плюс недельная лига (`LeagueCard.tsx:60-127`); значения могут расходиться |
| Микро-сессии | MEDOS §7 (5–15 мин); Конспект D (стр. 210, 250) | ЕСТЬ | `src/components/study/MinuteSessionCard.tsx:59-260`; `workers/api/src/routes/study-prep/micro-session-routes.ts:33-34,164-301`; `src/app/study/page.tsx:100-102` | Только на `/study`; размеры 3/5/10, дефолт 5; на Главной и `/today` нет; в карточке обещание «5 вопросов вместо «пройди 2 045»», но старт ведёт в общую базу `/tests?view=questions` (`MinuteSessionCard.tsx:23-25,199-204`) |
| Discovery mode | MEDOS §7 (стр. 296) | НЕТ | `docs/MEDOS-REMEDIATION-PLAN-2026-12-25.md:296`; поиск `discover`, `discovery` по `src/` — только периодическая таблица (`src/lib/elements.ts`), по `workers/api/src` — 0; ближайший аналог — `src/components/tests/RecommendedTests.tsx:39-68` | Нет конечной ленты выбора тем; «Практика: для вас» — статичный список рекомендованных тестов на `/tests`, без выбора и возврата к подготовке |
| Сводка «что делать сегодня» | Конспект B (стр. 114) | НЕТ в UI | `src/lib/study-digest.ts:168-315`; потребители — только `src/lib/__tests__/study-digest.test.ts` | Готовая функция с приоритетами и `reason` не подключена ни на Главной, ни в `/study`, ни в `/today` |
| Продолжить последнее действие | VI §5.1 | ЧАСТИЧНО | `src/components/tests/hub/ContinueCard.tsx:28-75` | Только незавершённая попытка теста; лекция/тема/карточки — нет |

## 3. Состояния UI: 14 состояний Тома VII §29

Набор §29: Initial, Loading, Success, Empty, Partial, Offline, Error, Permission denied, Stale, Unsaved, Syncing, Conflict, Processing, Cancelled. Ниже — покрытие по ключевым экранам (Е = есть, Ч = частично, Н = нет).

| Экран | Том VII | Статус (Е/Ч/Н из 14) | Доказательство file:line | Разрыв |
|---|---|---|---|---|
| Главная | §29 | 6 Е, 5 Ч, 3 Н: Е — Initial, Loading, Empty, Partial, Error, Syncing; Ч — Success, Offline, Permission, Unsaved, Processing; Н — Stale, Conflict, Cancelled | Loading: `page.tsx:22-34`; Empty: `HomeStateBanner.tsx:17-44`, `TodaySummary.tsx:272-275`; Partial/Error: `page.tsx:51-60`, `HomeLauncherWidgets.tsx:56-102`; Syncing/Unsaved: `HomeDashboard.tsx:38-44`, `useHomeDashboard.ts:223-238`; гость: `page.tsx:36-38`; Processing: `NextStepCard.tsx:55-65` | Нет отметки устаревания и офлайна на самом экране (офлайн — только глобальный `SyncIndicator`, `TopBar.tsx:99`); `Conflict` только в глобальном индикаторе; ошибки `NextStepCard`/`ContinueCard` скрывают блоки; `firstVisit` почти не срабатывает (см. §5) |
| `/tests` | §29 | 5 Е, 3 Ч, 6 Н: Е — Loading, Empty, Error, Partial, Permission; Ч — Initial, Success, Processing; Н — Offline, Stale, Unsaved, Syncing, Conflict, Cancelled | Loading/guest: `src/app/tests/page.tsx:23-50`; error: `TestsHub.tsx:353-367`; loading: `TestsHub.tsx:370-376`; empty: `TestsHub.tsx:574-593`; partial: `TestsHub.tsx:558-572` | `RecommendedTests.tsx:17-37` и `AssignedTests.tsx:78-80` при ошибке API молча дают пустой список — ошибка маскируется под пустоту; офлайна на списке нет (очередь ответов — только в попытке, `useAttemptRunner.ts:195-199`) |
| `/subjects` | §29 | 4 Е, 3 Ч, 7 Н: Е — Loading, Empty, Error, Permission; Ч — Initial, Success, Partial; Н — Offline, Stale, Unsaved, Syncing, Conflict, Processing, Cancelled | Loading: `src/app/subjects/page.tsx:28-29`; empty: `41-48`; error: `22-24`, `useCatalogPage.ts:100-106`; guest: `30-40` | Ошибка — только текст без «Повторить»; тихий откат с плана на старый список (`useCatalogPage.ts:87-103`) не помечается как partial; нет stale/offline |
| `/progress` | §29 | 5 Е, 4 Ч, 5 Н: Е — Loading, Empty, Partial, Error, Permission; Ч — Initial, Success, Stale, Syncing; Н — Offline, Unsaved, Conflict, Processing, Cancelled | session: `ProgressPage.tsx:176-196`; summary/mastery: `105-125`; loading: `259-262`; error: `230,255-257,333-335`; empty: `304-310`; freshness: `213-227` | «собрано в …» и «обновить» есть, но бейджа «устарело» и авто-обновления нет; офлайн-состояния нет |
| `/study` | §29 | 6 Е, 4 Ч, 4 Н: Е — Loading, Empty, Partial, Error, Permission, Stale; Ч — Initial, Success, Syncing, Processing; Н — Offline, Unsaved, Conflict, Cancelled | gate/loading: `src/app/study/page.tsx:63-79,97-102`; skeletons: `DailyGoalCard.tsx:42-61`, `MinuteSessionCard.tsx:104-118`, `AgendaTimeline.tsx:141-157`; stale/refresh: `StudySummaryHeader.tsx:138-163`, `TodayPlan.tsx:139,172-199`; error: `TodayPlan.tsx:204`, `MistakeLog.tsx:236-246`, `MinuteSessionCard.tsx:120-137`; empty: `AgendaTimeline.tsx:243-244` | Ошибки срезов правой колонки прячут блоки: `StreakHeatmap.tsx:46`, `LeagueCard.tsx:58`; `SrsDueCard.tsx:32-34` на ошибку показывает «войдите» даже вошедшему; офлайн — только глобальный индикатор |
| `/today` (доп.) | VII §29 (OS-01) | 4 Е, 4 Ч, 6 Н: Е — Loading, Empty, Error, Permission; Ч — Initial, Success, Partial, Processing; Н — Offline, Stale, Unsaved, Syncing, Conflict, Cancelled | guest: `TodayMode.tsx:97-109`; loading: `130-133,159-160,183-184`; error: `86,123`; denied: `185-190`; empty: `191-192,224-225` | Ошибка расписания превращается в `[]` (`86-92`) и показывается как «Занятий в расписании нет» (`224-225`) — ошибка не отличается от пустоты |

**Глобально:** `src/app/error.tsx:24-52` (ошибка рендера, «Повторить», digest), `src/app/loading.tsx:4-20` (скелетон), `src/app/not-found.tsx:4-30`; `src/app/global-error.tsx:10-77`; шесть состояний синхронизации — `src/lib/offline/status.ts:19-77`, индикатор `src/components/layout/SyncIndicator.tsx:40-90`. Конфликт в индикаторе только подписывается, UI разрешения конфликта не найден.

## 4. §31/§2: «не оптимизировать клики/время/streak»

| Пункт | Том VI | Статус | Доказательство file:line | Разрыв |
|---|---|---|---|---|
| Норма не блокирует учёбу | §31, §2 | ЕСТЬ | `me-next-step.ts:66` («норма не блокирует учёбу — только счётчик»), `224-236`; `DailyGoalCard.tsx:73-85`; `TodayMode.tsx:154-176` | Жёстких запретов/штрафов не найдено; при `done` шаг просто подменяется на `/labs` (`me-next-step.ts:224-236`) — мягкое вытеснение, не блокировка |
| Давление streak/нормой | §31 | ЕСТЬ | `DailyGoalCard.tsx:142-150` («Осталось N»), `StreakHeatmap.tsx:63-67`; `SrsReview.tsx:385-389`; `MinuteSessionCard.tsx:162-172,183-204` | Серия и «осталось» вынесены на видное место в `/study`; локальный «стрик» SRS с оранжевым бейджем дублирует серверную серию |
| Соревнование/рейтинг | §31 | ЕСТЬ | `LeagueCard.tsx:72-127` (место в топе, «Топ недели» с именами, групповое место), `study/page.tsx:124` | Публичный рейтинг и топ с именами — прямое противоречие «не оптимизировать streak/экранное время»; включён в правую колонку `/study` по умолчанию |
| Квесты/сундук/значки | §31 | ЕСТЬ | `DailyQuests.tsx:58-120`; `BadgeCollection.tsx:30-64`; `study/page.tsx:131-133` | Геймификация (сундук +XP, закрытые значки с замками) занимает правую колонку; не влияет на доступ к учёбе, но создаёт внешнюю мотивацию |
| Метрики §31 | §31 | НЕТ | поиск `screen_time`, `session_duration`, `time_in_app`, `retention`, `воронк` по `src/` — 0 профильных совпадений | В коде нет измерения времени до полезного действия, доли найденного материала, потерь черновиков и т. п.; приоритет §31 не операционализирован |
| «Меньше трения» | §2, MEDOS §7 | ЧАСТИЧНО | `NextStepCard.tsx:54-66` (скрытие ошибки), `TodayMode.tsx:86-92` (ошибка = пусто), `MistakeLog.tsx:176-183` (нет SRS-кнопки) | Трение есть в местах, где ошибка/пустота неразличимы и где действие «повторить ошибки в SRS» требует заходить в практику |

## 5. Сценарий первого входа (гость → студент)

| Пункт | Том VI/VII | Статус | Доказательство file:line | Разрыв |
|---|---|---|---|---|
| Гость на Главной | VI §5 | ЕСТЬ | `src/app/page.tsx:36-38`; `src/components/home/HomeSignedOut.tsx:11-35` | Только «Медбиохим», вход и регистрация; нет объяснения ценности и примера «как это работает» |
| Гость в `/today` | VII §29 (OS-01) | ЕСТЬ | `TodayMode.tsx:97-109` | Приглашение войти; корректно |
| Регистрация | VI §5, §28 | ЧАСТИЧНО | `src/app/register/page.tsx:24-63,93-104` | Спрашиваются только ФИО/email/пароль; курс, семестр и группа не собираются; после регистрации — `router.replace("/")` (`62`) |
| Новый студент на Главной | VI §5.1 | ЧАСТИЧНО | `HomeHero.tsx:85,97-101`; `src/app/subjects/page.tsx:30-40` | Группа «не назначена», подсказка «Админ может назначить группу в разделе «Пользователи»» — самостоятельного шага нет; каталог без курса отдаёт все активные предметы (`workers/api/src/routes/subjects.ts:69-73,97-99`) |
| «Первый шаг» (`firstVisit`) | VI §5 | ЧАСТИЧНО | `src/app/page.tsx:45-46`; `HomeStateBanner.tsx:27-40` | Баннер «С чего начать» рисуется только если `tests=0 && homeworks=0 && subjects=0`; для нового студента `subjects` почти всегда >0 (каталог при пустом курсе отдаёт все активные предметы, `subjects.ts:69-73,97-99`; при заданном курсе — предметы курса) — баннер не показывается; если `/subjects` упал, баннер появится вместе с ошибкой |
| Рекомендация новичку | VI §5.2 | ЧАСТИЧНО | `me-next-step.ts:90-118,155-176,257-275` | Алгоритм возьмёт первый предмет по объёму и самую крупную тему и вернёт `start`; к курсу/группе студента это не привязано; запись прогресса первого шага не ведётся |

## 6. Топ-10 разрывов вовлечённости и минимальный инкремент

| № | Разрыв | Минимальный инкремент | Куда встраивать |
|---|---|---|---|
| 1 | На Главной нет 4 из 10 блоков (SRS-очередь, слабые темы, недавние материалы по умолчанию, единые дедлайны) и порядок не тот | Показывать «Повторить сегодня» (`/srs/summary`), «Слабые места» (`/progress/mastery`), «Недавние» (`/activity`) и микро-сессию на `/today` из уже существующих ручек; порядок Главной — через `DEFAULT_LAYOUT` | `/today`: `src/components/today/TodayMode.tsx` — без home-файлов; сама Главная: `src/lib/home-layout.ts` + `src/components/home/HomeWidgets.tsx` (home-файл, без него нельзя) |
| 2 | У рекомендации нет «почему», времени, «отложить/заменить» | Добавить в ответ `/me/next-step` поля `why`, `estimate_min`, `alternatives`, `snooze_until`; на `/today` показывать `why` из `kind` и `question_count` даже без API; откладывание — через существующий `user_preferences` | `workers/api/src/routes/me-next-step.ts` (чужой путь, без него полный вариант нельзя); UI — `src/components/home/NextStepCard.tsx` (home-файл) или `src/components/today/TodayMode.tsx` |
| 3 | Две дневные нормы: 12 на Главной/`/today` и 20 в `/study` | Свести к одному источнику: `DailyGoalCard` читает `daily.target` из `/me/next-step`, либо `me-next-step` — `user_preferences.daily_goal_questions` | `workers/api/src/routes/me-next-step.ts` или `src/components/study/DailyGoalCard.tsx` (не home); без правки воркера можно только выровнять UI-подпись |
| 4 | Discovery mode отсутствует | Добавить вкладку/режим `?view=discover` в `/tests`: конечная лента из 3–5 тем/предметов по `mastery`, выбор → 5–10 вопросов → явный возврат к подготовке; без новых таблиц | `src/app/tests/page.tsx`, `src/components/tests/*`, данные — `/subjects`, `/progress/mastery`; ссылку — в `TodayMode.tsx` |
| 5 | Первый вход: нет выбора курса/группы, `firstVisit`-баннер не срабатывает | Шаг «курс → семестр → группа» после регистрации (или в `/settings`) и блок «первый шаг» в `/today`; `firstVisit` считать по активности, а не по `subjectsCount===0` | `src/app/register/page.tsx`, `src/components/today/TodayMode.tsx`; условие — `src/app/page.tsx:45-46` (home-файл) |
| 6 | SRS из ошибок не связан с дневником ошибок и не автоматический | Кнопка «В SRS» в `MistakeLog` на `question_ids` через существующий `srsEnsure`; автосоздание — отдельно в воркере | `src/components/study/MistakeLog.tsx` (не home); API `workers/api/src/routes/srs/01-summary.ts:60-97` уже поддерживает `question_ids` |
| 7 | Ошибки маскируются под пустоту, нет Stale/Offline на `/tests`, `/subjects`, `/progress` | Ввести общий блок состояния (`DataState`/`StaleBadge`) и подключить в списках; различать `error` и `empty`; показывать `stale` из `useApiRequest` | `src/components/ui/*` (новый общий), затем `TodayMode.tsx`, `TestsHub.tsx`, `RecommendedTests.tsx`, `AssignedTests.tsx`, `ProgressPage.tsx`, `subjects/page.tsx` — без home-файлов |
| 8 | Геймификация перегружена и дублирует серии (лига с именами, квесты-сундук, значки, локальный SRS-стрик) | Оставить одну серверную серию из `/study-prep/summary`; убрать локальный `mbh:srs_streak`; рейтинг лиги свернуть по умолчанию (личные очки — оставить), квесты/значки — в «Достижения» под fold | `src/components/cards/SrsReview.tsx:54-87,385-389`; `src/components/study/LeagueCard.tsx`; `src/app/study/page.tsx` (не home) |
| 9 | `study-digest` не подключён | Вывести `buildStudyDigest` (уже с `reason`) в шапку `/study` или в `/today`, собрав вход из тех же данных, что уже грузятся | `src/components/study/StudySummaryHeader.tsx` или `src/components/today/TodayMode.tsx` — без home-файлов; сам модуль `src/lib/study-digest.ts` |
| 10 | «Продолжить» — только незавершённая попытка теста | Расширить `ContinueCard`: по `getRecentActivity` предлагать последнюю лекцию/тему/колоду; различать ошибку загрузки и отсутствие попытки | `src/components/tests/hub/ContinueCard.tsx` — не home-файл; карточка уже стоит в Главной (`src/app/page.tsx:69`) |

## 7. Не проверено

- SQL-тела `me_today`, `me_streak`, `questions_topic_closed_counts` и применённость миграций: определения в `supabase/migrations` не сверялись; по AGENTS.md SQL-файл не доказывает применение.
- RLS и права доступа, поведение `gatedModule("subjects", meNextStep)` и `gatedModule("academic", studyPrep)` на реальных ролях.
- Прод-поведение, реальные данные пользователей, E2E и скриншоты: прод-запросы и браузер не запускались.
- `git rev-parse HEAD`, `git status` и актуальность main не проверялись (git-команды запрещены условием); HEAD ~`c4dcaa56` взят из вводных.
- Экраны вне списка (`/cards`, `/trainers`, Диагностикум, `/schedule`, `/library`) и их 14 состояний не аудированы.
- Точные значения XP/серии/нормы для конкретного пользователя и корректность `me_streak` против `computeStreak`.
