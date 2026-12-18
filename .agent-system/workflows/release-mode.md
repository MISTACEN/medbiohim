# Release Mode

1. Собрать список изменений к релизу (`git log origin/main..HEAD`), убедиться, что гейты
   зелёные: `npm run typecheck`, `npm run lint`, `npx vitest run`, `npm test`,
   `cd workers/api && npm run check`, `npx next build`, `npm run predeploy:audit`.
2. Проверить, что нужные миграции применены в прод-БД (колонка есть в
   `information_schema.columns`), иначе воркер после деплоя ответит 503.
3. Push в `main` → CI `MEDBIOHIM code checks` (гейт: красный = не деплоить).
4. Факт выката: `gh run list --limit 8` (воркер — `Deploy MEDBIOHIM API to Cloudflare`),
   прод-фронт — браузером (curl даёт 403), `X-Medbiohim-Build` / `sw.js?v=` против `HEAD`.
5. Smoke на обоих хостах: `node tools/ops/smoke.mjs --base=https://medbiohim.vercel.app` и
   `--base=https://medbiohim.layero.app`; записать раздельно.
6. Production deploy и любые прод-записи — только с явного разрешения владельца.
