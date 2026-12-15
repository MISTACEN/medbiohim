# План импорта legacy-лекций, тестов и билетов

Сгенерировано: 2026-12-15T08:43:57.863Z. Только чтение.

`existing_source` — запись с таким `source_key` уже есть, повторный импорт её пропустит. `existing_content` — совпадает текст/ответ с другой записью, нужен ручной разбор дубля. `new` — можно добавлять после разрешения.

## legacy-mc-tests → tests/questions/test_questions

```json
{
  "questions": 1501,
  "existing_source": 0,
  "existing_content": 906,
  "new": 595,
  "missing_subject": 0
}
```

| Файл | Предмет | Вопросов | Уже есть | Дубль текста | Новых |
| --- | --- | ---: | ---: | ---: | ---: |
| mc-biology-bio-genetics.json | biology | 6 | 0 | 6 | 0 |
| mc-biology-bio-helminths.json | biology | 5 | 0 | 5 | 0 |
| mc-biology-bio-protists.json | biology | 6 | 0 | 6 | 0 |
| mc-biology-parasitology-arthropods-mc.json | biology | 59 | 0 | 54 | 5 |
| mc-chem-archive-l1.json | chemistry_organic_physical | 68 | 0 | 67 | 1 |
| mc-chem-archive-l10.json | chemistry_organic_physical | 8 | 0 | 7 | 1 |
| mc-chem-archive-l11.json | chemistry_organic_physical | 19 | 0 | 19 | 0 |
| mc-chem-archive-l14.json | chemistry_organic_physical | 46 | 0 | 40 | 6 |
| mc-chem-archive-l15.json | chemistry_organic_physical | 42 | 0 | 42 | 0 |
| mc-chem-archive-l2.json | chemistry_organic_physical | 36 | 0 | 35 | 1 |
| mc-chem-archive-l3.json | chemistry_organic_physical | 28 | 0 | 27 | 1 |
| mc-chem-archive-l4.json | chemistry_organic_physical | 40 | 0 | 27 | 13 |
| mc-chem-archive-l6.json | chemistry_organic_physical | 46 | 0 | 44 | 2 |
| mc-chem-archive-l7.json | chemistry_organic_physical | 30 | 0 | 28 | 2 |
| mc-chem-archive-l8.json | chemistry_organic_physical | 25 | 0 | 19 | 6 |
| mc-chem-archive-t-alkaloidy.json | chemistry_organic_physical | 17 | 0 | 14 | 3 |
| mc-chem-archive-t-aminy-i-azokrasiteli.json | chemistry_organic_physical | 62 | 0 | 59 | 3 |
| mc-chem-archive-t-dikarbonovye-kisloty.json | chemistry_organic_physical | 9 | 0 | 9 | 0 |
| mc-chem-archive-t-geterotsikly.json | chemistry_organic_physical | 25 | 0 | 20 | 5 |
| mc-chem-archive-t-kachestvennye-reaktsii.json | chemistry_organic_physical | 7 | 0 | 7 | 0 |
| mc-chem-archive-t-lipidy.json | chemistry_organic_physical | 20 | 0 | 20 | 0 |
| mc-chem-archive-t-nukleinovye-kisloty-i-nukleotidy.json | chemistry_organic_physical | 29 | 0 | 29 | 0 |
| mc-chem-archive-t-prochie-razdely.json | chemistry_organic_physical | 28 | 0 | 28 | 0 |
| mc-chem-archive-t-sintez-lekarstvennyh-veschestv.json | chemistry_organic_physical | 16 | 0 | 16 | 0 |
| mc-chem-archive-t-steroidy.json | chemistry_organic_physical | 27 | 0 | 27 | 0 |
| mc-chem-archive-t-terpeny-i-terpenoidy.json | chemistry_organic_physical | 21 | 0 | 21 | 0 |
| mc-chem-archive-t-uglevody.json | chemistry_organic_physical | 15 | 0 | 15 | 0 |
| mc-chem-book-3-10.json | chemistry_organic_physical | 4 | 0 | 0 | 4 |
| mc-chem-book-3-11.json | chemistry_organic_physical | 5 | 0 | 0 | 5 |
| mc-chem-book-3-12.json | chemistry_organic_physical | 12 | 0 | 0 | 12 |
| mc-chem-book-3-13.json | chemistry_organic_physical | 5 | 0 | 0 | 5 |
| mc-chem-book-3-4.json | chemistry_organic_physical | 8 | 0 | 5 | 3 |
| mc-chem-book-3-7.json | chemistry_organic_physical | 4 | 0 | 4 | 0 |
| mc-chem-book-3-9.json | chemistry_organic_physical | 10 | 0 | 5 | 5 |
| mc-chem2-alkaloids.json | chemistry_organic_physical | 24 | 0 | 5 | 19 |
| mc-chem3-2-1-metody-identifikacii-org.json | chemistry_organic_physical | 28 | 0 | 1 | 27 |
| mc-chem3-3-2-alkeny-alkiny-dieny.json | chemistry_organic_physical | 24 | 0 | 13 | 11 |
| mc-chem3-3-3-monoyadernye-areny.json | chemistry_organic_physical | 28 | 0 | 11 | 17 |
| mc-chem3-3-4-galogenproizvodnye-uglev.json | chemistry_organic_physical | 10 | 0 | 9 | 1 |
| mc-chemistry-alcohols-phenols-ethers.json | chemistry_organic_physical | 80 | 0 | 80 | 0 |
| mc-chemistry-organic-part2-aldegidy-ketony.json | chemistry_organic_physical | 15 | 0 | 0 | 15 |
| mc-chemistry-organic-part2-alkany-cikloalkany.json | chemistry_organic_physical | 16 | 0 | 11 | 5 |
| mc-chemistry-organic-part2-aminy.json | chemistry_organic_physical | 12 | 0 | 0 | 12 |
| mc-chemistry-organic-part2-geterocikly.json | chemistry_organic_physical | 30 | 0 | 0 | 30 |
| mc-chemistry-organic-part2-geterofunkcionalnye.json | chemistry_organic_physical | 17 | 0 | 0 | 17 |
| mc-chemistry-organic-part2-karbonovye-kisloty.json | chemistry_organic_physical | 21 | 0 | 3 | 18 |
| mc-histology-cito-embriologiya.json | histology | 25 | 0 | 0 | 25 |
| mc-histology-obschaya.json | histology | 27 | 0 | 0 | 27 |
| mc-history-hist-intro.json | history | 3 | 0 | 3 | 0 |
| mc-math-math-derivatives-basic.json | math | 4 | 0 | 4 | 0 |
| mc-math-math-vectors-basic.json | math | 5 | 0 | 5 | 0 |
| mc-organic-part1-enantiomeriya-diastereomeriya-st.json | chemistry_organic_physical | 26 | 0 | 11 | 15 |
| mc-organic-part1-himicheskaya-svyaz-elektronnye-e.json | chemistry_organic_physical | 30 | 0 | 8 | 22 |
| mc-organic-part1-kislotnost-i-osnovnost-organiche.json | chemistry_organic_physical | 34 | 0 | 12 | 22 |
| mc-organic-part1-klassifikaciya-i-nomenklatura-or.json | chemistry_organic_physical | 32 | 0 | 4 | 28 |
| mc-orgchem-chem-kinetics.json | chemistry_organic_physical | 5 | 0 | 5 | 0 |
| mc-physchem-selfcheck-1.json | chemistry_organic_physical | 30 | 0 | 0 | 30 |
| mc-physchem-selfcheck-2.json | chemistry_organic_physical | 15 | 0 | 0 | 15 |
| mc-physchem-selfcheck-3.json | chemistry_organic_physical | 31 | 0 | 0 | 31 |
| mc-physchem-selfcheck-4.json | chemistry_organic_physical | 26 | 0 | 0 | 26 |
| mc-physchem-selfcheck-5.json | chemistry_organic_physical | 39 | 0 | 0 | 39 |
| mc-physics-phys-mech.json | physics | 5 | 0 | 5 | 0 |
| mc-physics-phys-optics.json | physics | 4 | 0 | 4 | 0 |
| mc-physiology-physio-blood.json | physiology | 3 | 0 | 3 | 0 |
| mc-physiology-physio-cardio.json | physiology | 4 | 0 | 4 | 0 |
| mc-physiology-physio-digestion.json | physiology | 20 | 0 | 0 | 20 |
| mc-physiology-physio-excitable.json | physiology | 20 | 0 | 0 | 20 |
| mc-physiology-physio-respiration.json | physiology | 20 | 0 | 0 | 20 |

## ticket-banks → questions/exam_questions

```json
{
  "questions": 1139,
  "existing_source": 572,
  "existing_content": 5,
  "new": 562,
  "missing_subject": 0
}
```

| Источник | Всего | Уже есть | Совпадает по названию/тексту | Новых |
| --- | ---: | ---: | ---: | ---: |
| biology.json | 180 | 180 | 0 | 0 |
| histology.json | 350 | 0 | 0 | 350 |
| history.json | 85 | 85 | 0 | 0 |
| inorganic_chemistry.json | 161 | 161 | 0 | 0 |
| math.json | 71 | 27 | 0 | 44 |
| organic_chemistry.json | 165 | 0 | 5 | 160 |
| physics.json | 119 | 119 | 0 | 0 |
| physiology.json | 8 | 0 | 0 | 8 |

## physiology-zachet-tests → tests

```json
{
  "tests": 7,
  "existing_source": 7,
  "new": 0
}
```

| Источник | Всего | Уже есть | Совпадает по названию/тексту | Новых |
| --- | ---: | ---: | ---: | ---: |
| zachet-tests-2026-12-04.json | 1 | 1 | 0 | 0 |
| zachet-tests-2026-12-04.json | 1 | 1 | 0 | 0 |
| zachet-tests-2026-12-04.json | 1 | 1 | 0 | 0 |
| zachet-tests-2026-12-04.json | 1 | 1 | 0 | 0 |
| zachet-tests-2026-12-04.json | 1 | 1 | 0 | 0 |
| zachet-tests-2026-12-04.json | 1 | 1 | 0 | 0 |
| zachet-tests-2026-12-04.json | 1 | 1 | 0 | 0 |

## portal-lectures → histology_lectures

```json
{
  "lectures": 103,
  "existing_id": 0,
  "existing_title": 1,
  "new": 102
}
```

| Источник | Всего | Уже есть | Совпадает по названию/тексту | Новых |
| --- | ---: | ---: | ---: | ---: |
| lectures-bio.json | 30 | 0 | 0 | 30 |
| lectures-chem-organic.json | 14 | 0 | 1 | 13 |
| lectures-chem.json | 6 | 0 | 0 | 6 |
| lectures-english.json | 4 | 0 | 0 | 4 |
| lectures-hist.json | 6 | 0 | 0 | 6 |
| lectures-history.json | 7 | 0 | 0 | 7 |
| lectures-latin.json | 10 | 0 | 0 | 10 |
| lectures-math.json | 13 | 0 | 0 | 13 |
| lectures-phys.json | 13 | 0 | 0 | 13 |

## markdown-lectures → histology_lectures

```json
{
  "lectures": 69,
  "existing_id": 57,
  "existing_title": 0,
  "new": 12
}
```

| Источник | Всего | Уже есть | Совпадает по названию/тексту | Новых |
| --- | ---: | ---: | ---: | ---: |
| lec-chem-areny.md | 1 | true | false | 1 |
| lec-chem-fenoly-efiry.md | 1 | true | false | 1 |
| lec-chem-galogenoproizvodnye.md | 1 | true | false | 1 |
| lec-chem-karbonovye-kisloty.md | 1 | true | false | 1 |
| lec-chem-kinetika-ravnovesie.md | 1 | false | false | 1 |
| lec-chem-kompleksnye.md | 1 | false | false | 1 |
| lec-chem-oksosoedineniya.md | 1 | true | false | 1 |
| lec-chem-ovr.md | 1 | false | false | 1 |
| lec-chem-ph-gidroliz.md | 1 | false | false | 1 |
| lec-chem-rastvory-osmos.md | 1 | false | false | 1 |
| lec-chem-spirty.md | 1 | true | false | 1 |
| lec-chem-termodinamika.md | 1 | false | false | 1 |
| hist-00-gistotekhnika.md | 1 | true | false | 1 |
| hist-01-citologiya-organelly.md | 1 | true | false | 1 |
| hist-02-citologiya-yadro-cikl.md | 1 | true | false | 1 |
| hist-03-embriologiya.md | 1 | true | false | 1 |
| hist-04-epitelialnye-tkani.md | 1 | true | false | 1 |
| hist-05-krov.md | 1 | true | false | 1 |
| hist-06-sobstvenno-st.md | 1 | true | false | 1 |
| hist-07-hryaschevye-kostnye.md | 1 | true | false | 1 |
| hist-08-myishechnye-tkani.md | 1 | true | false | 1 |
| hist-09-nervnaya-tkan.md | 1 | true | false | 1 |
| hist-10-nervnaya-sistema.md | 1 | true | false | 1 |
| hist-11-kora-mozzhechok-vns.md | 1 | true | false | 1 |
| hist-12-zrenie-obonyanie.md | 1 | true | false | 1 |
| hist-13-sluh-vkus.md | 1 | true | false | 1 |
| hist-14-serdechno-sosudistaya.md | 1 | true | false | 1 |
| hist-15-endokrinnaya.md | 1 | true | false | 1 |
| hist-16-krovetvorenie.md | 1 | true | false | 1 |
| hist-17-limfoidnye-organy.md | 1 | true | false | 1 |
| hist-18-pishchevaritelnyy-kanal.md | 1 | true | false | 1 |
| hist-20-sredniy-otdel-zhkt.md | 1 | true | false | 1 |
| hist-21-bolshie-zhelezy-zhkt.md | 1 | true | false | 1 |
| hist-22-dyhatelnaya-sistema.md | 1 | true | false | 1 |
| hist-23-kozha.md | 1 | true | false | 1 |
| hist-24-vydelitelnaya-sistema.md | 1 | true | false | 1 |
| hist-25-muzhskaya-polovaya-sistema.md | 1 | true | false | 1 |
| hist-26-zhenskaya-polovaya-sistema.md | 1 | true | false | 1 |
| hist-27-embriogenez-cheloveka.md | 1 | true | false | 1 |
| cardio-01.md | 1 | false | false | 1 |
| cardio-02.md | 1 | false | false | 1 |
| cardio-03.md | 1 | false | false | 1 |
| cardio-04.md | 1 | false | false | 1 |
| cardio-05.md | 1 | false | false | 1 |
| digest-01.md | 1 | true | false | 1 |
| digest-02.md | 1 | true | false | 1 |
| digest-03.md | 1 | true | false | 1 |
| digest-04.md | 1 | true | false | 1 |
| digest-05.md | 1 | true | false | 1 |
| krov-01.md | 1 | true | false | 1 |
| krov-04.md | 1 | false | false | 1 |
| lec-44db6ebee0344e24.md | 1 | true | false | 1 |
| lec-6940f5d6a7884a58.md | 1 | true | false | 1 |
| lec-6fb509db7efb4fbd.md | 1 | true | false | 1 |
| lec-75da7a3c6a354eed.md | 1 | true | false | 1 |
| lec-7689425cf2c14023.md | 1 | true | false | 1 |
| lec-7a1a41c1be12466b.md | 1 | true | false | 1 |
| lec-7f9d0be106de460f.md | 1 | true | false | 1 |
| lec-8c7c3b4980a04971.md | 1 | true | false | 1 |
| lec-c549c1fe308d4bbb.md | 1 | true | false | 1 |
| lec-f032784e3caf4e67.md | 1 | true | false | 1 |
| lec-fc517dbd545b422c.md | 1 | true | false | 1 |
| resp-01.md | 1 | true | false | 1 |
| resp-02.md | 1 | true | false | 1 |
| resp-03.md | 1 | true | false | 1 |
| sense-01.md | 1 | true | false | 1 |
| sense-02.md | 1 | true | false | 1 |
| sense-03.md | 1 | true | false | 1 |
| sense-04.md | 1 | true | false | 1 |
