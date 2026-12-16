select grantee, privilege_type, column_name
  from information_schema.column_privileges
 where table_name = 'test_attempts' and grantee in ('authenticated','anon')
 order by grantee, column_name
 limit 60;
