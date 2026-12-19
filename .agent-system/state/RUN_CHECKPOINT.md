# RUN_CHECKPOINT — 2026-12-20 01:00 (Full Development Mode)

## Влито за сессию 19–20.12
- MIGRATE-1/2/3/4/8/9/10/11/12/14, BL-4, B-277 (192/199), У-040/040b(в работе), У-749/750/751/752/753/754/755/768, KROV-1, pack-26 ссылки, QA-1 (pack-58).
- Прод-БД: knowledge_shards (41), attestation:physiology:* (5), question_text_key (913 групп дублей), app_flags, community_quarantine (+ фикс H1), lab_templates (14), медиа-ключи в БД (622 строки) и 508 объектов в бакете content-mirror.
- Ревью pack-57: H1/H2/M4/M5/L1/L3/L4/L7 исправлены координатором (9b2f4a5f).

## В работе (wave8, 17 детей, deleg_a7e40468)
pack-60..76: M1 401 /api/media, M2a/M2b поведенческие тесты, M3 unhide, MIGRATE-16/13, У-040b, У-751b, У-386/769, У-042, У-081, У-030, У-114/115/116, У-641/636, У-610, У-519/520.

## Автономия
- cron 2790af900651 «MEDBIOHIM Full Development Mode — автономный цикл», каждые 45 мин, deliver inbox.
- max_concurrent_children = 35.

## Блокеры (нужны решения владельца)
BL-3 (часы физика/мат), У-031, У-035, У-078/079, У-117, У-464, У-608, У-614, B-277 (10 табличных), MIGRATE-6/15 (гейт static-free), У-611/612/613 (QA-учётки, .next, ledger).
