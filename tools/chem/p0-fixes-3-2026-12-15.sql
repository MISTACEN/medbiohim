-- добить метки без поля side (1.2:24/26/28/30): «-J», «+J», «–J» -> «I»
update questions q
   set options = (
         select jsonb_agg(
                  jsonb_set(o, '{label}', to_jsonb(
                    regexp_replace(o->>'label', '([+–-])J', '\1I', 'g')))
                  order by idx)
           from jsonb_array_elements(q.options) with ordinality as t(o, idx))
 where q.source_key ~ '^dvgmu-2016-p1-1\.2:(23|24|25|26|27|28|29|30)$'
   and q.options::text like '%J%';
