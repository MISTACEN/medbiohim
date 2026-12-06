-- B-264: вопросы и файлы Мастерской были открыты всем (`using (true)`).
--
-- Черновик с вопросами читался анонимом: политика `workshop_item_questions_read`
-- не смотрела на статус родительского элемента. Теперь видимость та же, что у
-- `workshop_items_read`: опубликовано ИЛИ автор ИЛИ staff.

drop policy if exists workshop_item_questions_read on public.workshop_item_questions;
create policy workshop_item_questions_read on public.workshop_item_questions
  for select using (
    exists (
      select 1 from public.workshop_items wi
       where wi.id = workshop_item_questions.item_id
         and (wi.status = 'published'
              or wi.author_id = (select auth.uid())
              or private.has_app_role((select auth.uid()), 'moderator')
              or private.has_app_role((select auth.uid()), 'admin')
              or private.has_app_role((select auth.uid()), 'teacher'))
    )
  );

drop policy if exists workshop_item_files_read on public.workshop_item_files;
create policy workshop_item_files_read on public.workshop_item_files
  for select using (
    exists (
      select 1 from public.workshop_items wi
       where wi.id = workshop_item_files.item_id
         and (wi.status = 'published'
              or wi.author_id = (select auth.uid())
              or private.has_app_role((select auth.uid()), 'moderator')
              or private.has_app_role((select auth.uid()), 'admin')
              or private.has_app_role((select auth.uid()), 'teacher'))
    )
  );
