# CHEM-q027-REIMPORT — переимпорт chem-part1-t3_8-q027 и мастер-документ dvgmu-2016-p1-3.8-53

Дата: **2026-12-22** · волна 29, pack-275 (черновик подготовлен ребёнком на coa-ds, доведён и применён координатором).
Основание: `docs/CHEM-3.8-53-AUDIT-2026-12-21.md` §6 п.1–2. Эталон: `data/chemistry/part1-collection-2026-11.json`, тема 3.8, number 53 (5 вариантов, `answer "2 5"`, `answerIndexes [2,5]`).

## Что было и что стало (прод-БД)

| Объект | Поле | Было | Стало |
|---|---|---|---|
| `public.questions` `chem-part1-t3_8-q027` (`is_published=false`) | `text` | «Продукты реакции альдольного присоединения» (уже 3.8:53) | без изменений |
| | `options` | 5 ИК-вариантов от 3.8:27 (`1000-1300 … 3100-3600`, ключи 1–5) | 5 вариантов 3.8:53 (`{id:a..e,label,correct}`), `correct=true` у b и e |
| | `answer` | `1600-1800` | `CH₃CH₂CH(OH)CH₂COCH₃, CH₃CH(OH)CH(CH₃)CH=O` |
| `chemistry_master_documents` (`2026-11-24-v3-textlayer`, item `dvgmu-2016-p1-3.8-53`) | `answer` / `answer_indexes` / `answer_index` | `CH₃CH₂CH(OH)CH₂COCH₃` / null / `2` | оба верных / `[2, 5]` / `null` |

## Применение и проверка

- Dry-run (`rollback;`): preflight `total=1, to_fix=1, conflicts=0` (questions) и `found=1, to_fix=1, conflicts=0` (master) → postflight `fixed=1, still_old=0, correct_flags=2` и `fixed=1, items=816`.
- Применено (`commit;`): postflight те же числа; контрольный SELECT после commit: `answer='CH₃CH₂CH(OH)CH₂COCH₃, CH₃CH(OH)CH(CH₃)CH=O'`, `options` 5 шт., `options[1].correct=true`, `options[4].label='CH₃CH(OH)CH(CH₃)CH=O'`; мастер-документ — 816 позиций.
- `node --test test/chemistry-part1.test.mjs test/portal-content.test.mjs` — см. коммит (16/16 до правки данных).

## Файлы
- `database/migrations/20261222draft_chem_q027_reimport.sql` — применён (в файле оставлен `rollback;` как исторический черновик).
