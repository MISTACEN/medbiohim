# Lighthouse на 3G: замер ключевых страниц (У-386) + Sentry для клиентских ошибок (У-769)

Дата: 2026-12-20 (волна 8, pack-68). Ветка: `main`.

## Что добавлено (У-386)

| Что | Где |
|---|---|
| devDependency `lighthouse@^13.9.1` | `package.json` → `devDependencies` (тянет `chrome-launcher`, `puppeteer-core`, `axe-core` — только dev) |
| npm-скрипт `perf:lighthouse` | `package.json` → `scripts` → `node scripts/perf-lighthouse.mjs` |
| Скрипт замера | `scripts/perf-lighthouse.mjs` (новый) |

По реестру: `lighthouse` в `package.json` не было (pack-03/08), теперь есть — сам скрипт и
отчёты в `perf-reports/`.

## Как запустить

Нужен установленный Google Chrome / Chromium: Lighthouse запускает настоящий браузер в
`--headless=new`. Без Chrome скрипт печатает инструкцию и выходит с кодом 1.

```bash
# 1. Только посмотреть план (браузер не запускается, ничего не пишется)
npm run perf:lighthouse -- --dry

# 2. Боевой замер прода на профиле Slow 3G: /, /study, /tests → perf-reports/*.json
npm run perf:lighthouse

# 3. С INP (доп. timespan-прогон) и HTML-отчётами рядом с JSON
npm run perf:lighthouse -- --inp --html

# 4. Локальный next dev / preview вместо прода
npm run perf:lighthouse -- --base=http://localhost:3000 --preset=4g

# 5. Другой набор маршрутов и метка прогона
npm run perf:lighthouse -- --routes=/study,/tests,/subjects/histology --label=after
```

| Флаг | Смысл | По умолчанию |
|---|---|---|
| `--base=URL` | базовый адрес (или env `PERF_BASE_URL`) | `https://medbiohim.vercel.app` |
| `--routes=a,b,c` | маршруты через запятую (можно абсолютные URL) | `/`, `/study`, `/tests` |
| `--preset=3g\|4g\|desktop` | сетевой/устройственный профиль | `3g` |
| `--out=DIR` | куда писать отчёты | `perf-reports/` в корне репо |
| `--label=TEXT` | суффикс к именам файлов (`before`/`after`/`run2`) | — |
| `--runs=N` | повторов на маршрут, в таблицу идёт последний | `1` |
| `--html` | сохранить HTML-отчёт рядом с JSON | выкл |
| `--inp` | измерить INP доп. timespan-прогоном (клик, Tab, скролл) | выкл |
| `--dry` | показать план и выйти | выкл |

Профили (константы совпадают с `lantern`-константами Lighthouse 13.9.1):

| Профиль | Сеть | RTT | CPU | Устройство |
|---|---|---|---|---|
| `3g` (по умолчанию) | 700 kbps (`download 630 / upload 630`) | 300 мс | ×4 | mobile 412×823, DPR 1.75 |
| `4g` | 1638 kbps (`download 1475 / upload 675`) | 150 мс | ×4 | mobile 412×823, DPR 1.75 |
| `desktop` | 10240 kbps | 40 мс | ×1 | desktop 1350×940, DPR 1 |

Если Chrome лежит не в стандартном месте — `CHROME_PATH=/путь/к/chrome` (на Windows,
например, `CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe"`).
Кэш/воркеры сбрасываются на каждом прогоне (поведение Lighthouse по умолчанию), поэтому
сравнивать прогоны между собой корректно.

## Что печатает и куда пишет

В консоль — таблица по маршрутам: **Score** (Performance 0–100), **LCP**, **INP**,
**TBT**, **FCP**, **CLS**, **Speed Index**. Там же пути к отчётам.

Файлы в `perf-reports/`:

- `<slug>.<preset>[.<label>].<YYYYMMDD-HHMMSS>.json` — полный `lhr` Lighthouse (`slug`:
  `home` для `/`, иначе путь через дефис: `study`, `tests`, `subjects-histology`);
- `summary.<preset>[.<label>].<время>.json` — компактная сводка: маршрут, URL, метрики,
  путь к JSON-отчёту, `runtimeError` (если страница не открылась);
- `*.html` — только с `--html`.

JSON-отчёт Lighthouse большой (~0,5 МБ на маршрут). **`perf-reports/` пока не в
`.gitignore`** — каталог в мои файлы не входил; добавьте строку `perf-reports/` в
`.gitignore` до первого коммита отчётов.

## Про INP: почему по умолчанию «n/a»

Аудит Lighthouse `interaction-to-next-paint` объявлен с `supportedModes: ['timespan']`:
в навигационном прогоне (а он и есть основной замер) его в отчёте нет вообще, поэтому
колонка INP без `--inp` честно показывает `n/a`. Есть два способа получить INP:

1. `--inp` — скрипт после навигации открывает ту же страницу через user-flow Lighthouse
   (`startFlow` → `navigate` → `startTimespan` → клик в (6,6), `Tab`, прокрутка на 400 px,
   ещё клик → `endTimespan`) и берёт `numericValue` аудита из timespan-шага. Это оценка
   отзывчивости на **синтетических** взаимодействиях на 3G-троттлинге (`throttlingMethod:
   devtools`, т.к. `simulate` в timespan не поддерживается), а не полевая метрика.
   Значение попадает и в таблицу, и в `summary.*.json` (`metrics.inpSource = "timespan"`).
2. Полевой INP — из CrUX/RUM (см. ниже, У-769 даёт для этого базу: ошибки и метрики
   реальных пользователей).

Ориентиры для 3G (mobile): LCP ≤ 2500 мс, TBT ≤ 200 мс, INP ≤ 200 мс, CLS ≤ 0,1.

## Проверка скрипта (сделано 2026-12-20)

Реальный прогон сделан **не против прода**, а против локальной тестовой страницы
(`node server.mjs` из scratch-каталога, отдаёт простой HTML на `127.0.0.1:4399`);
Chrome — установленный в системе `C:/Program Files/Google/Chrome/Application/chrome.exe`
(передан через `CHROME_PATH`). Команда:

```bash
node scripts/perf-lighthouse.mjs --base=http://127.0.0.1:4399 --routes=/ --preset=3g \
  --out=<scratch>/out2 --label=inp --inp --html
```

Вывод (таблица):

```
Маршрут  Score  LCP      INP    TBT   FCP      CLS    SI
───────  ─────  ───────  ─────  ────  ───────  ─────  ───────
/        100    1249 мс  21 мс  7 мс  1249 мс  0.000  1249 мс
```

`summary.*.json` того же прогона: `performance 100, lcp 1249.49, inp 21.273,
inpNote "timespan (синтетические клик/Tab/скролл)", tbt 6.5, fcp 1249.49, cls 0,
si 1249.49, ttfb 3, inpSource "timespan"`. В `lhr.configSettings` отчёта
подтверждаются профиль (`formFactor: mobile`, `throttling: rttMs 300,
throughputKbps 700, cpuSlowdownMultiplier 4`, `throttlingMethod: simulate`).
`home.3g.inp.*.html` и `home.3g.inp.*.json` записаны рядом.

Режим без `--inp` проверен отдельно (`--label=smoke`): таблица та же, INP = `n/a`.
`--dry`, `--help` и валидация `--base` (не http/https → код 1) проверены.

**Замер живого прода не выполнялся** (по правилам pack-68: нужен Chrome и сеть к проду;
делает владелец). Ожидаемые команды — см. «Как запустить», шаги 2–3.

## Sentry для клиентских ошибок (У-769)

План pack-08 (У-769): «Sentry (free) или Cloudflare Analytics для ошибок клиента: сейчас
их видит только пользователь». Выбран **Sentry free**, вариант **без установки
`@sentry/nextjs`** (SDK не тянем):

| Файл | Роль |
|---|---|
| `src/lib/monitoring/sentry-client.ts` (новый) | `reportClientError(error, ctx)`, `installClientErrorReporting()`, компонент-пробка `SentryClientInit` |
| `src/app/layout.tsx` | `<SentryClientInit />` в `<body>` рядом с `<PwaRegister />` — один раз на страницу вешает `window` `error` и `unhandledrejection` |
| `next.config.ts` | `sentryOrigin = httpsOrigin(NEXT_PUBLIC_SENTRY_DSN)` → добавляется в `connect-src` CSP; пустой DSN → CSP не меняется |

Почему без SDK: событие уходит напрямую в Envelope API Sentry
(`POST https://<ingest-host>/api/<project>/envelope/?sentry_key=<key>&sentry_version=7`)
обычным `fetch` с `keepalive` и `Content-Type: text/plain;charset=UTF-8` (CORS-безопасный
тип, без preflight). Не нужны ни `withSentryConfig` в `next.config.ts`, ни изменения
сборки/`vercel.json`, ни ~30–40 кБ SDK в клиентском бандле. Cookie не отправляются
(`credentials: "omit"`), query-строка из URL вырезается (`request.url` = origin + pathname),
пользовательские данные и тела запросов не уходят.

Включение (без правки кода): в окружении сборки (Vercel → Project → Environment
Variables, и Layero-хост) задать `NEXT_PUBLIC_SENTRY_DSN` = DSN проекта Sentry
(вид `https://<key>@o<org>.ingest.sentry.io/<project>`), затем пересобрать. Пока
переменной нет — модуль молчит (ни `fetch`, ни ошибок). На `localhost`/`127.0.0.1`
события не отправляются всегда.

Что отбрасывается до отправки (чтобы не жечь квоту free-тарифа): `ResizeObserver loop`,
`Script error.`, `Hydration failed…`, `Failed to fetch` / `Load failed` / `NetworkError` /
`AbortError` / `Timeout`, `ChunkLoadError` / `Importing a module script failed`, сетевые
ошибки при `navigator.onLine === false`, ошибки из расширений браузера. Дедупликация: одно
и то же сообщение — не чаще раза в 30 с, максимум 20 событий на загрузку страницы.

Что осталось за рамками моих файлов (см. `чужой файл` в отчёте): вызов
`reportClientError(error, { source: "react-boundary" })` в `src/app/error.tsx` и
`src/app/global-error.tsx` (сейчас там только `console.error`), и строка `perf-reports/`
в `.gitignore`.

Проверка модуля (2026-12-20): 7 юнит-проверок в scratch-каталоге через `vitest` с
jsdom (`environmentOptions.jsdom.url = https://medbiohim.vercel.app/study?token=secret#frag`),
все прошли — Envelope URL/заголовки, тело конверта из 3 строк, развёрнутый стек, `request.url`
без `?token=secret`, `credentials: "omit"`, фильтры шума, дедупликация, `unhandledrejection`
строкой (`mechanism.onunhandledrejection`, `handled: false`), устойчивость к падению `fetch`.

## Проверки

```bash
node -e "JSON.parse(require('fs').readFileSync('package.json','utf8'))"   # → package.json OK
npx tsc --noEmit -p tsconfig.json                                          # → exit 0
npx eslint src/lib/monitoring/sentry-client.ts src/app/layout.tsx next.config.ts scripts/perf-lighthouse.mjs  # → exit 0
node --check scripts/perf-lighthouse.mjs                                   # → SYNTAX_OK
npm run perf:lighthouse -- --dry                                           # → план 3 маршрутов, браузер не запущен
```
