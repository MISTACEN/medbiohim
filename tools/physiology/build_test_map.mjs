/**
 * Карта «тема коллоквиума физиологии → опубликованные тесты банка».
 *
 * Заменяет и расширяет tools/physiology/link_colloquium_tests.mjs: пять тем
 * «Возбудимых систем» остаются как были, добавляются темы остальных разделов
 * коллоквиума (ЦНС, кровь и эндокринная, дыхание и выделение, пищеварение и
 * терморегуляция, ССС, сенсорные системы и ВНД).
 *
 * Правила, которые проверяются при сборке:
 *   1. topicId каждой записи существует в JSON своего раздела
 *      (src/data/physiology-colloquium-*.json) — тем не выдумываем;
 *   2. каждый id теста существует, опубликован и не архивирован в банке;
 *   3. questions = фактическое число связей test_questions (не оценка);
 *   4. нет подходящего опубликованного теста — tests: [] и coverageNote с причиной.
 *
 * Число «релевантных» вопросов в coverageNote — эвристика по ключевым словам
 * темы (регулярка в этой карте), а не разметка банка. Она нужна, чтобы видеть
 * перекос: 12 из 68 значит «тема закрыта фрагментарно». Читать её как оценку
 * покрытия, а не как точный счёт.
 *
 * База читается ТОЛЬКО НА ЧТЕНИЕ (default_transaction_read_only=on) из .env.local;
 * скрипт ничего не пишет в БД и не печатает переменные окружения.
 *
 * Запуск:
 *   node tools/physiology/build_test_map.mjs            # записать карту
 *   node tools/physiology/build_test_map.mjs --dry-run  # показать, не писать
 *   node tools/physiology/build_test_map.mjs --check    # только проверить файл
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const WRITE = !process.argv.includes("--dry-run") && !process.argv.includes("--check");
const CHECK_ONLY = process.argv.includes("--check");
const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, "src", "data");
const OUT_FILE = path.join(DATA_DIR, "physiology-colloquium-test-map.json");
const SUBJECT_SLUG = "physiology";

/**
 * Пять тем «Возбудимых систем» уже проверены и остаются дословно; скрипт
 * пересчитывает у них только questions, чтобы поле совпадало с базой.
 */
const BASE_TOPIC_IDS = ["membrane", "irritation", "nerve", "synapse", "muscle"];

/**
 * Микс по всем темам не расширяем автоматически: ColloquiumTestPlan рисует все
 * записи карты на странице любого раздела, поэтому 33 новые темы и микс на
 * ~2000 вопросов появятся и в «Возбудимых системах». Пока фильтра по разделу
 * нет, megaMix остаётся прежним (пять тем), а карта тем — полной.
 */
const EXTEND_MEGA_MIX = false;

/**
 * Темы новых разделов. tests — полные id опубликованных тестов банка (проверяются
 * запросом ниже), keywords — эвристика релевантности, note — что покрыто и что нет.
 */
const SECTIONS = [
  // ЦНС
  {
    section: "cns",
    file: "physiology-colloquium-cns.json",
    topics: [
      {
        topicId: "reflex",
        tests: [
          "43b63759-f74d-418e-b749-ab92c4e297b0", // Рефлекс как элементарный акт нервной регуляции и приспособительных реакций организма. Механизмы координации рефлекторной деятельности с участием процесса торможения в ЦНС,
          "f5af29f3-9e22-4108-bce7-334e73aa3fa6", // Подраздел · Свойства нервного центра · вопросы 61–82,
          "eecc6a4a-d545-4a93-b594-d180ba932c1b", // Подраздел · Рефлекторная дуга и время рефлекса · вопросы 40–60,
          "f301a52f-0ba4-49d6-93f1-ba239297dfef", // Подраздел · Торможение в ЦНС · вопросы 83–144
        ],
        keywords: /рефлекс|нервн[а-яё]* центр|торможен|реципрокн|иррадиац|окклюзи|суммаци|последействи|трансформац|доминант|дуг[аи]/i,
        note: "Рефлекторная дуга, свойства нервного центра и виды торможения: занятие по рефлексу/торможению и три подраздела банка ЦНС.",
      },
      {
        topicId: "somato",
        tests: [
          "195b4b0a-fde9-443e-8460-bc4a63fb3a98", // Частная физиология ЦНС. Особенности организации соматической нервной системы,
          "110166fb-680f-4d09-9b3d-1bfc2f549c1a", // Раздел 2. Частная физиология спинного и головного мозга · вопросы 145–249
        ],
        keywords: /спинн[а-яё]* мозг|спинальн|сухожильн|тонус|децеребрац|мозжечк|базальн[а-яё]* (яд|гангли)|пирамидн|экстрапирамид|двигательн|мотонейрон|поз[аы]|установочн|ствол[а-яё]* мозга|ретикулярн/i,
        note: "Спинной мозг, сухожильные рефлексы и тонус, децеребрация, мозжечок, базальные ядра, кора: занятие «Частная физиология ЦНС» и «Раздел 2» банка.",
      },
      {
        topicId: "vns",
        tests: [
          "c88cd875-5a01-402e-a979-ebf04adc480e", // Физиология вегетативной нервной системы (ВНС),
          "b4b336c0-ab9e-4922-933d-87e815c03da5", // Раздел 3. Физиология вегетативной нервной системы (ВНС) · вопросы 250–294
        ],
        keywords: /вегетативн|симпатическ|парасимпатическ|метасимпатическ|автономн|гангли|адренергическ|холинергическ|гипоталамус|лимбическ/i,
        note: "Отделы ВНС, ганглии, медиаторы, вегетативные рефлексы: занятие по ВНС и «Раздел 3» банка.",
      },
      {
        topicId: "integration",
        tests: [
          "18cd97da-5597-4d9e-a495-fb26194747a9", // по разделу: Общая и частная физиология ЦНС,
          "f939796a-2182-4808-9a3b-ad12ecc86f0a", // Подраздел · ЭЭГ и вызванные потенциалы · вопросы 244–249
        ],
        keywords: /таламус|ретикулярн[а-яё]* формац|восходящ[а-яё]* (активац|влиян)|ЭЭГ|электроэнцефал|вызванн[а-яё]* потенциал|локализаци[а-яё]* функц|ассоциативн|кора больш|полушари|интегративн/i,
        note: "Таламус, восходящая активация, ЭЭГ и вызванные потенциалы: отдельного теста нет, покрытие фрагментарно — сводный тест по разделу и подраздел «ЭЭГ и ВП».",
      },
    ],
  },
  // Кровь и эндокринная система
  {
    section: "krov",
    file: "physiology-colloquium-krov-endokrin.json",
    topics: [
      {
        topicId: "blood-base",
        tests: [
          "224e3ed5-46df-428e-bcba-f8029ee98e88", // ФИЗИКО-ХИМИЧЕСКИЕ СВОЙСТВА КРОВИ, СОСТАВ И ФУНКЦИИ КРОВИ,
          "1be64d8d-46ed-47e5-a0fc-15106d2e7572", // КОЛЛОКВИУМ ПО РАЗДЕЛУ: ФИЗИОЛОГИЯ СИСТЕМЫ КРОВИ
        ],
        keywords: /кров[ьи]|гематокрит|буферн|плазм|белк[а-яё]* плазм|гемоглобин|гемолиз|осмотическ|онкотическ|СОЭ|рН|вязкост|внутренн[а-яё]* сред|электролит/i,
        note: "Состав крови, плазма и белки, буферы, гемоглобин, гемолиз: занятие по физико-химическим свойствам крови и коллоквиум по системе крови.",
      },
      {
        topicId: "cells",
        tests: [
          "b8e458de-3506-478b-aaeb-0966ee5572cd", // Физиология форменных элементов крови
        ],
        keywords: /эритроцит|лейкоцит|тромбоцит|эритрон|гемоглобин|лейкоцитарн[а-яё]* формул|гранулоцит|агранулоцит|иммунитет|фагоцит|лимфоцит|цветов[а-яё]* показател|гемограмма|клетк[а-яё]* крови/i,
        note: "Эритрон, лейкоцитарная формула, иммунитет: отдельное занятие по форменным элементам крови.",
      },
      {
        topicId: "hemostasis",
        tests: [
          "b9335f8b-8433-47fe-a262-fe34ad700d79", // ГРУППЫ КРОВИ. РЕЗУС-ФАКТОР. ФИЗИОЛОГИЯ ГЕМОСТАЗА
        ],
        keywords: /групп[а-яё]* крови|АВО|резус|агглютиноген|агглютинин|гемостаз|свертыван|свёртыван|тромбоцит|фибрин|коагуляц|гемокоагуляц|Оттенберг|переливан|плазменн[а-яё]* фактор|тромб/i,
        note: "Группы крови и резус, первичный и вторичный гемостаз: отдельное занятие.",
      },
      {
        topicId: "endocrine",
        tests: [
          "31cd905a-6a11-41ef-9638-ab4870d0fc3a", // ГУМОРАЛЬНАЯ РЕГУЛЯЦИЯ ФИЗИОЛОГИЧЕСКИХ ФУНКЦИЙ. ФИЗИОЛОГИЯ ЭНДОКРИННОЙ СИСТЕМЫ
        ],
        keywords: /гормон|эндокрин|гипофиз|тиреоид|тироксин|надпочечник|кортизол|альдостерон|адреналин|инсулин|глюкагон|паратирин|кальцитонин|эпифиз|тимус|вилочков|желез[а-яё]* внутренн/i,
        note: "Гуморальная регуляция, гипофиз, щитовидная железа, надпочечники, инсулин, кальциевый обмен: отдельное занятие.",
      },
    ],
  },
  // Дыхание и выделение
  {
    section: "dyhanie",
    file: "physiology-colloquium-dyhanie.json",
    topics: [
      {
        topicId: "external",
        tests: [
          "76a8d0c9-6423-41d5-babd-2284492159e7", // Занятие № 1 · Внешнее дыхание. Биомеханизм вдоха и выдоха. Методы исследования внешнего дыхания. Транспорт газов кровью.
        ],
        keywords: /дыхан|вдох|выдох|альвеол|плевральн|легочн|бронх|спирометр|спирограф|пневмотахометр|сурфактант|транспорт газов|оксигемоглобин|карбоангидраз|кислород|углекисл|газообмен|мертв[а-яё]* пространств|перфузи|парциальн|напряжени[а-яё]* кислород|минутн[а-яё]* объем|дыхательн[а-яё]* объем|емкост[а-яё]* легких|частота дыхани|инспираторн|экспираторн|обструкц|рестрикц/i,
        note: "Биомеханика вдоха и выдоха, объёмы и ёмкости, газообмен, транспорт газов — единственный опубликованный тест по внешнему дыханию (375 вопросов).",
      },
      {
        topicId: "regulation",
        tests: [
          "5ef07f07-413e-4962-bbba-9e52229c6dd0", // Механизмы ритмогенеза в дыхательном центре. Регуляция дыхания в разных экспериментальных условиях
        ],
        keywords: /дыхательн[а-яё]* центр|ритмогенез|бульбарн|пневмотаксическ|апнеистическ|Геринга|Брейера|хеморецептор|регуляци[а-яё]* дыхани|гипервентиляц|гиповентиляц|гипокси|гиперкапни|рСО2|рО2/i,
        note: "Дыхательный центр, ритмогенез, рефлексы Геринга—Брейера, хеморецепторы: отдельное занятие.",
      },
      {
        topicId: "kidney",
        tests: [
          "26843478-310b-4066-82c7-fcb7d4a76171", // Физиология выделительной системы
        ],
        keywords: /почк|нефрон|моч[аи]|фильтрац|реабсорбц|канальц|клубочков|осмоконцентр|поворотно-противоточн|мочеиспускан|РААС|ренин|альдостерон|антидиуретическ|вазопрессин|выделительн/i,
        note: "Нефрон, фильтрация, реабсорбция и секреция, осмоконцентрирование, мочеиспускание: отдельное занятие.",
      },
      {
        topicId: "integration",
        tests: [
          "e1ed767a-582f-4e23-ae3b-19d85c9bccd5", // по разделам: Физиология дыхания и выделения
        ],
        keywords: /гипервентиляц|гиповентиляц|Штанге|Генча|задержк[а-яё]* дыхани|РААС|ренин|ангиотензин|альдостерон|антидиуретическ|вазопрессин|водно-солев|компенсаторн|гипокси|гиперкапни/i,
        note: "Гипо- и гипервентиляция, пробы Штанге и с произвольной гипервентиляцией, РААС, АДГ: сводный тест по разделам дыхания и выделения, интегративные вопросы представлены точечно.",
      },
    ],
  },
  // Пищеварение, обмен и терморегуляция
  {
    section: "pishchevarenie",
    file: "physiology-colloquium-pishchevarenie.json",
    topics: [
      {
        topicId: "saliva",
        tests: [
          "6acf98b5-8bf9-437b-ab0a-59c109b43eb0", // Понятие о пищеварительном конвейере. Начальные этапы пищеварения. Пищеварение в ротовой полости
        ],
        keywords: /слюн|ротов[а-яё]* полост|ротов[а-яё]* жидкост|жеван|глотани|пищевод/i,
        note: "Пищеварительный конвейер, ротовая полость, слюна и жевание: занятие по начальным этапам пищеварения.",
      },
      {
        topicId: "stomach",
        tests: [
          "1bd13ebf-de45-4024-b7e4-a1d1733d402e", // Пищеварение в желудке и двенадцатиперстной кишке. Роль поджелудочной железы и печени в процессе пищеварения
        ],
        keywords: /желуд|гастрин|пепсин|солян[а-яё]* кислот|обкладочн|главн[а-яё]* клетк|фазы секреци|секреци[а-яё]* желудочн/i,
        note: "Желудочный сок, фазы секреции, гастрин, моторная функция желудка: занятие по желудку и двенадцатиперстной кишке.",
      },
      {
        topicId: "bile-pancreas",
        tests: [
          "1bd13ebf-de45-4024-b7e4-a1d1733d402e", // Пищеварение в желудке и двенадцатиперстной кишке. Роль поджелудочной железы и печени в процессе пищеварения
        ],
        keywords: /желч|печен|поджелудочн|панкреатическ|секретин|холецистокинин|панкреозимин|двенадцатиперстн|билирубин/i,
        note: "Желчь и печень, панкреатический сок, секретин и холецистокинин: то же занятие по желудку и двенадцатиперстной кишке.",
      },
      {
        topicId: "motility",
        tests: [
          "f451385f-f900-4702-85f9-94b3bc0f098b", // Пищеварение в тонком и толстом кишечнике. Всасывание в кишечнике,
          "24b89285-6eb6-4e6b-a4f3-3b2a25fdb458", // по разделам: Физиология пищеварения, обмена веществ и терморегуляции
        ],
        keywords: /моторик|перистальтик|сфинктер|жеван|дефекац|антиперистальтик|сегментац|тощ[а-яё]* кишечник|голодн[а-яё]* моторик|моторн[а-яё]* функци|сокращени[а-яё]* кишечник|эвакуац/i,
        note: "Моторика разбросана по темам: жевание и моторика желудка — в занятии по желудку, моторика кишечника — в занятии по тонкому/толстому кишечнику, общий обзор — в сводном тесте. Отдельного теста по моторике нет; полный банк раздела — «Общие вопросы физиологии пищеварения» (374 вопроса).",
      },
      {
        topicId: "digestion-stages",
        tests: [
          "f451385f-f900-4702-85f9-94b3bc0f098b", // Пищеварение в тонком и толстом кишечнике. Всасывание в кишечнике,
          "24b89285-6eb6-4e6b-a4f3-3b2a25fdb458", // по разделам: Физиология пищеварения, обмена веществ и терморегуляции
        ],
        keywords: /перевариван|пристеночн|мембранн[а-яё]* пищеварен|всасыван|гидролиз|амилаз|протеаз|липаз|перевар[а-яё]* белк|перевар[а-яё]* углевод|перевар[а-яё]* жир|полостн[а-яё]* пищеварен/i,
        note: "Этапы переваривания белков, жиров и углеводов и пристеночное пищеварение в малых тестах представлены фрагментарно; полный банк раздела — «Общие вопросы физиологии пищеварения» (374 вопроса).",
      },
      {
        topicId: "metabolism",
        tests: [
          "fc30bfa6-4a55-4a4a-a05b-a3924f930bb0", // Обмен веществ и энергии. Методы исследования основного и рабочего обмена. Физиология рационального питания
        ],
        keywords: /обмен веществ|энерг[а-яё]* обмен|основн[а-яё]* обмен|рабоч[а-яё]* обмен|калориметр|дыхательн[а-яё]* коэффици|азотист[а-яё]* баланс|валов[а-яё]* обмен|рацион|питани|энерготрат|энерг[а-яё]* баланс/i,
        note: "Основной и рабочий обмен, калориметрия, дыхательный коэффициент, азотистый баланс, рацион: отдельное занятие.",
      },
      {
        topicId: "nutrition-thermo",
        tests: [
          "fafb0a7b-27fb-476f-9f65-23a988d2702f", // Физиология терморегуляции,
          "fc30bfa6-4a55-4a4a-a05b-a3924f930bb0", // Обмен веществ и энергии. Методы исследования основного и рабочего обмена. Физиология рационального питания
        ],
        keywords: /питани|терморегуляц|теплопродукц|теплоотдач|температур|терморецептор|дрож|гипотерм|гипертерм|бурый жир|пойкило|гомойо|теплообмен|режим питания|витамин/i,
        note: "Терморегуляция — отдельное занятие; питание, рацион и энергобаланс — в занятии по обмену веществ.",
      },
    ],
  },
  // Сердечно-сосудистая система
  {
    section: "serdce",
    file: "physiology-colloquium-serdce.json",
    topics: [
      {
        topicId: "myocardium",
        tests: [
          "b4bbbbee-f8e2-43ad-874a-83c08a95e431", // Функциональные свойства сердечной мышцы. Природа автоматии сердца. Анализ сердечного цикла
        ],
        keywords: /миокард|автомати|кардиомиоцит|потенциал действия|возбудимост|сократимост|проводимост|Станниус|пейсмекер|атриовентрикулярн|синоатриальн|сердечн[а-яё]* мышц/i,
        note: "Свойства миокарда, автоматизм и опыт Станниуса, ПД кардиомиоцитов: занятие по свойствам сердечной мышцы.",
      },
      {
        topicId: "cycle",
        tests: [
          "b4bbbbee-f8e2-43ad-874a-83c08a95e431", // Функциональные свойства сердечной мышцы. Природа автоматии сердца. Анализ сердечного цикла,
          "4d86cbc2-3c79-40c8-af64-fa4b8df04cfe", // Физиология и регуляция регионарного кровотока. Коллоквиум по разделу: Физиология сердечно-сосудистой системы
        ],
        keywords: /сердечн[а-яё]* цикл|систол|диастол|клапан|ЭКГ|электрокардиограмм|поликардиограф|ФКГ|фонокардиограф|сфигмограмм|тоны сердца|зубец|интервал|кардиограмм/i,
        note: "Сердечный цикл и клапанный аппарат, тоны, ЭКГ/ФКГ: занятие по свойствам сердца и коллоквиум по ССС.",
      },
      {
        topicId: "output",
        tests: [
          "bff355be-3be0-4ee7-a135-79c6efce0031", // Регуляция деятельности сердца
        ],
        keywords: /систолическ[а-яё]* объем|ударн[а-яё]* объем|минутн[а-яё]* объем|МОК|Старлинг|Анреп|хроноинотроп|саморегуляц|гетерометрическ|гомеометрическ|объем кров|производительн[а-яё]* сердца/i,
        note: "Ударный и минутный объём, закон Франка—Старлинга, гетеро- и гомеометрическая саморегуляция: в занятии по регуляции сердца, отдельных вопросов немного.",
      },
      {
        topicId: "nervous",
        tests: [
          "bff355be-3be0-4ee7-a135-79c6efce0031", // Регуляция деятельности сердца
        ],
        keywords: /иннервац[а-яё]* сердца|вагус|блуждающ|симпатическ[а-яё]* нерв|парасимпатическ[а-яё]* нерв|внутрисердечн|рефлекс[а-яё]* сердца|депрессорн|прессорн|сердечн[а-яё]* рефлекс|кардиоингибиторн|кардиостимул/i,
        note: "Симпатическая и парасимпатическая иннервация, внутрисердечные и собственные рефлексы: занятие по регуляции сердца.",
      },
      {
        topicId: "humoral",
        tests: [
          "bff355be-3be0-4ee7-a135-79c6efce0031", // Регуляция деятельности сердца,
          "4d86cbc2-3c79-40c8-af64-fa4b8df04cfe", // Физиология и регуляция регионарного кровотока. Коллоквиум по разделу: Физиология сердечно-сосудистой системы
        ],
        keywords: /гуморальн|адреналин|норадреналин|тироксин|катехоламин|ацетилхолин|гистамин|серотонин|ионн[а-яё]* состав|кальци|гормон[а-яё]* сердца|глюкагон/i,
        note: "Адреналин, тироксин, ионы и другие гуморальные факторы представлены фрагментарно; полный банк раздела — «Банк тестовых заданий по физиологии ССС» (278 вопросов).",
      },
      {
        topicId: "vessels",
        tests: [
          "569476f3-e6c1-4da1-95d3-bfcc55b549ed", // Физиология кровеносных сосудов. Физиологические методы исследования гемодинамики
        ],
        keywords: /сосуд|артери|вен[аы]|капилляр|микроциркуляц|гемодинамик|пульс|сфигмограмм|лимф|тонус сосудов|вазоконстрикц|вазодилатац|кровоток|сопротивлени/i,
        note: "Отделы сосудистого русла, гемодинамика, микроциркуляция, лимфа, пульс: занятие по сосудам.",
      },
      {
        topicId: "pressure",
        tests: [
          "569476f3-e6c1-4da1-95d3-bfcc55b549ed", // Физиология кровеносных сосудов. Физиологические методы исследования гемодинамики,
          "4d86cbc2-3c79-40c8-af64-fa4b8df04cfe", // Физиология и регуляция регионарного кровотока. Коллоквиум по разделу: Физиология сердечно-сосудистой системы
        ],
        keywords: /артериальн[а-яё]* давлени|давлени[а-яё]* крови|гипертенз|гипотенз|ортостатическ|Коротков|Рива-Роччи|средн[а-яё]* давлени|пульсов[а-яё]* давлени|кровяное давлени|давлени[а-яё]* в артери/i,
        note: "Артериальное давление, способы измерения, ортостатика: в занятии по сосудам и коллоквиуме по ССС, отдельных вопросов немного.",
      },
    ],
  },
  // Сенсорные системы и ВНД
  {
    section: "sensornye",
    file: "physiology-colloquium-sensornye.json",
    topics: [
      {
        topicId: "sensory-general",
        tests: [
          "82616d5c-4629-4a5f-8c35-d3b8558983a4", // Общая физиология сенсорных систем.
        ],
        keywords: /сенсорн[а-яё]* систем|анализатор|рецептор|порог ощущени|адаптац[а-яё]* рецептор|конвергенц|дивергенц|кодирован|ощущени|восприяти/i,
        note: "Отделы анализатора, пороги, адаптация, кодирование: отдельный тест по общей физиологии сенсорных систем.",
      },
      {
        topicId: "somatosensory",
        tests: [
          "c32fc298-2109-4ecf-84ae-7c4bda2b090d", // Физиология соматосенсорной, вкусовой и обонятельной систем человека,
          "85ebcd2e-57e4-4cee-aeee-6eb130c76fe9", // Частная физиология сенсорных систем.
        ],
        keywords: /соматосенсорн|тактильн|температурн[а-яё]* чувствительн|болев|ноцицепт|проприоцепт|экстероцепт|интероцепт|задн[а-яё]* рога|спинно-таламическ|Голля|Бурдаха|чувствительност/i,
        note: "Соматосенсорная и болевая системы: занятие по соматосенсорной/вкусовой/обонятельной системам и «Частная физиология сенсорных систем».",
      },
      {
        topicId: "taste-smell",
        tests: [
          "c32fc298-2109-4ecf-84ae-7c4bda2b090d", // Физиология соматосенсорной, вкусовой и обонятельной систем человека,
          "85ebcd2e-57e4-4cee-aeee-6eb130c76fe9", // Частная физиология сенсорных систем.
        ],
        keywords: /вкусов|вкус|густометр|обонятельн|обоняни|ольфактометр|хеморецептор|язык|запах/i,
        note: "Вкус и обоняние идут блоком в тех же двух тестах; отдельных вопросов немного.",
      },
      {
        topicId: "vision",
        tests: [
          "b609a2b9-ee6e-4bd7-9860-32396538d5d0", // Физиология зрительной, слуховой и вестибулярной сенсорных систем человека,
          "85ebcd2e-57e4-4cee-aeee-6eb130c76fe9", // Частная физиология сенсорных систем.
        ],
        keywords: /зрительн|глаз|сетчатк|колбочк|палочк|рефракц|аккомодац|острот[а-яё]* зрени|пол[а-яё]* зрени|цветов[а-яё]* зрени|зрачок|роговиц|хрусталик|бинокулярн|офтальмо/i,
        note: "Отделы зрительной системы, рефракция и аккомодация, поле и острота зрения, цветовое зрение: занятие по зрительной/слуховой/вестибулярной системам и «Частная физиология сенсорных систем».",
      },
      {
        topicId: "hearing-vestibular",
        tests: [
          "b609a2b9-ee6e-4bd7-9860-32396538d5d0", // Физиология зрительной, слуховой и вестибулярной сенсорных систем человека,
          "85ebcd2e-57e4-4cee-aeee-6eb130c76fe9", // Частная физиология сенсорных систем.
        ],
        keywords: /слухов|звук|ухо|уха|кортиев|улитк|вестибулярн|отолит|ампул|полукружн|бинауральн|звукопровед|звуковосприят|децибел|частот[а-яё]* звук/i,
        note: "Звукопроведение и звуковосприятие, бинауральный слух, отолитовый и ампулярный аппараты: те же два теста.",
      },
      {
        topicId: "vnd-reflex",
        tests: [
          "6f2b0532-dfd0-40f9-97da-23419376b2a7", // Врожденные и приобретенные формы поведения. Физиология условных рефлексов
        ],
        keywords: /условн[а-яё]* рефлекс|безусловн[а-яё]* рефлекс|инстинкт|временн[а-яё]* связ|торможени[а-яё]* условн|угасательн|дифференцировочн|условн[а-яё]* тормоз|выработк[а-яё]* условн|подкреплен/i,
        note: "Безусловные и условные рефлексы, правила выработки, виды торможения: отдельное занятие по ВНД.",
      },
      {
        topicId: "vnd-personality",
        tests: [
          "2189d2ee-6da5-407c-b5ef-44cb3da253bd", // Психофизиологические особенности личности и поведения человека
        ],
        keywords: /сигнальн[а-яё]* систем|тип[а-яё]* ВНД|темперамент|эмоци|сон|сна|сновидени|внимани|мышлени|сознани|функциональн[а-яё]* асимметри|речь|памят|психофизиолог/i,
        note: "Сигнальные системы, типы ВНД, внимание, эмоции, сон: отдельное занятие по психофизиологии личности.",
      },
    ],
  },
];

function readEnv() {
  const envPath = path.join(ROOT, ".env.local");
  const env = {};
  if (!fs.existsSync(envPath)) return env;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = /^([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(line.trim());
    if (!m) continue;
    env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, "");
  }
  return env;
}

const env = { ...readEnv(), ...process.env };
const DB_URL = env.DB_URL || env.CLOUDFLARE_HYPERDRIVE || env.SUPABASE_DB_URL || env.POSTGRES_URL;
if (!DB_URL) {
  console.error("Нет строки подключения: ожидалась DB_URL/CLOUDFLARE_HYPERDRIVE/SUPABASE_DB_URL в .env.local");
  process.exit(1);
}

const client = new pg.Client({
  connectionString: DB_URL.replace(/[?&]sslmode=[^&]*/g, "").replace(/[?&]ssl=[^&]*/g, ""),
  ssl: { rejectUnauthorized: false },
  options: "-c default_transaction_read_only=on",
});

const problems = [];
const fail = (message) => problems.push(message);

await client.connect();

const subject = (
  await client.query("select id from public.subjects where slug = $1 order by id limit 1", [SUBJECT_SLUG])
).rows[0];
if (!subject) {
  console.error(`Предмет «${SUBJECT_SLUG}» не найден в public.subjects`);
  await client.end();
  process.exit(1);
}

/** Опубликованные неархивные тесты предмета: id → { title, links, visible }. */
const tests = new Map(
  (
    await client.query(
      `select t.id,
              t.title,
              (select count(distinct tq.question_id)
                 from public.test_questions tq
                where tq.test_id = t.id)::int as links,
              (select count(distinct tq.question_id)
                 from public.test_questions tq
                 join public.questions q on q.id = tq.question_id
                where tq.test_id = t.id
                  and q.is_published
                  and q.archived_at is null)::int as visible
         from public.tests t
        where t.subject_id = $1
          and t.is_published
          and t.archived_at is null`,
      [subject.id]
    )
  ).rows.map((row) => [row.id, row])
);

/** Тексты вопросов по тестам — для эвристики релевантности. */
const textsByTest = new Map();
for (const row of (
  await client.query(
    `select t.id as test_id, q.text
       from public.tests t
       join public.test_questions tq on tq.test_id = t.id
       join public.questions q on q.id = tq.question_id
      where t.subject_id = $1
        and t.is_published
        and t.archived_at is null`,
    [subject.id]
  )
).rows) {
  const list = textsByTest.get(row.test_id) ?? [];
  list.push(row.text || "");
  textsByTest.set(row.test_id, list);
}

function readSectionTopics(fileName) {
  const full = path.join(DATA_DIR, fileName);
  if (!fs.existsSync(full)) {
    fail(`нет файла раздела ${fileName}`);
    return new Map();
  }
  const parsed = JSON.parse(fs.readFileSync(full, "utf8"));
  return new Map((parsed.topics ?? []).map((topic) => [String(topic.id), topic]));
}

function relevantCount(testId, keywords) {
  const texts = textsByTest.get(testId) ?? [];
  let hit = 0;
  for (const text of texts) if (keywords.test(text)) hit += 1;
  return hit;
}

const picked = [];

for (const section of SECTIONS) {
  const topicsInFile = readSectionTopics(section.file);
  if (!topicsInFile.size) continue;
  const seen = new Set();

  for (const topic of section.topics) {
    const source = topicsInFile.get(topic.topicId);
    if (!source) {
      fail(`${section.section}/${topic.topicId}: такого topicId нет в ${section.file}`);
      continue;
    }
    if (seen.has(topic.topicId)) {
      fail(`${section.section}/${topic.topicId}: тема описана в карте дважды`);
      continue;
    }
    seen.add(topic.topicId);

    const entries = [];
    let relevantTotal = 0;
    for (const testId of topic.tests) {
      const test = tests.get(testId);
      if (!test) {
        fail(`${section.section}/${topic.topicId}: тест ${testId} не опубликован или не существует`);
        continue;
      }
      const relevant = relevantCount(testId, topic.keywords);
      relevantTotal += relevant;
      entries.push({ id: testId, title: test.title, questions: test.links, relevant, visible: test.visible });
    }

    const questionsTotal = entries.reduce((acc, entry) => acc + entry.questions, 0);
    const visibleTotal = entries.reduce((acc, entry) => acc + entry.visible, 0);
    const hiddenPart =
      visibleTotal === questionsTotal
        ? ""
        : ` Опубликовано (видно в подготовке) ${visibleTotal} из ${questionsTotal} вопросов.`;
    const coverageNote =
      entries.length === 0
        ? `${topic.note} Подходящих опубликованных тестов в банке нет — тема остаётся без теста.`
        : `${topic.note} По ключевым словам темы релевантно ${relevantTotal} из ${questionsTotal} вопросов.${hiddenPart}`;

    picked.push({
      topicId: topic.topicId,
      section: section.section,
      title: String(source.title || topic.topicId),
      colloquiumQuestions: String(source.range || ""),
      tests: entries.map(({ id, title, questions }) => ({ id, title, questions })),
      coverageNote,
    });
  }

  const known = new Set(section.topics.map((topic) => topic.topicId));
  for (const id of topicsInFile.keys()) {
    if (!known.has(id)) fail(`${section.file}: тема ${id} не описана в карте`);
  }
}

// Пять исходных тем сохраняем как есть (проверяем только актуальность questions).
const previous = fs.existsSync(OUT_FILE) ? JSON.parse(fs.readFileSync(OUT_FILE, "utf8")) : { topics: [] };
const baseTopics = [];
for (const topicId of BASE_TOPIC_IDS) {
  const entry = (previous.topics ?? []).find((topic) => topic.topicId === topicId);
  if (!entry) {
    fail(`в исходной карте нет темы ${topicId}`);
    continue;
  }
  const entries = (entry.tests ?? []).map((test) => {
    const live = tests.get(test.id);
    if (!live) {
      fail(`${topicId}: тест ${test.id} больше не опубликован`);
      return test;
    }
    return { ...test, questions: live.links };
  });
  baseTopics.push({ ...entry, tests: entries });
}

// Записи прошлых запусков пересобираются из SECTIONS; устаревшая тема в файле —
// признак того, что карту правили руками, и её нельзя молча потерять.
const knownNew = new Set(picked.map((topic) => `${topic.section}/${topic.topicId}`));
for (const topic of (previous.topics ?? []).filter((item) => !BASE_TOPIC_IDS.includes(item.topicId))) {
  const key = `${topic.section}/${topic.topicId}`;
  if (!topic.section) fail(`в карте тема ${topic.topicId} без поля section`);
  else if (!knownNew.has(key)) fail(`в карте устаревшая тема ${key} — её нет в SECTIONS`);
}

// topicId уникален внутри раздела, но может совпасть между разделами: у ЦНС и
// дыхания четвёртая тема обеих методичек называется «integration». Пара
// (section, topicId) остаётся уникальной, поэтому раздел пишется в записи.
const duplicateIds = picked
  .map((topic) => `${topic.section}/${topic.topicId}`)
  .filter((key, index, all) => all.indexOf(key) !== index);
if (duplicateIds.length) {
  fail(`тема описана дважды: ${[...new Set(duplicateIds)].join(", ")}`);
}
const sameIdDifferentSection = [...new Set(picked.map((topic) => topic.topicId))].filter(
  (id) => picked.filter((topic) => topic.topicId === id).length > 1
);
for (const id of sameIdDifferentSection) {
  console.warn(
    `ПРЕДУПРЕЖДЕНИЕ: topicId «${id}» встречается в разных разделах — различайте записи по полю section`
  );
}

if (problems.length) {
  for (const problem of problems) console.error(`ОШИБКА: ${problem}`);
  await client.end();
  process.exit(1);
}

const megaMix = EXTEND_MEGA_MIX
  ? {
      tests: [...new Set([...baseTopics, ...picked].flatMap((topic) => topic.tests.map((test) => test.id)))],
      questions: 0,
    }
  : previous.megaMix ?? { tests: [], questions: 0 };

if (!EXTEND_MEGA_MIX && !previous.megaMix) {
  console.warn("ПРЕДУПРЕЖДЕНИЕ: в прежней карте не было megaMix — микс остаётся пустым");
}

if (EXTEND_MEGA_MIX) {
  megaMix.questions = (
    await client.query(
      `select count(distinct tq.question_id)::int as n
         from public.test_questions tq
         join public.questions q on q.id = tq.question_id
        where tq.test_id = any($1::uuid[])
          and q.is_published
          and q.archived_at is null`,
      [megaMix.tests]
    )
  ).rows[0].n;
}

await client.end();

const payloadBase = {
  subject: SUBJECT_SLUG,
  topics: [...baseTopics, ...picked],
  megaMix,
};

let onDisk = null;
if (fs.existsSync(OUT_FILE)) {
  try {
    onDisk = JSON.parse(fs.readFileSync(OUT_FILE, "utf8"));
  } catch {
    console.warn("ПРЕДУПРЕЖДЕНИЕ: файл карты битый, generatedAt будет обновлён");
  }
}
const sameAsDisk = onDisk && JSON.stringify({ ...onDisk, generatedAt: undefined }) === JSON.stringify({ ...payloadBase, generatedAt: undefined });
const generatedAt = sameAsDisk && onDisk.generatedAt ? onDisk.generatedAt : new Date().toISOString();
const payload = { ...payloadBase, generatedAt };
const json = JSON.stringify(payload, null, 2) + "\n";

if (CHECK_ONLY) {
  for (const problem of problems) console.error(`ОШИБКА: ${problem}`);
  console.log(`${sameAsDisk ? "OK" : "РАСХОЖДЕНИЕ"}: ${path.relative(ROOT, OUT_FILE)}`);
  process.exit(sameAsDisk ? 0 : 1);
}

if (WRITE) fs.writeFileSync(OUT_FILE, json, "utf8");

console.table(
  [...baseTopics, ...picked].map((topic) => ({
    раздел: topic.section ?? "vozbudimye",
    тема: `${topic.title} (${topic.colloquiumQuestions})`,
    тесты: topic.tests.length,
    вопросов: topic.tests.reduce((acc, test) => acc + test.questions, 0),
  }))
);
console.log(`Тем в карте: ${baseTopics.length + picked.length} (новых ${picked.length})`);
console.log(`${WRITE ? "Записано" : "DRY-RUN, файл не записан"}: ${path.relative(ROOT, OUT_FILE)}`);
