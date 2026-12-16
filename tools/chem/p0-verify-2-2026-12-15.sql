select '1.4:25' as check, type, answer, answer_pattern, is_published from questions
 where source_key = 'dvgmu-2016-p1-1.4:25';

select 'counting 1.2:23-30 with J' as check, count(*) as fact
  from questions q
 where q.source_key ~ '^dvgmu-2016-p1-1\.2:(23|24|25|26|27|28|29|30)$'
   and (q.options::text like '%J%' or q.answer like '%J%');

select source_key, type, answer from questions
 where source_key ~ '^dvgmu-2016-p1-1\.2:(23|25|27|29)$' order by source_key;

select 'answer with -I prefix (open)' as check, count(*) as fact
  from questions where answer like '-I%';

select source_key, jsonb_pretty(options) from questions
 where source_key = 'dvgmu-2016-p1-1.2:23';
