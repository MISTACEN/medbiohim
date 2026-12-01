import type { Mechanism } from "./types";

/**
 * Классика курса: механизмы, которые спрашивают на контрольных.
 * Координаты — учебная схема (не RDKit), но стрелки привязаны к атомам и связям,
 * поэтому схему можно двигать, не теряя смысла.
 *
 * Правила данных, которые проверяют тесты:
 * - в каждом шаге есть атомы и связи, стрелки ссылаются только на них;
 * - у каждого шага есть точка на энергопрофиле (stepId);
 * - заряд и число неподелённых пар соответствуют состоянию именно этого шага,
 *   а не соседнего: в исходном галогеналкане углерод нейтрален, у Br⁻ четыре
 *   пары, у аренониевого иона sp³-углерод без заряда.
 */

const sn2: Mechanism = {
  id: "sn2",
  name: "SN2 · бимолекулярное замещение",
  reactionSummary: "HO⁻ + CH₃Br → CH₃OH + Br⁻",
  kind: "substitution",
  steps: [
    {
      id: "sn2-1",
      title: "Атака нуклеофила с тыла",
      description:
        "Пара электронов HO⁻ идёт на углерод со стороны, противоположной уходящей группе. Одновременно связь C–Br рвётся и уходит к брому: процесс синхронный, промежуточного карбокатиона нет.",
      note: "Переходное состояние: углерод пентакоординационен, связи C–O и C–Br частичные",
      effects: [
        { key: "o-minus", atomId: "o", note: "нуклеофил отдаёт пару" },
        { key: "br", atomId: "br", note: "−I делает углерод электрофильным" },
      ],
      atoms: [
        { id: "o", label: "HO⁻", x: 70, y: 150, charge: "−", lonePairs: 3 },
        { id: "c", label: "C", x: 240, y: 150 },
        { id: "br", label: "Br", x: 400, y: 150, lonePairs: 3 },
        { id: "h1", label: "H", x: 240, y: 78 },
        { id: "h2", label: "H", x: 300, y: 210 },
        { id: "h3", label: "H", x: 180, y: 210 },
      ],
      bonds: [
        { id: "c-br", from: "c", to: "br", order: 1, status: "breaking" },
        { id: "c-h1", from: "c", to: "h1", order: 1 },
        { id: "c-h2", from: "c", to: "h2", order: 1 },
        { id: "c-h3", from: "c", to: "h3", order: 1 },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { atomId: "o" }, to: { atomId: "c" }, curvature: 0.28, label: "пара e⁻" },
        { id: "a2", type: "curly", from: { bondId: "c-br" }, to: { atomId: "br" }, curvature: -0.32, label: "связь → Br" },
      ],
    },
    {
      id: "sn2-2",
      title: "Продукты: инверсия Уолдена",
      description:
        "Нуклеофил встал на место уходящей группы, три водорода «вывернулись» на другую сторону — конфигурация центра инвертирована. Br⁻ ушёл с парой электронов.",
      atoms: [
        { id: "o", label: "OH", x: 110, y: 150 },
        { id: "c", label: "C", x: 240, y: 150 },
        { id: "br", label: "Br⁻", x: 410, y: 150, charge: "−", lonePairs: 4 },
        { id: "h1", label: "H", x: 240, y: 222 },
        { id: "h2", label: "H", x: 180, y: 88 },
        { id: "h3", label: "H", x: 300, y: 88 },
      ],
      bonds: [
        { id: "c-o", from: "c", to: "o", order: 1, status: "forming" },
        { id: "c-h1", from: "c", to: "h1", order: 1 },
        { id: "c-h2", from: "c", to: "h2", order: 1 },
        { id: "c-h3", from: "c", to: "h3", order: 1 },
      ],
      arrows: [],
    },
  ],
  energy: [
    { label: "исходные", energy: 0 },
    { label: "переходное состояние", energy: 90, stepId: "sn2-1" },
    { label: "продукты", energy: -20, stepId: "sn2-2" },
  ],
  energyNote: "один горб",
  provenance: {
    source: "Травень В. Ф. Органическая химия, т. 1–2",
    note: "Один горб — признак согласованного SN2: атака и уход группы идут одновременно",
  },
};

const sn1: Mechanism = {
  id: "sn1",
  name: "SN1 · мономолекулярное замещение",
  reactionSummary: "(CH₃)₃C–Br + H₂O → (CH₃)₃C–OH + HBr",
  kind: "substitution",
  steps: [
    {
      id: "sn1-1",
      title: "Ионизация: уход Br⁻",
      description:
        "Связь C–Br рвётся гетеролитически: пара электронов уходит к брому, углерод остаётся с пустой p-орбиталью. Плоский карбокатион — интермедиат; чем он устойчивее, тем легче идёт SN1 (поэтому трет-бутил, а не метил).",
      note: "Медленная, лимитирующая стадия. Три алкила дают {{eff:tbu}} — катион устойчив",
      effects: [{ key: "tbu", atomId: "c", note: "три алкила стабилизируют катион" }],
      atoms: [
        { id: "c", label: "C", x: 230, y: 150 },
        { id: "me1", label: "CH₃", x: 230, y: 62 },
        { id: "me2", label: "CH₃", x: 150, y: 205 },
        { id: "me3", label: "CH₃", x: 310, y: 205 },
        { id: "br", label: "Br", x: 380, y: 150, lonePairs: 3 },
      ],
      bonds: [
        { id: "c-br", from: "c", to: "br", order: 1, status: "breaking" },
        { id: "c-me1", from: "c", to: "me1", order: 1 },
        { id: "c-me2", from: "c", to: "me2", order: 1 },
        { id: "c-me3", from: "c", to: "me3", order: 1 },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { bondId: "c-br" }, to: { atomId: "br" }, curvature: -0.3, label: "e⁻ к Br" },
      ],
    },
    {
      id: "sn1-2",
      title: "Карбокатион и атака нуклеофила",
      description:
        "Вода атакует плоский карбокатион с любой стороны — поэтому получается смесь энантиомеров, а не чистая инверсия, как в SN2. Br⁻ уже ушёл и держится в растворе противоионом.",
      note: "sp²-углерод плоский: обе стороны равнодоступны, стереохимия продукта не задана",
      atoms: [
        { id: "c", label: "C", x: 230, y: 150, charge: "+" },
        { id: "me1", label: "CH₃", x: 230, y: 62 },
        { id: "me2", label: "CH₃", x: 150, y: 205 },
        { id: "me3", label: "CH₃", x: 310, y: 205 },
        { id: "o", label: "H₂O", x: 90, y: 150, lonePairs: 2 },
        { id: "br", label: "Br⁻", x: 400, y: 150, charge: "−", lonePairs: 4 },
      ],
      bonds: [
        { id: "c-me1", from: "c", to: "me1", order: 1 },
        { id: "c-me2", from: "c", to: "me2", order: 1 },
        { id: "c-me3", from: "c", to: "me3", order: 1 },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { atomId: "o" }, to: { atomId: "c" }, curvature: 0.3, label: "пара e⁻" },
      ],
    },
    {
      id: "sn1-3",
      title: "Продукт: спирт после переноса протона",
      description:
        "Получился оксониевый ион; отдав протон растворителю, он превращается в трет-бутанол. Карбокатион не сохраняется — это интермедиат.",
      note: "Быстрая стадия: основание (ещё одна молекула воды) снимает протон с кислорода",
      atoms: [
        { id: "c", label: "C", x: 230, y: 150 },
        { id: "me1", label: "CH₃", x: 230, y: 62 },
        { id: "me2", label: "CH₃", x: 150, y: 205 },
        { id: "me3", label: "CH₃", x: 310, y: 205 },
        { id: "o", label: "OH", x: 90, y: 150 },
        { id: "h3o", label: "H₃O⁺", x: 90, y: 60, charge: "+", lonePairs: 1 },
        { id: "br", label: "Br⁻", x: 400, y: 150, charge: "−", lonePairs: 4 },
      ],
      bonds: [
        { id: "c-o", from: "c", to: "o", order: 1, status: "forming" },
        { id: "c-me1", from: "c", to: "me1", order: 1 },
        { id: "c-me2", from: "c", to: "me2", order: 1 },
        { id: "c-me3", from: "c", to: "me3", order: 1 },
      ],
      arrows: [],
    },
  ],
  energy: [
    { label: "исходные", energy: 0 },
    { label: "TS ионизации", energy: 85, stepId: "sn1-1" },
    { label: "катион", energy: 55, stepId: "sn1-2" },
    { label: "TS атаки", energy: 62, stepId: "sn1-3" },
    { label: "продукт", energy: -25, stepId: "sn1-3" },
  ],
  energyNote: "два горба и интермедиат",
  provenance: {
    source: "Травень В. Ф. Органическая химия, т. 1–2",
    note: "Ионизация — медленная стадия; между двумя горбами лежит «яма» карбокатиона",
  },
};

const ade: Mechanism = {
  id: "ade-propene-hbr",
  name: "AdE · гидробромирование пропена",
  reactionSummary: "CH₃–CH=CH₂ + HBr → CH₃–CHBr–CH₃",
  kind: "addition",
  steps: [
    {
      id: "ade-1",
      title: "Протонирование: π-связь даёт электроны",
      description:
        "HBr поляризован (Hδ+/Brδ−): протон принимает π-электроны двойной связи. Водород идёт к концевому CH₂ — к углероду с бóльшим числом водородов. Поэтому положительный заряд возникает на среднем, вторичном углероде C2, а не на первичном C1. Это и есть правило Марковникова.",
      note: "Если бы H⁺ встал на C2, катион оказался бы на концевом C1 (первичный) — менее устойчив, такой путь не реализуется. Направление задаёт {{eff:ch3}}",
      effects: [
        { key: "ch3", atomId: "c3", note: "+I и гиперконъюгация стабилизируют вторичный катион у C2" },
      ],
      atoms: [
        { id: "h", label: "H", x: 80, y: 100 },
        { id: "br", label: "Br", x: 80, y: 235, lonePairs: 3 },
        { id: "c1", label: "CH₂", x: 200, y: 150 },
        { id: "c2", label: "CH", x: 320, y: 150 },
        { id: "c3", label: "CH₃", x: 430, y: 110 },
      ],
      bonds: [
        { id: "h-br", from: "h", to: "br", order: 1, status: "breaking" },
        { id: "c1-c2", from: "c1", to: "c2", order: 2, status: "breaking" },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { bondId: "h-br" }, to: { atomId: "br" }, curvature: 0.3, label: "e⁻ к Br" },
        { id: "a2", type: "curly", from: { bondId: "c1-c2" }, to: { atomId: "h" }, curvature: -0.35, label: "π e⁻ к H⁺" },
      ],
    },
    {
      id: "ade-2",
      title: "Вторичный карбокатион",
      description:
        "Протон уже на C1, π-связь израсходована. У C2 осталось три σ-связи и пустая p-орбиталь: это вторичный карбокатион. Br⁻ пока свободен.",
      note: "Карбокатион — интермедиат: именно его устойчивость определяет направление присоединения",
      atoms: [
        { id: "c1", label: "CH₃", x: 190, y: 150 },
        { id: "h1", label: "H", x: 190, y: 72 },
        { id: "c2", label: "CH", x: 310, y: 150, charge: "+" },
        { id: "c3", label: "CH₃", x: 430, y: 110 },
        { id: "br", label: "Br⁻", x: 80, y: 235, charge: "−", lonePairs: 4 },
      ],
      bonds: [
        { id: "c1-h1", from: "c1", to: "h1", order: 1, status: "forming" },
        { id: "c1-c2", from: "c1", to: "c2", order: 1 },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
      ],
      arrows: [],
    },
    {
      id: "ade-3",
      title: "Атака Br⁻ по карбокатиону",
      description:
        "Бромид-ион отдаёт пару электронов на вторичный углерод. Новый заместитель встаёт туда, где был катион, — к C2, а не к концевому C1.",
      note: "Карбокатион плоский, Br⁻ может подойти с любой стороны — стереохимия не контролируется",
      atoms: [
        { id: "c1", label: "CH₃", x: 190, y: 150 },
        { id: "h1", label: "H", x: 190, y: 72 },
        { id: "c2", label: "CH", x: 310, y: 150, charge: "+" },
        { id: "c3", label: "CH₃", x: 430, y: 110 },
        { id: "br", label: "Br⁻", x: 310, y: 255, charge: "−", lonePairs: 4 },
      ],
      bonds: [
        { id: "c1-h1", from: "c1", to: "h1", order: 1 },
        { id: "c1-c2", from: "c1", to: "c2", order: 1 },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
        { id: "c2-br", from: "c2", to: "br", order: 1, status: "forming" },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { atomId: "br" }, to: { atomId: "c2" }, curvature: 0.3, label: "пара e⁻" },
      ],
    },
    {
      id: "ade-4",
      title: "Продукт: 2-бромпропан",
      description:
        "Бром стоит на среднем углероде — это марковниковский продукт CH₃–CHBr–CH₃. Присоединение HBr к пропену даёт именно 2-бромпропан, а не 1-бромпропан.",
      atoms: [
        { id: "c1", label: "CH₃", x: 180, y: 150 },
        { id: "c2", label: "CH", x: 310, y: 150 },
        { id: "c3", label: "CH₃", x: 430, y: 110 },
        { id: "br", label: "Br", x: 310, y: 255 },
      ],
      bonds: [
        { id: "c1-c2", from: "c1", to: "c2", order: 1 },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
        { id: "c2-br", from: "c2", to: "br", order: 1, status: "forming" },
      ],
      arrows: [],
    },
  ],
  energy: [
    { label: "исходные", energy: 0 },
    { label: "TS протонирования", energy: 55, stepId: "ade-1" },
    { label: "карбокатион", energy: 40, stepId: "ade-2" },
    { label: "TS атаки Br⁻", energy: 48, stepId: "ade-3" },
    { label: "продукт", energy: -30, stepId: "ade-4" },
  ],
  energyNote: "два горба: протонирование и атака Br⁻, между ними карбокатион",
  provenance: {
    source: "Травень В. Ф. Органическая химия, т. 1–2",
    note: "Электрофильное присоединение (AdE) идёт через карбокатион; направление — по Марковникову",
  },
};

const anCarbonyl: Mechanism = {
  id: "an-carbonyl",
  name: "Aₙ · присоединение к C=O",
  reactionSummary: "CN⁻ + R₂C=O → R₂C(O⁻)CN → R₂C(OH)CN",
  kind: "addition",
  steps: [
    {
      id: "an-1",
      title: "Нуклеофил идёт на карбонильный углерод",
      description:
        "Карбонильный углерод электрофилен: связь C=O поляризована, на кислороде частичный минус. Нуклеофил отдаёт пару на углерод, π-связь уходит на кислород — тот становится алкоксидом.",
      note: "Плоский sp²-углерод превращается в тетраэдрический sp³. Причина электрофильности — {{eff:carbonyl}}",
      effects: [{ key: "carbonyl", atomId: "c", note: "на углероде частичный плюс" }],
      atoms: [
        { id: "cn", label: "CN⁻", x: 80, y: 150, charge: "−", lonePairs: 1 },
        { id: "c", label: "C", x: 240, y: 150 },
        { id: "o", label: "O", x: 330, y: 80 },
        { id: "r1", label: "R", x: 240, y: 55 },
        { id: "r2", label: "R", x: 240, y: 245 },
      ],
      bonds: [
        { id: "c-o", from: "c", to: "o", order: 2, status: "breaking" },
        { id: "c-r1", from: "c", to: "r1", order: 1 },
        { id: "c-r2", from: "c", to: "r2", order: 1 },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { atomId: "cn" }, to: { atomId: "c" }, curvature: 0.3, label: "пара e⁻" },
        { id: "a2", type: "curly", from: { bondId: "c-o" }, to: { atomId: "o" }, curvature: 0.35, label: "π e⁻" },
      ],
    },
    {
      id: "an-2",
      title: "Тетраэдрический интермедиат (алкоксид)",
      description:
        "Получился алкоксид: кислород с минусом, углерод с четырьмя σ-связями. Это интермедиат; дальше идёт быстрая передача протона.",
      note: "Углерод стал sp³ — плоский карбонил превратился в тетраэдр",
      atoms: [
        { id: "cn", label: "CN", x: 110, y: 150 },
        { id: "c", label: "C", x: 240, y: 150 },
        { id: "o", label: "O⁻", x: 330, y: 80, charge: "−", lonePairs: 3 },
        { id: "r1", label: "R", x: 240, y: 55 },
        { id: "r2", label: "R", x: 240, y: 245 },
      ],
      bonds: [
        { id: "c-cn", from: "c", to: "cn", order: 1, status: "forming" },
        { id: "c-o", from: "c", to: "o", order: 1 },
        { id: "c-r1", from: "c", to: "r1", order: 1 },
        { id: "c-r2", from: "c", to: "r2", order: 1 },
      ],
      arrows: [],
    },
    {
      id: "an-3",
      title: "Протонирование кислорода",
      description:
        "Протон приходит от воды или от HCN: неподелённая пара кислорода образует связь O–H. Стадия быстрая, и весь процесс в целом обратим.",
      note: "Кислород отдаёт пару на протон — это уже не атака по углероду",
      atoms: [
        { id: "cn", label: "CN", x: 110, y: 150 },
        { id: "c", label: "C", x: 240, y: 150 },
        { id: "o", label: "O⁻", x: 330, y: 80, charge: "−", lonePairs: 3 },
        { id: "r1", label: "R", x: 240, y: 55 },
        { id: "r2", label: "R", x: 240, y: 245 },
        { id: "h", label: "H⁺", x: 420, y: 120, charge: "+" },
      ],
      bonds: [
        { id: "c-cn", from: "c", to: "cn", order: 1 },
        { id: "c-o", from: "c", to: "o", order: 1 },
        { id: "c-r1", from: "c", to: "r1", order: 1 },
        { id: "c-r2", from: "c", to: "r2", order: 1 },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { atomId: "o" }, to: { atomId: "h" }, curvature: 0.3, label: "пара e⁻ к H⁺" },
      ],
    },
    {
      id: "an-4",
      title: "Продукт: циангидрин",
      description:
        "Протон закрепился на кислороде — получился циангидрин. Реакция обратима: именно поэтому циангидрины используют как защиту карбонильной группы.",
      atoms: [
        { id: "cn", label: "CN", x: 110, y: 150 },
        { id: "c", label: "C", x: 240, y: 150 },
        { id: "o", label: "OH", x: 330, y: 80 },
        { id: "r1", label: "R", x: 240, y: 55 },
        { id: "r2", label: "R", x: 240, y: 245 },
      ],
      bonds: [
        { id: "c-cn", from: "c", to: "cn", order: 1 },
        { id: "c-o", from: "c", to: "o", order: 1 },
        { id: "c-r1", from: "c", to: "r1", order: 1 },
        { id: "c-r2", from: "c", to: "r2", order: 1 },
      ],
      arrows: [],
    },
  ],
  energy: [
    { label: "исходные", energy: 0 },
    { label: "TS атаки", energy: 45, stepId: "an-1" },
    { label: "алкоксид", energy: -5, stepId: "an-2" },
    { label: "протонирование", energy: 15, stepId: "an-3" },
    { label: "циангидрин", energy: -35, stepId: "an-4" },
  ],
  energyNote: "один горб: нуклеофильная атака; протонирование быстрое",
  provenance: {
    source: "Травень В. Ф. Органическая химия, т. 1–2",
    note: "Нуклеофильное присоединение Aₙ: карбонил → тетраэдрический алкоксид → циангидрин",
  },
};

const seAr: Mechanism = {
  id: "sear-nitration",
  name: "SEAr · нитрование бензола",
  reactionSummary: "C₆H₆ + HNO₃ (H₂SO₄) → C₆H₅NO₂ + H₂O",
  kind: "aromatic",
  steps: [
    {
      id: "sear-1",
      title: "Электрофил NO₂⁺ атакует кольцо",
      description:
        "Нитрующая смесь даёт сильный электрофил NO₂⁺. Два π-электрона кольца образуют связь с ним; у атакованного углерода появляется четвёртая σ-связь, и ароматичность временно теряется.",
      note: "Электрофил получают в смеси HNO₃ + H₂SO₄: HNO₃ + 2 H₂SO₄ → NO₂⁺ + H₃O⁺ + 2 HSO₄⁻",
      atoms: [
        { id: "c1", label: "C", x: 200, y: 60 },
        { id: "c2", label: "C", x: 284, y: 108 },
        { id: "c3", label: "C", x: 284, y: 195 },
        { id: "c4", label: "C", x: 200, y: 243 },
        { id: "c5", label: "C", x: 116, y: 195 },
        { id: "c6", label: "C", x: 116, y: 108 },
        { id: "h", label: "H", x: 392, y: 244 },
        { id: "n", label: "NO₂⁺", x: 420, y: 160, charge: "+" },
      ],
      bonds: [
        { id: "c1-c2", from: "c1", to: "c2", order: 2 },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
        { id: "c3-c4", from: "c3", to: "c4", order: 2 },
        { id: "c4-c5", from: "c4", to: "c5", order: 1 },
        { id: "c5-c6", from: "c5", to: "c6", order: 2 },
        { id: "c6-c1", from: "c6", to: "c1", order: 1 },
        { id: "c3-h", from: "c3", to: "h", order: 1 },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { bondId: "c3-c4" }, to: { atomId: "n" }, curvature: 0.3, label: "π e⁻" },
      ],
    },
    {
      id: "sear-2",
      title: "Аренониевый ион (σ-комплекс)",
      description:
        "Электрофил встал на углерод C3: у него четыре σ-связи и нет заряда. В кольце остались две двойные связи, а положительный заряд делокализован по орто- и пара-положениям (C2, C6, C4) — ароматичность ещё не вернулась.",
      note: "Аренониевый ион — не ароматический интермедиат; заряд показан на одном из положений (пара к C3)",
      atoms: [
        { id: "c1", label: "C", x: 200, y: 60 },
        { id: "c2", label: "C", x: 284, y: 108 },
        { id: "c3", label: "C", x: 284, y: 195 },
        { id: "c4", label: "C", x: 200, y: 243 },
        { id: "c5", label: "C", x: 116, y: 195 },
        { id: "c6", label: "C", x: 116, y: 108, charge: "+" },
        { id: "h", label: "H", x: 392, y: 244 },
        { id: "n", label: "NO₂", x: 420, y: 160 },
      ],
      bonds: [
        { id: "c1-c2", from: "c1", to: "c2", order: 2 },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
        { id: "c3-c4", from: "c3", to: "c4", order: 1 },
        { id: "c4-c5", from: "c4", to: "c5", order: 2 },
        { id: "c5-c6", from: "c5", to: "c6", order: 1 },
        { id: "c6-c1", from: "c6", to: "c1", order: 1 },
        { id: "c3-h", from: "c3", to: "h", order: 1 },
        { id: "c3-n", from: "c3", to: "n", order: 1, status: "forming" },
      ],
      arrows: [],
    },
    {
      id: "sear-3",
      title: "Отщепление протона — возврат ароматичности",
      description:
        "Сульфат-ион забирает протон с того же углерода, а пара электронов связи C–H уходит в кольцо. Двойная связь восстанавливается, и ароматическая система снова возникает.",
      note: "Протон уходит к основанию; ароматичность — движущая сила этой быстрой стадии",
      atoms: [
        { id: "c1", label: "C", x: 200, y: 60 },
        { id: "c2", label: "C", x: 284, y: 108 },
        { id: "c3", label: "C", x: 284, y: 195 },
        { id: "c4", label: "C", x: 200, y: 243 },
        { id: "c5", label: "C", x: 116, y: 195 },
        { id: "c6", label: "C", x: 116, y: 108 },
        { id: "h", label: "H", x: 392, y: 244 },
        { id: "n", label: "NO₂", x: 420, y: 160 },
        { id: "b", label: "HSO₄⁻", x: 452, y: 220, lonePairs: 2 },
      ],
      bonds: [
        { id: "c1-c2", from: "c1", to: "c2", order: 2 },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
        { id: "c3-c4", from: "c3", to: "c4", order: 1 },
        { id: "c4-c5", from: "c4", to: "c5", order: 2 },
        { id: "c5-c6", from: "c5", to: "c6", order: 1 },
        { id: "c6-c1", from: "c6", to: "c1", order: 1 },
        { id: "c3-h", from: "c3", to: "h", order: 1, status: "breaking" },
        { id: "c3-n", from: "c3", to: "n", order: 1 },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { atomId: "b" }, to: { atomId: "h" }, curvature: 0.3, label: "пара e⁻" },
        { id: "a2", type: "curly", from: { bondId: "c3-h" }, to: { bondId: "c3-c4" }, curvature: -0.4, label: "e⁻ в кольцо" },
      ],
    },
    {
      id: "sear-4",
      title: "Продукт: нитробензол",
      description:
        "Получился нитробензол, серная кислота регенерируется. Нитрогруппа — ориентант II рода: она обедняет кольцо и направляет следующее замещение в мета-положение.",
      note: "Протон с HSO₄⁻ уходит в среду, поэтому кислоту пишут как катализатор",
      effects: [{ key: "no2", atomId: "n" }],
      atoms: [
        { id: "c1", label: "C", x: 200, y: 60 },
        { id: "c2", label: "C", x: 284, y: 108 },
        { id: "c3", label: "C", x: 284, y: 195 },
        { id: "c4", label: "C", x: 200, y: 243 },
        { id: "c5", label: "C", x: 116, y: 195 },
        { id: "c6", label: "C", x: 116, y: 108 },
        { id: "n", label: "NO₂", x: 420, y: 160 },
        { id: "acid", label: "H₂SO₄", x: 452, y: 236 },
      ],
      bonds: [
        { id: "c1-c2", from: "c1", to: "c2", order: 2 },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
        { id: "c3-c4", from: "c3", to: "c4", order: 2 },
        { id: "c4-c5", from: "c4", to: "c5", order: 1 },
        { id: "c5-c6", from: "c5", to: "c6", order: 2 },
        { id: "c6-c1", from: "c6", to: "c1", order: 1 },
        { id: "c3-n", from: "c3", to: "n", order: 1 },
      ],
      arrows: [],
    },
  ],
  energy: [
    { label: "исходные", energy: 0 },
    { label: "TS атаки", energy: 60, stepId: "sear-1" },
    { label: "ареноний", energy: 45, stepId: "sear-2" },
    { label: "TS отщепления H⁺", energy: 52, stepId: "sear-3" },
    { label: "продукт", energy: -15, stepId: "sear-4" },
  ],
  energyNote: "два горба: атака электрофила и отщепление протона; между ними ареноний",
  provenance: {
    source: "Травень В. Ф. Органическая химия, т. 1–2",
    note: "SEAr: σ-комплекс теряет ароматичность, затем протон уходит и ароматичность возвращается",
  },
};

const e2: Mechanism = {
  id: "e2",
  name: "E2 · элиминирование",
  reactionSummary: "CH₃CH₂Br + EtO⁻ → CH₂=CH₂ + EtOH + Br⁻",
  kind: "elimination",
  steps: [
    {
      id: "e2-1",
      title: "Одновременно: отрыв H и уход Br",
      description:
        "Основание забирает протон у β-углерода, пара электронов связи C–H образует π-связь, а бромид уходит с парой от связи C–Br. Три движения — один согласованный шаг.",
      note: "Антиперипланарное расположение H и Br — требование E2. {{eff:ch3}} повышает кислотность β-водорода",
      atoms: [
        { id: "o", label: "EtO⁻", x: 80, y: 90, charge: "−", lonePairs: 3 },
        { id: "h", label: "H", x: 190, y: 90 },
        { id: "c1", label: "CH₂", x: 190, y: 170 },
        { id: "c2", label: "CH₂", x: 310, y: 170 },
        { id: "br", label: "Br", x: 430, y: 170, lonePairs: 3 },
      ],
      bonds: [
        { id: "c1-h", from: "c1", to: "h", order: 1, status: "breaking" },
        { id: "c1-c2", from: "c1", to: "c2", order: 1 },
        { id: "c2-br", from: "c2", to: "br", order: 1, status: "breaking" },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { atomId: "o" }, to: { atomId: "h" }, curvature: 0.3, label: "пара e⁻" },
        { id: "a2", type: "curly", from: { bondId: "c1-h" }, to: { bondId: "c1-c2" }, curvature: -0.45, label: "→ π" },
        { id: "a3", type: "curly", from: { bondId: "c2-br" }, to: { atomId: "br" }, curvature: -0.3, label: "e⁻ к Br" },
      ],
    },
    {
      id: "e2-2",
      title: "Продукты: этилен",
      description: "Получился алкен, спирт и бромид. Никакого карбокатиона не было — поэтому E2 не даёт перегруппировок.",
      atoms: [
        { id: "o", label: "EtOH", x: 80, y: 90 },
        { id: "c1", label: "CH₂", x: 200, y: 170 },
        { id: "c2", label: "CH₂", x: 320, y: 170 },
        { id: "br", label: "Br⁻", x: 430, y: 240, charge: "−", lonePairs: 4 },
        { id: "h1", label: "H", x: 150, y: 240 },
        { id: "h2", label: "H", x: 370, y: 100 },
      ],
      bonds: [
        { id: "c1-c2", from: "c1", to: "c2", order: 2, status: "forming" },
        { id: "c1-h1", from: "c1", to: "h1", order: 1 },
        { id: "c2-h2", from: "c2", to: "h2", order: 1 },
      ],
      arrows: [],
    },
  ],
  energy: [
    { label: "исходные", energy: 0 },
    { label: "переходное состояние", energy: 75, stepId: "e2-1" },
    { label: "продукты", energy: -10, stepId: "e2-2" },
  ],
  energyNote: "один горб",
  provenance: { note: "E2 — согласованный процесс без интермедиата" },
};

export const mechanismCatalog: Mechanism[] = [sn2, sn1, ade, anCarbonyl, seAr, e2];

export const mechanismById = (id: string): Mechanism | undefined =>
  mechanismCatalog.find((m) => m.id === id);
