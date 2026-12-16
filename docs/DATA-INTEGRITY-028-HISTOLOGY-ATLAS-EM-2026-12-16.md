# У-028 — опись недостающих файлов гистологии: атлас и электронограммы (2026-12-16)

Режим: только чтение. Читаются `public/content/lectures/histology/*.md`,
`public/library/lectures/gistologiya/{atlas,elektronogrammy}`, `data/em-captions-2026-11.json` и
таблица `trainer_feed_cards` (через `.env.local`). Файлы из сети не скачиваются, в БД ничего не пишется.

Команда:

```
node tools/ops/histology-atlas-gaps.mjs --json tools/ops/out/histology-atlas-gaps.json
```

## Атлас (иллюстрации Кузнецова в лекциях)

| Показатель | Значение |
|---|---:|
| Файлов в `…/gistologiya/atlas` | 47 |
| Ссылок из лекций на файлы атласа | 47 |
| Битых локальных ссылок | 0 |
| Неиспользуемых файлов | 0 |
| Лекций без атласных картинок | 18 (из 27) |

Лекции без единой атласной картинки: `hist-09-nervnaya-tkan`, `hist-10-nervnaya-sistema`,
`hist-11-kora-mozzhechok-vns`, `hist-12-zrenie-obonyanie`, `hist-13-sluh-vkus`,
`hist-14-serdechno-sosudistaya`, `hist-15-endokrinnaya`, `hist-16-krovetvorenie`,
`hist-17-limfoidnye-organy`, `hist-18-pishchevaritelnyy-kanal`, `hist-20-sredniy-otdel-zhkt`,
`hist-21-bolshie-zhelezy-zhkt`, `hist-22-dyhatelnaya-sistema`, `hist-23-kozha`,
`hist-24-vydelitelnaya-sistema`, `hist-25-muzhskaya-polovaya-sistema`,
`hist-26-zhenskaya-polovaya-sistema`, `hist-27-embriogenez-cheloveka`.

Атласные картинки сейчас есть только в лекциях 00–08 (цитология, эмбриология, общая гистология);
начиная с нервной ткани (hist-09) — ни одной. Ссылки на страницы «Атлас, с. N» там тоже не расставлены.

## Электронограммы

| Показатель | Значение |
|---|---:|
| По списку кафедры (`data/em-captions-2026-11.json`) | 28 |
| Файлов в `…/gistologiya/elektronogrammy` | 28 |
| Карточек `mode_set = electronogram` в БД | 28 |
| `histology_assets.kind = electronogram` | 28 |
| Без `imageCleanUrl` | 2 |
| Без подписей (`captions`) | 0 |
| Файлов, не упомянутых в лекциях | 8 |

Расхождения по названиям (1 штука, не потеря файла):
- в списке кафедры — «Фагоцитоз нейтрофильным лейкоцитом крови», в БД — «Фагоцитоз бактерии нейтрофильным лейкоцитом» (тот же `electronograms/images/fagocitoz-nejtrofilnym-lejkocitom-krovi.png`).

Без clean-URL: «Фильтрационный барьер», «Сустентоцит семенного извитого канальца».
Не упомянуты в лекциях: `21-kapillyar-poperechnyj-srez.jpeg`, `22-aerogematicheskij-barer.png`,
`23-dendrity-fotoreceptorov.png`, `24-parietalnyj-ekzokrinocit.png`,
`25-poverhnost-resnitchatogo-epiteliya.png`, `26-sosudistyj-klubochek.png`,
`obrazovanie-mielinovoj-obolochki.gif`, `osevye-organy-risunok-lekciya-legenda-7-27.jpg`.

Карточек препаратов без картинки в БД: 0.

## Про «15 атласных + 17 электронограмм, 32 из 64»

Числа из записи У-028 в репозитории и хранилище не воспроизводятся: исходный список 64 позиций
(и его половина) ни в `docs/`, ни в `data/`, ни в vault не найден; проверка `tools/physiology/check_fig_links.py`
даёт 0 битых ссылок (`локальных ссылок: 236, внешних (https): 49, битых: 0`).
Фактическая картина на 2026-12-16: атлас 47/47 файлов на месте, но 18 лекций без иллюстраций атласа;
электронограммы 28/28 файлов и карточек, один разнобой в названии, 2 без clean-URL.

## Что осталось

- Восстановить/найти исходный список 64 (вероятно, из плана «Планы и чек-листы — декабрь 2026» или из чата агента-атласа) — без него «15 + 17» нечем проверить.
- Добрать атласные иллюстрации в 18 лекций (hist-09…hist-27).
- Добавить clean-URL двум электронограммам и подтянуть 8 неиспользуемых файлов в лекции (или убрать из public).
