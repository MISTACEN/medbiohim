# Деплой и обязательный второй хост Layero

Layero ([layero.ru](https://layero.ru)) используется в MEDBIOHIM не только как необязательное зеркало: с 10.12.2026 владелец установил обязательное требование полноценной работы на двух адресах.

## Обязательные адреса

1. Vercel: https://medbiohim.vercel.app
2. Layero: https://medbiohim.layero.app

Оба адреса должны предоставлять одну актуальную платформу: совместимую версию frontend, один согласованный backend/API, одинаковую модель аккаунтов/данных и основные пользовательские сценарии. Нельзя считать задачу завершённой, если работает только один адрес или Layero отстаёт по версии.

## Архитектурное разделение

- Vercel и Layero — два Next.js хоста.
- Канонический API по-прежнему: same-origin `/api/v1/*` → Next.js proxy → Cloudflare Worker `medbiohim-api`.
- Supabase остаётся общей БД/Auth и источником истины.
- Upstash Redis остаётся кэшем/временным состоянием.
- `medbiohim-api-shadow` не становится основным API из-за наличия второго frontend-хоста.
- `medbiohim-telegram` — отдельный Worker; его расписание и webhooks не переносятся в Layero автоматически.

## Конфигурация Layero

Для Layero-приложения должны быть настроены все публичные runtime/build переменные, необходимые основному Next.js приложению. Их точный перечень сверять с `.env.example`, кодом чтения env и настройками проекта. Не копировать в frontend секреты Cloudflare Worker, Supabase service role, Telegram или AI provider credentials.

Особенно проверить:
- `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_ANON_KEY`;
- `NEXT_PUBLIC_* ` URL/feature flags, если они используются в сборке;
- origin/proxy конфигурацию API, чтобы Layero не вызывал случайно несуществующий локальный маршрут или старый PHP API;
- настройки auth redirect/callback, разрешённые для обоих доменов;
- cookie domain, SameSite, Secure и callback return URL;
- `MEDBIOHIM_BUILD` — на Layero нет `VERCEL_GIT_COMMIT_SHA`, поэтому без этой build-переменной заголовок `x-medbiohim-build` равен `local` (QA54-LAYERO-HEADERS); задать SHA деплоя, например `MEDBIOHIM_BUILD=<commit>`;
- публичный fallback/mirror URL не должен принудительно отправлять пользователя с одного обязательного хоста на другой.

Секреты backend задаются только в соответствующем Worker/серверном окружении. Не помещать секреты в `NEXT_PUBLIC_*`.

## Заголовок X-Robots-Tag на Layero (QA54-LAYERO-HEADERS)

Layero отдаёт `x-robots-tag: noindex,nofollow` на все ответы. В коде приложения этого заголовка нет: `next.config.ts` его не выставляет, `src/app/robots.ts` управляет только `/robots.txt` (allow `/`, кроме приватных путей). Значит, заголовок добавляет платформа/настройки Layero. Нужно решение владельца: если зеркало должно индексироваться, включить индексацию в панели Layero; если нет — оставить как есть.

## OAuth, cookies и сессии

Проверить отдельно на обоих доменах:
1. регистрация email/password;
2. подтверждение email и callback возврата на исходный домен;
3. вход/выход;
4. восстановление пароля;
5. Google OAuth, если включён;
6. сохранение сессии после обновления и новой вкладки;
7. отсутствие перенаправления на домен, который пользователь не выбирал.

Cookies двух разных доменов не являются общей cookie-областью. Поэтому не ожидать, что сессия автоматически переносится между Vercel и Layero. Требование — корректная независимая сессия на каждом хосте с общей учётной записью через Supabase Auth.

## Обязательная матрица smoke/E2E

Минимальная smoke-команда из `docs/OPS-2026-12-08.md`:

```bash
node tools/ops/smoke.mjs --base=https://medbiohim.vercel.app
node tools/ops/smoke.mjs --base=https://medbiohim.layero.app
```

Smoke проверяет health, публичные subjects и ожидаемые auth gates. Он не заменяет полный E2E.

Для каждого адреса дополнительно проверить:
- главная и основные страницы;
- регистрация/login/logout/reset;
- предметы и открытие банка;
- каждый режим теста;
- сохранение, обновление и возобновление прогресса;
- вопросы без вариантов и без эталона;
- диагностикум;
- химические формулы и изображения;
- права student/teacher/admin;
- upload/download/preview файлов;
- PWA и Service Worker;
- iPhone Safari: sticky CTA, нижняя навигация, safe areas, клавиатура, прокрутка.

**Критерий приёмки:** оба домена проходят одинаковые обязательные сценарии на одной согласованной версии. Провал одного домена оставляет релиз неполностью принятым.

## Статус доказательств на 10.12.2026

- Требование двух полноценных хостов утверждено владельцем.
- Репозиторий содержит документирование Layero и конфигурационные/деплойные материалы.
- Доступный аудит не подтверждает полный live E2E на `medbiohim.layero.app` и не подтверждает синхронность production-версий обоих доменов.
- Следовательно, нельзя писать «оба хоста проверены/работают» до фактического прогона и сохранения отчёта.

## Отдельно: GigaChat proxy

Мини-приложение `integrations/layero-gigachat` и `GIGACHAT_FALLBACK_BASE_URL` — отдельная интеграция для AI upstream. Её Layero-поддомен не является основным хостом сайта и не заменяет обязательный `medbiohim.layero.app`.


## C1. GigaChat proxy — отдельный Layero-сервис

Прокси GigaChat на Layero (`integrations/layero-gigachat`) — отдельное мини-приложение и не является вторым хостом основного сайта.

- Worker использует `GIGACHAT_FALLBACK_BASE_URL` как базовый URL прокси, например `https://medbiohim-gigachat.layero.app/gigachat`.
- При настроенном fallback Worker сначала обращается к прокси и при его недоступности пробует прямой upstream GigaChat.
- Мини-приложение использует `NODE_EXTRA_CA_CERTS` с CA НУЦ Минцифры; отключение проверки TLS запрещено на production.
- Basic credentials принадлежат Worker и пересылаются в запросе; прокси не должен хранить копию ключа.
- Проверять `GET /health`, OAuth и chat completions отдельно от основного сайта.

Этот AI-proxy не заменяет и не удовлетворяет требование обязательного второго frontend-хоста `https://medbiohim.layero.app`.
