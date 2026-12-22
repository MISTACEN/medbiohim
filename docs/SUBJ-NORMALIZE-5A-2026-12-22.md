# SUBJ-NORMALIZE §5A — предохранитель импортёров physics/math (pack-283, волна 32, 2026-12-22)

Контекст: `docs/SUBJECT-NORMALIZATION-STAGE2-2026-12-21.md` §5A. Этап 2 (черновик `database/migrations/20261221draft_subject_normalization_stage2.sql`) **НЕ применён** — ждёт решения владельца по 22 общим вопросам физики. §5A — «критично до любого повторного запуска импортёров».

## Что изменено

| файл | что |
|---|---|
| `tools/portals/import_questions_to_supabase.mjs` | `SUBJECT_IDS`: убраны `physics` (`95a82e82…`) и `math` (`d4094aa8…`); добавлен `STAGE2_PENDING = new Set(["physics","math"])` и понятное сообщение при пропуске: «пропущен банк <slug>: этап 2 нормализации (…§5A) — повторный импорт создал бы дубли». Комментарий объясняет, почему маппинг возвращать только после SQL/новых source_key. Ветка item-level `subject_slug === "математический_анализ"` не менялась. |
| `tools/subject-tests/lib/banks.mjs` | Комментарий у `legacy_qbs:physics` / `legacy_qbs:math`: после SQL вопросы физики → `mechanics_electricity` (88) / `optics` (4 mcq), математика → `математический_анализ` (40, 13 archived); `subject` пока НЕ меняем (preflight сидера сломается до SQL). |
| `docs/SUBJ-NORMALIZE-5A-2026-12-22.md` | этот отчёт. |

## Проверки

- `node --check tools/portals/import_questions_to_supabase.mjs` → OK (exit 0).
- `node --test tools/subject-tests/__tests__/seed-plan.test.mjs` → tests 10, pass 10, fail 0.
- `node tools/portals/import_questions_to_supabase.mjs --dry` → подключение ok; banks biology/histology/history/inorganic/organic/physiology `ok`; для `math.json` и `physics.json` — строка «пропущен банк …: этап 2 нормализации …», вставок нет (`dry-run: вставка не выполнялась`).

## осталось (§5B–D, после применения SQL и решения владельца)

- §5B (фронт/воркер): `src/lib/subjectSlug.ts`, `portalContent.ts`, `learning/modules.ts`, `admin/questions/page.tsx`, `workers/api/src/routes/plans.ts`, `src/components/search/model.ts`, `scripts/build-lectures-search-index.mjs` + 8 тестов §5D.
- §5C: `tools/knowledge/lib/portals.mjs`, `build_index.mjs`, пересборка `knowledge_shards` (удалить старые ключи physics/math).
- §5E: решения владельца (22 общих вопроса физики, тест 119, `lecture-set:phys`, 13 дублей math, два ticket_bank мат.анализа, materials 31, редиректы URL, уникальный индекс активного slug).
- `tools/content/seed_subject_banks.mjs` — не менялся; проверять после SQL.
