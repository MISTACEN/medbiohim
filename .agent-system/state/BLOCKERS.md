# Блокеры

| ID | Задача | Причина | Что нужно | Когда |
|---|---|---|---|---|
| BL-1 | Провайдеры tokenharbor (×3), tokenrouter, coarena | 429 / 401 / 503 на 18.12 | перепроверить `route_probe.py` при следующем запуске | до сброса квоты/ключа |
| BL-2 | Production deploy | без явного разрешения владельца | слово владельца на release-этап | — |
| BL-3 | Часы/з.е. для строк «Физика» и «Математика» (slug physics/math) | источник: `docs/BETA-BLOCKERS-2026-12-07.md` — достоверного значения нет | сверка с `backend/data/curriculum_master.json` и решение владельца | перед волной |
| BL-4 | Worker `medbiohim-api` отставал от `main` (`has_uploaded_avatar`, 404 аватара) | снимок `docs/BETA-BLOCKERS-2026-12-07.md`; проверить, закрыто ли на 18.12 | `gh run list` + живой `/api/v1/auth/me` | при аудите |
| BL-5 | `npm run test:e2e:pages` падает на Vercel bot-protection (403 + JS-challenge) | `docs/BETA-BLOCKERS-2026-12-07.md` | E2E-страницы гонять браузерной сессией или против локальной сборки | при QA |
| BL-6 | `POST /api/auth/refresh` без cookie отвечает 422 без редиректа на `/login` | `docs/BETA-BLOCKERS-2026-12-07.md` | сверить с кодом, назначить задачу | волна 1 |
| BL-7 | Матрица приёмки на двух хостах (vercel + layero) не подтверждена | `docs/CURRENT-STATE-2026-12-10.md` | smoke/E2E раздельно на каждом хосте | release |

BL-3…BL-7 — из датированных документов (07–10.12), требуют сверки с `main` перед работой:
реестр открытых пунктов стареет за десятки коммитов.
