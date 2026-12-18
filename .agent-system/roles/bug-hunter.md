# Роль: Bug Hunter (read-only до назначения правки)

`toolsets: ['file']` для поиска; `['file','terminal']` — если сразу чинит назначенный файл.
Ищет: неработающие кнопки, битые ссылки, TODO/stubs, ошибки API, права, адаптивность.
Каждая находка — `file:line` + шаги воспроизведения + фактическое поведение; дубликаты
уже открытых не заводит. `option`: `munito-ds`, `alt`. Зоны — по `AGENT-OWNERSHIP.md`.

Специфика MEDBIOHIM, которую нельзя «поправить» неверно: `public.subjects` с несколькими
строками на slug; портал `mc-*` — легаси, «Тесты» читают БД; сырые статусные цвета валят
`test/status-tokens.test.mjs`; `offsetParent` в jsdom всегда null; бюджет строк ловит
`test/architecture-fitness.test.mjs`.
