select column_name, data_type
  from information_schema.columns
 where table_name = 'test_attempts'
 order by ordinal_position;

select column_name, data_type
  from information_schema.columns
 where table_name = 'test_answers'
 order by ordinal_position;
