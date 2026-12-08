# Блокеры фазы 1 (бета) — 2026-12-07

- Репозиторий: `C:\Users\MISTACEN\Documents\deepseek-harness\default-workspace\medbiohim-main`
- Base commit: `6ebc7dc18b6124f53ff76a60a45e676ef809a818` (`fix(тесты,десктоп): заголовок модуля один раз на серию тем, крупнее заголовки банков`)
- Рабочая копия была грязной до меня (правки `src/**`, `workers/**`, `public/content/**` от других агентов) — их не трогал.
- Прод-БД: разрешённое точечное чтение/правка через `DB_URL` из `.env.local` (значения секретов не печатались).
- Локальный замер: `npx next start -p 3202` на существующей сборке `.next` (BUILD_ID `DoEBX2QHz7f1QFyvqrMTe`, собрана 07.12 03:25), API — прод-воркер `medbiohim-api.ryazansevegor.workers.dev` через same-origin прокси.
- Не выполнялось: git, деплой, `npm run build`, код вне `docs/`.

---

## B-015 — «ЧАСЫ НЕ УКАЗАНЫ» у «Физики» и «Математики»

### Что это за строки

| slug | id | name | курс/сем | control_type | lecture/practice/self/total | credits | создана |
|---|---|---|---|---|---|---:|---|
| `physics` | `95a82e82-42a7-4bdb-8694-9dddd0d7b4c1` | Физика | 2/3 | NULL | NULL/NULL/NULL/NULL | NULL | 2026-09-16 13:22:48 |
| `math` | `d4094aa8-0c3a-48a7-965e-8c89585248bf` | Математика | 2/3 | NULL | NULL/NULL/NULL/NULL | NULL | 2026-09-16 13:22:48 |

Обе строки — контейнеры банков вопросов, а не дисциплины УП:
`physics` 119 вопросов (112 с эталоном), один модуль «Физика», один тест «Физика — полный тест» (**`is_published = false`** — черновик);
`math` 40 вопросов (40 с эталоном), один модуль «Математика», тест «Математика — полный тест» (опубликован).
Обе созданы одной транзакцией, без часов и без типа контроля — поэтому карточка рисует «часы не указаны» (`src/components/subjects/catalog/CatalogCards.tsx:35`) и не получает бейдж аттестации.

### Где искал часы и что нашёл

| источник | результат |
|---|---|
| `public.subjects`, другие строки тех же slug | строк с `slug in ('physics','math')` ровно по одной; дублей нет |
| `public.subjects`, те же курс/семестр (2/3) | «Оптика, атомная физика» 108 ч / 3 з.е. (зачёт); «Теория вероятности и математическая статистика» 180 ч / 5 з.е. (экзамен) |
| `backend/data/curriculum_master.json` (`source: "план.xlsx"`, 106 позиций) — единственный машиночитаемый УП в репо | дисциплин «Физика» и «Математика» нет: физика = «Механика, электричество» (1/1 108 ч зачёт, 1/2 144 ч экзамен) + «Оптика, атомная физика» (2/3 108 ч, 2/4 108 ч); математика = «Математический анализ» (1/1 108 ч, 1/2 144 ч) + «Теория вероятности…» (2/3 180 ч) |
| `backend/data/curriculum.json`, `backend/data/subjects_catalog.json` | «Физики»/«Математики» нет; для 2/3 в каталоге только `optics` и `probability` |
| `public/content/**` (порталы, билеты, knowledge/portal) | часы/з.е. не встречаются ни в одном файле физики/математики |
| `src/lib/university/*` (в т.ч. `fesmu/`) | часов по предметам нет вообще |
| `docs/*` | только формулировки вопросов (эталонные PDF «семестр 02 Механика, электричество»), часов нет |
| `information_schema.columns` (`total_hours`/`credits`/`lecture_hours`) | эти поля есть только у `public.subjects`; колонки `hours_note` в БД нет (это поле каталожного JSON, где `physics`/`math` отсутствуют) |

### Вывод

Достоверного значения часов/з.е. **для дисциплины с именем «Физика»/«Математика» на 2 курсе 3 семестре в источниках нет** — в УП таких дисциплин не существует, а строки-контейнеры созданы для банков вопросов. Придумывать число нельзя.

Rehearsal варианта «скопировать часы одноимённой по семестру дисциплины» (НЕ применён):

```sql
begin;
update public.subjects p
   set total_hours = o.total_hours, credits = o.credits, control_type = o.control_type
  from public.subjects o
 where p.slug = 'physics' and o.slug = 'optics'
   and o.course_number = 2 and o.semester = 3 and o.is_active;
-- UPDATE 1
select slug, name, course_number, semester, control_type, total_hours, credits
  from public.subjects where slug in ('physics','optics') and semester = 3 order by slug;
--  optics  | Оптика, атомная физика | 2 | 3 | Зачет | 108 | 3.00
--  physics | Физика                 | 2 | 3 | Зачет | 108 | 3.00
rollback;
```

Для `math` аналогичного донора в 2/3 нет: банк «Математики» — это «Математический анализ» 1 курса 2 семестра (144 ч / 4 з.е., экзамен), то есть у строки ещё и неверные курс/семестр.

### Что нужно от владельца (выбрать один вариант)

- **A. Убрать дубли из каталога** (рекомендую): скрыть/переименовать строки-контейнеры (`is_active=false` или отдельный флаг «не показывать в каталоге»), оставив «Оптику, атомную физику» и «Теорию вероятности» как дисциплины, а банки вопросов — за ними. Требует решения, как банк `physics` (механика/электричество, 1 курс) попадёт к студенту 2 курса.
- **B. Проставить числа** (физика — `108`/`3.00` от «Оптики» 2/3; математика — донора нет) — получим две карточки с одинаковыми числами и всё равно неверную привязку банка.
- **C. Исправить саму строку** по УП: `physics` → 1/2, экзамен, 144 ч / 4 з.е. (банк = механика/электричество, семестр 02); `math` → 1/2, экзамен, 144 ч / 4 з.е. (банк = матанализ). Меняет видимость тестов по курсу/семестру — нужна проверка расписания и групп.

Плюс отдельно: тест `physics` — черновик (`is_published=false`), то есть карточка ведёт на неопубликованный тест.

---

## B-187 — админка на 390×844

### Кто вообще имеет доступ

`public.user_roles` + `public.roles` (`admin|teacher|moderator|student`), не `user_profiles`.

| роль | пользователей |
|---|---:|
| student | 37 |
| admin | 1 (`ryazansevegor@hotmail.com`) |
| teacher | 1 (`ryazansevegor@gmail.com`) |

Все 9 QA/e2e-учёток (`qa-student@`, `qa-admin@`, `qa-teacher@`, `qa-proverka@`, `e2e-student@`, `e2e-admin@`, `e2e-teacher@`, `audit.student.*`, `audit.teacher.*`) имели **только** роль `student` — поэтому гейт `/admin` (`AdminGate` → `canEnterAdminConsole`) не пускал ни одну из них. Пароль не читался и не печатался.

### Что сделано

Выдал `admin` учётке `qa-proverka@medbiohim.test` (это `TEST_USER_EMAIL` из `.env.local`, единственная QA-учётка с известным паролем) — **одна строка**, `public.user_roles`:

```sql
-- rehearsal
begin;
insert into public.user_roles (user_id, role_id)
select u.id, r.id from public.users u, public.roles r
 where u.email = 'qa-proverka@medbiohim.test' and r.code = 'admin';
-- INSERT 0 1
select u.email, string_agg(r.code, ',') from ... ;  -- student,admin
rollback;

-- применение
insert into public.user_roles (user_id, role_id)
select u.id, r.id from public.users u, public.roles r
 where u.email = 'qa-proverka@medbiohim.test' and r.code = 'admin'
on conflict do nothing;                              -- INSERT 0 1
```

Изменено: `user_roles(user_id = b33a1be2-e1d2-4011-927c-fa4b49e09aca, role_id = 2b1f5e17-3a26-4ed4-bb22-b03e82f237a2)`.
Проверка: `select ... roles` → `admin,student`; в браузере `GET /api/v1/auth/me` → 200, `roles: ["admin","student"]`.
Откат (если нужно): `delete from public.user_roles where user_id = 'b33a1be2-…' and role_id = '2b1f5e17-…';`

### Замер 390×844

Прогон Playwright (Chromium, `viewport 390×844`, `isMobile`, `hasTouch`), вход под `qa-proverka`, страницы `/admin`, `/admin/users`, `/admin/tests`, `/admin/questions`, `/admin/lectures`, `/admin/system`, `/admin/groups`.

| проверка | результат |
|---|---|
| HTTP всех 7 страниц | 200, 2,5–3,0 с каждая |
| `document.documentElement.scrollWidth` | **390 = ширина экрана** на всех страницах (горизонтального переполнения страницы нет) |
| мобильное меню админки (`nav.lg:hidden`) | 34 пункта, **16 рядов** чипов, контейнер 366 px, `scrollWidth` **366** (старый дефект — одна лента **4310 px**); чипы переносятся, ни один не обрезан |
| высота блока меню | **902 px** — меню само выше первого экрана, контент страницы начинается ниже; это новый UX-замечание, а не сломанная вёрстка |
| бургер «Открыть меню» | открывает drawer 256×844, `docW` остаётся 390, ссылки в drawer не обрезаны |
| таблица билетов (`min-w-[640px]`) | внутри `div.overflow-x-auto`: `clientWidth 364 / scrollWidth 640`, прокрутка работает (`scrollLeft=276`) — правые колонки достижимы |
| нижняя фиксированная навигация | 71 px, `main padding-bottom: 102px`; на дне прокрутки (`scrollY == maxScroll`) ни один контрол не перекрыт |
| консоль/сеть | единственная ошибка на всех страницах: `404 /api/v1/storage/avatar/b33a1be2-…` (битый аватар тестовой учётки) |

Не проверял: визуальный осмотр скриншотов (квота vision-модели исчерпана), ширины 320/360/430, реальный тач на устройстве. Скриншоты и JSON-отчёты: `…\hermes\profiles\medbiochim\cache\scratch\b187\`.

---

## B-250 — потеря сессии после простоя

### Итог: **не воспроизвелось** на локальной сборке

Механика сессии: `mb_at` (access JWT) — `Max-Age = expires_in` = **3598 c**, JWT `ttl 3600 c`; `mb_rt` — **30 дней**, `Path=/api/auth`, `HttpOnly; Secure; SameSite=Lax`; клиент на 401 сам зовёт `POST /api/auth/refresh` (single-flight в памяти вкладки + single-flight на инстансе).

| # | проверка (что эмулирует простой) | результат |
|---|---|---|
| 1 | удалил куку `mb_at` (ровно то, что делает браузер по истечении Max-Age) → полная перезагрузка `/admin` | `/auth/me` **200**, `roles: ["admin","student"]`, формы входа нет → сессия восстановлена молча |
| 2 | две вкладки просыпаются одновременно после удаления `mb_at` | обе **200**, обе на своих страницах |
| 3 | удалил `mb_session_seen` в localStorage + `mb_at` (эвикция site data) | всё равно **200**: клиент `api()` обновляет токен по 401 без оглядки на маркер (маркер гейтит только bootstrap-путь провайдера) |
| 4 | повторное использование старого `mb_rt` после ротации (через ~2 c) | **200** — попадаем в reuse-window Supabase, то есть гонка двух вкладок/инстансов не каскадит в разлогин |
| 5 | удалил `mb_rt` (сессия реально кончилась) | `/auth/me` **401**, `AdminGate` показывает «Сначала войдите», **без редиректа** на `/login?next=…` |

Пункт 5 — единственный найденный зазор, и он не про простой: `POST /api/auth/refresh` без куки отвечает **422 MISSING_COOKIE**, а `SESSION_EXPIRED_EVENT` (и редирект в `AuthProvider`) шлётся только на **401**. Пользователь видит «Сначала войдите» вместо формы входа с возвратом на страницу.

### Где может жить настоящая причина (не проверено локально)

- Реальные 65 минут на проде — Supabase project auth settings (JWT expiry, session timebox/`not_after`), Vercel multi-instance (single-flight локально общий на процесс, на Vercel — на инстанс).
- Safari/iOS + PWA: ITP/эвикция storage и куки после простоя; service worker (`public/sw.js`) `/api/` не кеширует, так что кэш оболочки сессию не ломает.
- Проверить не удалось: второй инстанс Next на :3203 отдаёт 500 на `/login` (видимо, конфликт общего `.next`), поэтому кросс-инстансовую гонку refresh проверял только через повторное использование токена (п. 4).

### Что нужно от владельца, чтобы поймать

1. Сценарий: устройство/браузер, PWA или вкладка, одна вкладка или две, что нажали после простоя, куда перекинуло (`/login?next=…` или «Сначала войдите» без перехода).
2. Network-панель на момент потери: какие запросы получили 401/422 и ответ `/api/auth/refresh`.
3. Время простоя по факту (65 минут? ночь? несколько дней) — от этого зависит, истёк access (1 ч) или refresh (30 дней).

---

## B-251 — 404 аватара на каждой странице: Worker отстаёт от `main`

### Симптом

На каждой странице прод-сайта запрос аватара отвечает **404**, хотя у QA-учётки аватар не
загружался — страница должна тихо показать инициалы, а не битый запрос.

### Причина

Задеплоенный Worker `medbiohim-api` старше `main`: в ответе `/api/v1/auth/me` **нет поля
`has_uploaded_avatar`**, по которому клиент решает, запрашивать ли файл аватара. Локальный код
поле уже отдаёт, прод — нет, поэтому клиент всегда идёт за несуществующим файлом.

### Что сделать

1. Задеплоить Worker с `main` (деплой — только по отдельному разрешению владельца).
2. После деплоя: `GET /api/v1/auth/me` → в ответе есть `has_uploaded_avatar`; на странице нет
   запроса аватара при `has_uploaded_avatar: false`.

### Доказательство

`/api/v1/auth/me` на проде — поля нет; 404 на файл аватара на каждой странице (в т.ч. там,
где аватар не загружен). Локальный `main` поле отдаёт.

---

## B-252 — `npm run test:e2e:pages` падает из-за Vercel bot-protection

### Симптом

`npm run test:e2e:pages` (`node scripts/e2e-live-pages.mjs`) не проходит на проде: вместо
страниц приходит **403**, в консоли страницы — `A bad HTTP response code (403) was received
when fetching the script` и запрос `/.well-known/vercel/security/request-challenge`.

### Причина

Это не дефект приложения: Vercel Deployment Protection / bot-protection выдаёт JS-challenge
headless-браузеру и любым не-браузерным клиентам (`curl`, `request.get`). Тот же эффект ловят
`fetch`-проверки из терминала — сетевые проверки возможны только из живой страницы браузера.

### Что сделать

1. Не считать 403 признаком падения сайта; в скрипте различать `403 + challenge` и реальную ошибку.
2. Для регулярных прогонов — либо запускать против preview-окружения без защиты, либо добавить
   в скрипт браузерный контекст с UA и `navigator.webdriver = undefined` (обходит challenge, но
   это хрупко), либо согласовать с владельцем bypass-токен Vercel для CI.
3. Обновить `docs/QA-GATES.md`: `test:e2e:pages` на проде в текущем виде — ожидаемо красный.

### Доказательство

403 на навигацию headless-браузера; в консоли — сообщение про challenge и запрос
`/.well-known/vercel/security/request-challenge`; `curl` к тем же адресам даёт тот же 403.

---

## Сводка

| блокер | что сделано | доказательство |
|---|---|---|
| B-015 | часы не найдены достоверно; письменно разобраны источники, подготовлен rehearsal варианта B (`108`/`3.00`) | `select … from subjects where slug in ('physics','math','optics')` → у physics/math все часы NULL; `curriculum_master.json` (source `план.xlsx`) не содержит дисциплин «Физика»/«Математика»; rehearsal `BEGIN…UPDATE 1…ROLLBACK` |
| B-187 | найдены admin/teacher в `user_roles`; все QA-учётки были `student`; выдан `admin` для `qa-proverka@medbiohim.test` (1 строка); снят замер админки на 390×844 | `INSERT 0 1` + `roles = admin,student`; `/auth/me 200 roles ["admin","student"]`; Playwright: 7 страниц 200, `docW 390`, меню 366 px вместо ленты 4310 px, таблица в `overflow-x-auto` (364/640, `scrollLeft 276`), нижняя навигация ничего не перекрывает |
| B-251 | причина найдена: задеплоенный Worker старше `main`, в `/auth/me` нет `has_uploaded_avatar`; нужен деплой Worker (не выполнялся) | `/api/v1/auth/me` на проде без поля; 404 файла аватара на каждой странице при незагруженном аватаре |
| B-252 | подтверждено: падение из-за Vercel bot-protection, не из-за сайта; нужен bypass/preview для CI | 403 на headless-навигацию, в консоли `A bad HTTP response code (403)` + `/.well-known/vercel/security/request-challenge`; `curl` — тот же 403 |
| B-250 | **не воспроизвелось**; проверены 5 сценариев (истёк access, две вкладки, эвикция localStorage, reuse refresh-токена, потеря refresh-куки); найден побочный зазор: 422 без редиректа на `/login` | истёкшая `mb_at` → `/auth/me 200 roles ["admin","student"]`; две вкладки → обе 200; старый `mb_rt` после ротации → 200; без `mb_rt` → 401 + «Сначала войдите» без `?next=` |

Изменено в проде: **одна строка** `public.user_roles` (admin для `qa-proverka@medbiohim.test`). Изменено в репозитории: только этот файл. Код, контент, git и деплой не трогал.

Дополнение QA-прогона 07.12.2026: добавлены B-251 и B-252 и заметка
[`docs/QA-PROD-CHECK-2026-12-07.md`](QA-PROD-CHECK-2026-12-07.md); код и деплой не менялись.
