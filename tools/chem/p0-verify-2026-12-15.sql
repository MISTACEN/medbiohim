\pset footer off
select 'media empty' as check, count(*) filter (where media = '[]'::jsonb) || '/' || count(*) as fact
  from questions
 where source_key in ('dvgmu-2016-p1-1.3:24','dvgmu-2016-p1-1.3:25','dvgmu-2016-p1-3.1:20',
                      'dvgmu-2016-p1-3.1:21','chem-part1-t1_3-q025','chem-part1-t3_1-q020',
                      'chem-part1-t3_1-q021');

select '3.8:52 answer' as check, answer as fact,
       (select count(*) from jsonb_array_elements(options) o where (o->>'correct')::boolean) as correct_opt,
       jsonb_array_length(options) as options_total
  from questions where source_key = 'dvgmu-2016-p1-3.8:52';

select 'en-dash labels left in 1.2:23-30' as check, count(*) as fact
  from questions q, jsonb_array_elements(q.options) o
 where q.source_key ~ '^dvgmu-2016-p1-1\.2:(23|24|25|26|27|28|29|30)$'
   and o->>'side' = 'right' and o->>'label' like '%–%';

select 'answer with -I prefix' as check, count(*) as fact
  from questions where answer like '-I%';

select source_key, type, answer from questions
 where source_key ~ '^dvgmu-2016-p1-1\.2:(23|25|27|29)$' order by source_key;
