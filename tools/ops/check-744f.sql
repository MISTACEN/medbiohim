select table_name from information_schema.tables
 where table_schema='public' and table_name like 'trainer%' order by 1;

select c.source_id, tc.id, tc.question->>'prompt' as prompt
  from srs_cards c
  left join trainer_cards tc on tc.id = c.source_id
 where c.source_type = 'trainer_card' limit 3;
