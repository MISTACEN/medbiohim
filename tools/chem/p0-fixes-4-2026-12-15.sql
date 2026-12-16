-- метки эффектов: en-dash «–I» -> ASCII «-I», чтобы answer совпадал с label посимвольно
update questions q
   set options = (
         select jsonb_agg(
                  case
                    when o->>'label' ~ '^[–+-]'
                      then jsonb_set(o, '{label}', to_jsonb(replace(o->>'label', '–', '-')))
                    else o
                  end
                  order by idx)
           from jsonb_array_elements(q.options) with ordinality as t(o, idx))
 where q.source_key ~ '^dvgmu-2016-p1-1\.2:(23|24|25|26|27|28|29|30)$'
   and q.options::text like '%–I%';
