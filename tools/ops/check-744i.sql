select id, left(front, 60) as front from srs_cards where source_type='trainer_card' order by front limit 20;
