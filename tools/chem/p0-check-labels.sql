select source_key, answer,
       (select string_agg(coalesce(o->>'side','') || ':' || (o->>'label'), ' | ') from jsonb_array_elements(options) o) as labels
  from questions where source_key ~ '^dvgmu-2016-p1-1\.2:(23|24|25|26|27|28|29|30)$'
 order by source_key;
