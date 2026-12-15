-- Аудит прогонов агентов: пользователь видит и пишет только свои строки.
--
-- Таблица создана с RLS, но без политик — значит любой запрос из пользовательской
-- сессии возвращал ноль строк, и запись молча не проходила. Прод это показал:
-- паспорт с пределом «1 запрос в сутки» отдавал план повторно, потому что счётчик
-- прогонов видел 0. Служебный клиент (check-answer) RLS обходит, поэтому там
-- предел работал — расхождение и было симптомом.

drop policy if exists agent_runs_select_own on public.agent_runs;
create policy agent_runs_select_own on public.agent_runs
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists agent_runs_insert_own on public.agent_runs;
create policy agent_runs_insert_own on public.agent_runs
  for insert to authenticated
  with check (user_id = auth.uid());
