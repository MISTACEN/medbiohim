# RUNBOOK — включение Cloudflare-стороны (воркер `medbiohim-api`) — 25.12.2026

Всё, что зависало на Cloudflare, свелось к одному логину. Выполни в `workers/api/`:

```bash
cd workers/api
npx wrangler login          # откроет браузер, OAuth (токен от 17.11 истёк)
npx wrangler deploy         # задеплоит код: attestation-progress, /apps/:id/run,
                            # новый планировщик Этапа 1
```

## 2. Секреты моста сайт ↔ PdfMentor (после деплоя)

Значение `BRIDGE_SECRET` уже сгенерировано и лежит в `medbiohim-main/.env.local`
(строка `BRIDGE_SECRET=…`, в git не попадает). То же значение уже выставлено на
Vercel-проекте `web` (PdfMentor) вместе с `MEDBIOHIM_BRIDGE_URL`.

```bash
# значение взять из medbiohim-main/.env.local:
grep BRIDGE_SECRET ../.env.local

npx wrangler secret put BRIDGE_SECRET      # вставить то же значение
npx wrangler secret put PDFMENTOR_URL      # https://web-mistacen1.vercel.app
npx wrangler secret put MENTOR_ENABLED     # 1
```

## 3. Проверка (приёмка моста)

```bash
curl -s https://medbiohim-api.ryazansevegor.workers.dev/api/v1/mentor/config
# ожидание: {"enabled":true, ...} — раньше: enabled:false / 503

curl -s https://web-mistacen1.vercel.app/health/ready
# ожидание: database ok + storage ok (уже включено 25.12)
```

Затем на сайте: `/study` → блок PdfMentor / `/mentor` → «Открыть в PdfMentor» —
SSO-переход в читалку без второго входа.

## Что уже сделано без тебя (25.12)

- ✅ Прод-БД: применены `attestation_progress` (RLS, 4 политики) и `study_plans.daily_minutes`.
- ✅ Хостед-PdfMentor: https://web-mistacen1.vercel.app — `status: ready`
  (database ok + storage ok, бакет `medbiohim-files` @ Backblaze B2, ключи pdfmentor
  пишутся под префиксом `projects/…`).
- ✅ Vercel `web`: S3_* (B2), `BRIDGE_SECRET`, `MEDBIOHIM_BRIDGE_URL`,
  `NEXT_PUBLIC_PDFMENTOR_URL` (на проекте medbiohim) — выставлены.
- ✅ Код: Этап 1 (S1-A…S1-H), OS `/apps`, чистки — в `medbiohim@e24aac3c`,
  `pdfmentor@825a06b`.
- ⛔ Единственный блокер: `wrangler login` — OAuth-токен истёк 17.11, refresh
  отклонён (400), `CLOUDFLARE_API_TOKEN` в env-файлах не найден.
