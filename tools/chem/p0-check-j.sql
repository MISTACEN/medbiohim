select q.source_key, o->>'key' as opt, o->>'side' as side, o->>'label' as label
  from questions q, jsonb_array_elements(q.options) o
 where q.source_key ~ '^dvgmu-2016-p1-1\.2:(23|24|25|26|27|28|29|30)$'
   and o->>'label' like '%J%'
 order by q.source_key, opt;
