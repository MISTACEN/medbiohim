# GigaChat-прокси для Layero

Отдельное мини-приложение Next.js (App Router) — резервный контур GigaChat из
[docs/DEPLOY-LAYERO.md](../../docs/DEPLOY-LAYERO.md), п. C1. Cloudflare Worker
не может достучаться до Сбера (нет доверия к НУЦ Минцифры и сетевого пути), а
RU-хостинг Layero может. Воркер при отказе основного канала повторяет тот же
запрос через этот прокси.

Прокси **не хранит ключи**: `Authorization` (Basic для OAuth, Bearer для чата)
приходит от воркера и уходит в Сбер как есть.

## Контракт

| Маршрут | Назначение | Что пересылается |
|---|---|---|
| `POST /oauth` | OAuth GigaChat | заголовки `Authorization: Basic …`, `RqUID` (если нет — генерируется), form-тело `scope=…` → `https://ngw.devices.sberbank.ru:9443/api/v2/oauth`; ответ Сбера (`access_token`, `expires_at`) возвращается как есть |
| `POST /chat/completions` | чат | `Authorization: Bearer …` + JSON-тело → `https://gigachat.devices.sberbank.ru/api/v1/chat/completions`; тело и HTTP-код Сбера возвращаются как есть |
| `GET /health` | живость | `{ "ok": true }`, без секретов и без обращения к Сберу |

Доступ закрыт общим секретом: заголовок `x-relay-secret` должен совпадать с
env `GIGACHAT_RELAY_SECRET`. Для совместимости с текущим воркером принимается и
`x-medbiohim-internal` с тем же значением (этот заголовок шлёт
`integrations/cloudflare-api/src/ai-chat.js`). Нет секрета или он не совпал —
`401 UNAUTHORIZED`, без подсказок.

Ограничения: тело запроса ≤ 64 КБ (`413 BODY_TOO_LARGE`), таймаут Сбера 30 с
(`504 GIGACHAT_TIMEOUT`), ответ Сбера ≤ 4 МБ, streaming не поддерживается
(воркер ходит без стрима).

## Структура

```
integrations/layero-gigachat/
├── app/
│   ├── oauth/route.ts              # POST /oauth
│   ├── chat/completions/route.ts   # POST /chat/completions
│   ├── health/route.ts             # GET /health
│   ├── gigachat/…/route.ts         # алиасы для старого base с /gigachat
│   ├── layout.tsx, page.tsx        # служебная страница
├── lib/relay.mjs                   # вся логика: секрет, лимиты, TLS, пересылка
├── certs/russiantrustedca.pem      # корневой/промежуточный CA НУЦ Минцифры
├── certs/README.md                 # как обновлять CA
├── test/relay.test.mjs             # node:test, без зависимостей
├── package.json, package-lock.json # next/react, lock-файл нужен для npm ci
├── next.config.mjs, tsconfig.json
└── .env.example
```

Зависимостей, кроме `next`/`react`/`react-dom`, нет. `lib/relay.mjs` — чистый
Node (глобальные `Request`/`Response`), поэтому тесты идут без сборки Next.

## Деплой на Layero (Free, `*.layero.app`)

1. В [app.layero.ru](https://app.layero.ru) создать приложение. Источник — этот
   репозиторий с корнем `integrations/layero-gigachat`, либо залить папку
   локально: из `integrations/layero-gigachat` выполнить
   `npx layero@latest deploy`.
2. Env приложения (Project → Environment Variables):
   - `GIGACHAT_RELAY_SECRET` — тот же секрет, что у воркера Cloudflare
     (`wrangler secret put GIGACHAT_RELAY_SECRET`). Обязателен.
   - `NODE_EXTRA_CA_CERTS=/app/certs/russiantrustedca.pem` — чтобы Node доверял
     цепочке Сбера (см. ниже).
   - `GIGACHAT_TLS_INSECURE` — **не задавать** на проде; только `1` для отладки
     на своём стенде (отключает проверку цепочки, пишет предупреждение в лог).
3. `layero.json` не нужен: Layero сам определяет Next.js, ставит зависимости по
   `package-lock.json` и запускает `next build` + `next start`. Free-тариф
   засыпает при простое (scale-to-zero) — первый запрос после паузы может быть
   медленнее, это нормально.
4. Проверить `GET /health` и один реальный OAuth-запрос (ниже).
5. В воркере задать `GIGACHAT_FALLBACK_BASE_URL=https://<app>.layero.app`
   (без хвостового `/`) и задеплоить воркер. Старый вариант из
   `docs/DEPLOY-LAYERO.md` с суффиксом `/gigachat` тоже работает — для него
   есть алиасы `/gigachat/oauth` и `/gigachat/chat/completions`. Резервный
   путь включается только при наличии этой env.

## Проверка curl'ом

Подставьте свой домен и секрет из окружения; реальные ключи в команды и в
историю shell не пишите.

```bash
BASE=https://<app>.layero.app

# 1. Живость (без секрета)
curl -sS "$BASE/health"
# {"ok":true}

# 2. Без секрета — должно быть 401
curl -sS -o /dev/null -w '%{http_code}\n' -X POST "$BASE/oauth" -d 'scope=GIGACHAT_API_PERS'
# 401

# 3. OAuth с секретом и кредами Сбера (GIGACHAT_CREDENTIALS — только в env, не в команде)
curl -sS -X POST "$BASE/oauth" \
  -H "x-relay-secret: $GIGACHAT_RELAY_SECRET" \
  -H "Authorization: Basic $GIGACHAT_CREDENTIALS" \
  -H "RqUID: $(uuidgen)" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d 'scope=GIGACHAT_API_PERS'
# {"access_token":"…","expires_at":…}

# 4. Чат (токен из ответа выше)
curl -sS -X POST "$BASE/chat/completions" \
  -H "x-relay-secret: $GIGACHAT_RELAY_SECRET" \
  -H "Authorization: Bearer $GIGACHAT_ACCESS_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"model":"GigaChat","messages":[{"role":"user","content":"ping"}]}'
```

Неверные креды должны вернуть код и тело Сбера (например,
`401 {"code":3,"message":"clientId is absent in db"}`) — это признак, что TLS и
пересылка работают.

## TLS: CA НУЦ Минцифры

Node не доверяет цепочке Сбера из коробки — проверено на этом стенде:

```
POST https://ngw.devices.sberbank.ru:9443/api/v2/oauth
  -> CERTIFICATE_VERIFY_FAILED: self-signed certificate in certificate chain
с NODE_EXTRA_CA_CERTS=certs/russiantrustedca.pem
  -> TLS 1.3, ответ Сбера 401/400 (сеть и протокол в порядке)
```

Поэтому:

- проверка сертификата **включена по умолчанию**; код не отключает
  `rejectUnauthorized`;
- при ошибке доверия (`SELF_SIGNED_CERT_IN_CHAIN`,
  `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, `DEPTH_ZERO_SELF_SIGNED_CERT` и т. п.)
  прокси отвечает `502` с кодом `GIGACHAT_TLS` и текстом «положите
  russiantrustedca.pem в `NODE_EXTRA_CA_CERTS`» — а не общим таймаутом;
- `certs/russiantrustedca.pem` лежит в репозитории, на Layero путь
  `/app/certs/russiantrustedca.pem` (рабочая папка контейнера — `/app`).
  Неверный путь Node молча игнорирует — если после настройки всё ещё
  `GIGACHAT_TLS`, проверьте, что файл реально есть в контейнере.

Обновление CA — в [certs/README.md](certs/README.md).

## Логи и секреты

Пишется только стадия и HTTP-код:
`[gigachat-relay] stage=oauth status=401`. Заголовки, тела, `Authorization` и
токены не логируются; тексты ошибок прокси не содержат ни токена, ни секрета
(это закреплено тестами). Ответы Сбера пересылаются как есть — если Сбер сам
вернул токен в теле, он уйдёт воркеру, но не в лог.

## Тесты

```bash
cd integrations/layero-gigachat
node --test        # 13 тестов, без сети и без сборки Next
npm install        # для next build / локального запуска
npm run build
```

Покрыто: 401 без секрета и с неверным секретом (upstream не вызывается),
проброс Basic/RqUID/form-тела в мок-Сбер, генерация RqUID, проброс Bearer и
JSON, проброс кода и тела ошибки Сбера, таймаут, тело > 64 КБ, ошибка доверия
CA (`GIGACHAT_TLS` + отсутствие токена в тексте и логах), 503 без env-секрета,
422 без `Authorization`, предупреждение при `GIGACHAT_TLS_INSECURE=1`.

## Чего здесь нет

- кэша токенов и повторных попыток — этим владеет воркер;
- стриминга и учёта квот;
- собственной аутентификации пользователей: это внутренний релей, наружу его
  открывать незачем.
