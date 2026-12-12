-- `tests.description` отсутствовала, а RPC medbiohim_build_test_variants
-- вставлял её — сборка вариантов падала с 42703 и воркер отдавал общий 503
-- «Не удалось собрать тесты». Колонку использует и сам билдер (p_description).
alter table public.tests
  add column if not exists description text;
