import type { Mechanism } from "./types";

/**
 * Классика курса: механизмы, которые спрашивают на контрольных.
 * Координаты — учебная схема (не RDKit), но стрелки привязаны к атомам и связям,
 * поэтому схему можно двигать, не теряя смысла.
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
        { id: "o", label: "HO⁻", x: 70, y: 150, lonePairs: 2 },
        { id: "c", label: "C", x: 240, y: 150 },
        { id: "br", label: "Br", x: 400, y: 150, lonePairs: 2 },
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
        { id: "br", label: "Br⁻", x: 410, y: 150, lonePairs: 3, charge: "−" },
        { id: "h1", label: "H", x: 240, y: 222 },
        { id: "h2", label: "H", x: 180, y: 90 },
        { id: "h3", label: "H", x: 300, y: 90 },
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
  provenance: { note: "Один горб — признак согласованного SN2" },
};

const sn1: Mechanism = {
  id: "sn1",
  name: "SN1 · мономолекулярное замещение",
  reactionSummary: "(CH₃)₃C–Br → (CH₃)₃C⁺ + Br⁻ → (CH₃)₃C–OH",
  kind: "substitution",
  steps: [
    {
      id: "sn1-1",
      title: "Ионизация: уход Br⁻",
      description:
        "Связь C–Br рвётся, пара электронов уходит к брому. Образуется плоский карбокатион — чем устойчивее катион, тем легче идёт SN1 (поэтому трет-бутил, а не метил).",
      note: "Медленная, лимитирующая стадия. Три алкила дают {{eff:tbu}} — катион устойчив",
      effects: [{ key: "tbu", atomId: "c", note: "три алкила стабилизируют катион" }],
      atoms: [
        { id: "c", label: "C", x: 230, y: 150, charge: "+" },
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
      title: "Атака нуклеофила по плоскому катиону",
      description:
        "Вода (или другой нуклеофил) атакует карбокатион с любой стороны — поэтому получается смесь энантиомеров, а не чистая инверсия, как в SN2.",
      atoms: [
        { id: "c", label: "C", x: 230, y: 150, charge: "+" },
        { id: "me1", label: "CH₃", x: 230, y: 62 },
        { id: "me2", label: "CH₃", x: 150, y: 205 },
        { id: "me3", label: "CH₃", x: 310, y: 205 },
        { id: "o", label: "H₂O", x: 90, y: 150, lonePairs: 2 },
        { id: "br", label: "Br⁻", x: 400, y: 150, lonePairs: 3, charge: "−" },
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
      title: "Продукт: спирт (после переноса протона)",
      description:
        "Получился оксониевый ион; отдав протон растворителю, он превращается в спирт. Карбокатион не сохраняется — это интермедиат.",
      atoms: [
        { id: "c", label: "C", x: 230, y: 150 },
        { id: "me1", label: "CH₃", x: 230, y: 62 },
        { id: "me2", label: "CH₃", x: 150, y: 205 },
        { id: "me3", label: "CH₃", x: 310, y: 205 },
        { id: "o", label: "OH", x: 90, y: 150 },
        { id: "br", label: "Br⁻", x: 400, y: 150, lonePairs: 3, charge: "−" },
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
    { label: "катион + Br⁻", energy: 70, stepId: "sn1-1" },
    { label: "второе TS", energy: 40, stepId: "sn1-2" },
    { label: "продукт", energy: -25, stepId: "sn1-3" },
  ],
  energyNote: "два горба и интермедиат",
  provenance: { note: "Два горба и «яма» интермедиата — признак SN1" },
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
        "H⁺ из HBr принимает π-электроны двойной связи. Водород идёт к концевому атому — там, где при разрыве π-связи остаётся более устойчивый вторичный карбокатион (правило Марковникова).",
      note: "Электрофил — H⁺; уходящая группа Br⁻ пока остаётся рядом. Направление задаёт {{eff:ch3}}",
      effects: [{ key: "ch3", atomId: "c3", note: "+I сдвигает плотность к C2 — там и остаётся катион" }],
      atoms: [
        { id: "h", label: "H", x: 70, y: 100 },
        { id: "br", label: "Br", x: 70, y: 235, lonePairs: 3 },
        { id: "c1", label: "CH₂", x: 200, y: 150 },
        { id: "c2", label: "CH", x: 320, y: 150, charge: "+" },
        { id: "c3", label: "CH₃", x: 430, y: 110 },
      ],
      bonds: [
        { id: "h-br", from: "h", to: "br", order: 1, status: "breaking" },
        { id: "c1-c2", from: "c1", to: "c2", order: 2, status: "breaking" },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { bondId: "h-br" }, to: { atomId: "h" }, curvature: 0.3, label: "e⁻ к H" },
        { id: "a2", type: "curly", from: { bondId: "c1-c2" }, to: { atomId: "c1" }, curvature: -0.3, label: "π e⁻" },
      ],
    },
    {
      id: "ade-2",
      title: "Атака Br⁻ по карбокатиону",
      description:
        "Бромид-ион отдаёт пару электронов на вторичный углерод — получается 2-бромпропан. Присоединение идёт против «конца, где больше водородов», то есть по Марковникову.",
      atoms: [
        { id: "c1", label: "CH₂", x: 180, y: 150 },
        { id: "c2", label: "CH", x: 300, y: 150 },
        { id: "c3", label: "CH₃", x: 410, y: 110 },
        { id: "br", label: "Br⁻", x: 90, y: 210, lonePairs: 3, charge: "−" },
        { id: "h1", label: "H", x: 130, y: 120 },
        { id: "h2", label: "H", x: 180, y: 220 },
      ],
      bonds: [
        { id: "c1-c2", from: "c1", to: "c2", order: 1 },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
        { id: "c1-h1", from: "c1", to: "h1", order: 1 },
        { id: "c1-h2", from: "c1", to: "h2", order: 1 },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { atomId: "br" }, to: { atomId: "c2" }, curvature: -0.35, label: "пара e⁻" },
      ],
    },
    {
      id: "ade-3",
      title: "Продукт: 2-бромпропан",
      description: "Бром стоит на среднем углероде — это и есть марковниковский продукт.",
      atoms: [
        { id: "c1", label: "CH₃", x: 170, y: 150 },
        { id: "c2", label: "CH", x: 300, y: 150 },
        { id: "c3", label: "CH₃", x: 420, y: 110 },
        { id: "br", label: "Br", x: 300, y: 245 },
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
    { label: "карбокатион", energy: 65, stepId: "ade-1" },
    { label: "продукт", energy: -30, stepId: "ade-3" },
  ],
  provenance: { note: "Электрофильное присоединение (AdE): два шага через карбокатион" },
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
        { id: "cn", label: "CN⁻", x: 80, y: 150, lonePairs: 1, charge: "−" },
        { id: "c", label: "C", x: 240, y: 150 },
        { id: "o", label: "O", x: 330, y: 80, charge: "−", lonePairs: 3 },
        { id: "r1", label: "R", x: 240, y: 60 },
        { id: "r2", label: "R", x: 240, y: 240 },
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
      title: "Тетраэдрический интермедиат",
      description:
        "Получился алкоксид: кислород с минусом, углерод с четырьмя σ-связями. В водной среде он сразу забирает протон.",
      atoms: [
        { id: "cn", label: "CN", x: 110, y: 150 },
        { id: "c", label: "C", x: 240, y: 150 },
        { id: "o", label: "O⁻", x: 330, y: 80, charge: "−", lonePairs: 3 },
        { id: "r1", label: "R", x: 240, y: 60 },
        { id: "r2", label: "R", x: 240, y: 240 },
      ],
      bonds: [
        { id: "c-cn", from: "c", to: "cn", order: 1, status: "forming" },
        { id: "c-o", from: "c", to: "o", order: 1 },
        { id: "c-r1", from: "c", to: "r1", order: 1 },
        { id: "c-r2", from: "c", to: "r2", order: 1 },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { atomId: "o" }, to: { atomId: "c" }, curvature: 0.3, label: "пара e⁻" },
      ],
    },
    {
      id: "an-3",
      title: "Протонирование → циангидрин",
      description: "Протон присоединяется к кислороду — получается циангидрин. Реакция обратима: именно поэтому циангидрины используют как защиту карбонила.",
      atoms: [
        { id: "cn", label: "CN", x: 110, y: 150 },
        { id: "c", label: "C", x: 240, y: 150 },
        { id: "o", label: "OH", x: 330, y: 80 },
        { id: "r1", label: "R", x: 240, y: 60 },
        { id: "r2", label: "R", x: 240, y: 240 },
        { id: "h", label: "H⁺", x: 400, y: 150, charge: "+" },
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
    { label: "переходное состояние", energy: 55, stepId: "an-1" },
    { label: "алкоксид", energy: -10, stepId: "an-2" },
    { label: "циангидрин", energy: -35, stepId: "an-3" },
  ],
};

const seAr: Mechanism = {
  id: "sear-nitration",
  name: "SEAr · нитрование бензола",
  reactionSummary: "C₆H₆ + NO₂⁺ → C₆H₅NO₂ + H⁺",
  kind: "aromatic",
  steps: [
    {
      id: "sear-1",
      title: "Электрофил NO₂⁺ атакует кольцо",
      description:
        "π-электроны кольца идут на электрофил. Ароматичность временно теряется: получается аренониевый ион (σ-комплекс), в котором плюс размазан по кольцу.",
      note: "Аренониевый ион — не ароматический интермедиат",
      atoms: [
        { id: "c1", label: "C", x: 230, y: 60 },
        { id: "c2", label: "C", x: 310, y: 105 },
        { id: "c3", label: "C", x: 310, y: 195, charge: "+" },
        { id: "c4", label: "C", x: 230, y: 240 },
        { id: "c5", label: "C", x: 150, y: 195 },
        { id: "c6", label: "C", x: 150, y: 105 },
        { id: "n", label: "NO₂⁺", x: 430, y: 150, charge: "+" },
      ],
      bonds: [
        { id: "c1-c2", from: "c1", to: "c2", order: 2 },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
        { id: "c3-c4", from: "c3", to: "c4", order: 2 },
        { id: "c4-c5", from: "c4", to: "c5", order: 1 },
        { id: "c5-c6", from: "c5", to: "c6", order: 2 },
        { id: "c6-c1", from: "c6", to: "c1", order: 1 },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { bondId: "c2-c3" }, to: { atomId: "n" }, curvature: 0.35, label: "π e⁻" },
      ],
    },
    {
      id: "sear-2",
      title: "Аренониевый ион",
      description:
        "Электрофил встал на углерод, у этого углерода теперь четыре σ-связи и положительный заряд; в кольце остались две двойные связи.",
      atoms: [
        { id: "c1", label: "C", x: 230, y: 60 },
        { id: "c2", label: "C", x: 310, y: 105 },
        { id: "c3", label: "C", x: 310, y: 195, charge: "+" },
        { id: "c4", label: "C", x: 230, y: 240 },
        { id: "c5", label: "C", x: 150, y: 195 },
        { id: "c6", label: "C", x: 150, y: 105 },
        { id: "n", label: "NO₂", x: 430, y: 195 },
        { id: "h", label: "H", x: 430, y: 105 },
      ],
      bonds: [
        { id: "c1-c2", from: "c1", to: "c2", order: 2 },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
        { id: "c3-c4", from: "c3", to: "c4", order: 2 },
        { id: "c4-c5", from: "c4", to: "c5", order: 1 },
        { id: "c5-c6", from: "c5", to: "c6", order: 2 },
        { id: "c6-c1", from: "c6", to: "c1", order: 1 },
        { id: "c3-n", from: "c3", to: "n", order: 1, status: "forming" },
        { id: "c3-h", from: "c3", to: "h", order: 1 },
      ],
      arrows: [],
    },
    {
      id: "sear-3",
      title: "Отщепление протона — возврат ароматичности",
      description:
        "Основание забирает протон с того же углерода, пара электронов связи C–H уходит в кольцо, и ароматическая система восстанавливается. Продукт — нитробензол: {{eff:no2}} обедняет кольцо и направляет следующее замещение в мета.",
      effects: [{ key: "no2", atomId: "n" }],
      atoms: [
        { id: "c1", label: "C", x: 230, y: 60 },
        { id: "c2", label: "C", x: 310, y: 105 },
        { id: "c3", label: "C", x: 310, y: 195 },
        { id: "c4", label: "C", x: 230, y: 240 },
        { id: "c5", label: "C", x: 150, y: 195 },
        { id: "c6", label: "C", x: 150, y: 105 },
        { id: "n", label: "NO₂", x: 430, y: 195 },
        { id: "h", label: "H", x: 430, y: 105 },
        { id: "b", label: "HSO₄⁻", x: 430, y: 30, lonePairs: 2 },
      ],
      bonds: [
        { id: "c1-c2", from: "c1", to: "c2", order: 2 },
        { id: "c2-c3", from: "c2", to: "c3", order: 1 },
        { id: "c3-c4", from: "c3", to: "c4", order: 2 },
        { id: "c4-c5", from: "c4", to: "c5", order: 1 },
        { id: "c5-c6", from: "c5", to: "c6", order: 2 },
        { id: "c6-c1", from: "c6", to: "c1", order: 1 },
        { id: "c3-n", from: "c3", to: "n", order: 1 },
        { id: "c3-h", from: "c3", to: "h", order: 1, status: "breaking" },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { atomId: "b" }, to: { atomId: "h" }, curvature: 0.3, label: "пара e⁻" },
        { id: "a2", type: "curly", from: { bondId: "c3-h" }, to: { bondId: "c3-c4" }, curvature: 0.3, label: "e⁻ в кольцо" },
      ],
    },
  ],
  energy: [
    { label: "исходные", energy: 0 },
    { label: "аренониевый ион", energy: 60, stepId: "sear-2" },
    { label: "продукт", energy: -15, stepId: "sear-3" },
  ],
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
        { id: "o", label: "EtO⁻", x: 80, y: 90, lonePairs: 2, charge: "−" },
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
        { id: "a2", type: "curly", from: { bondId: "c1-h" }, to: { bondId: "c1-c2" }, curvature: 0.45, label: "→ π" },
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
        { id: "br", label: "Br⁻", x: 430, y: 240, lonePairs: 3, charge: "−" },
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
};

export const mechanismCatalog: Mechanism[] = [sn2, sn1, ade, anCarbonyl, seAr, e2];

export const mechanismById = (id: string): Mechanism | undefined =>
  mechanismCatalog.find((m) => m.id === id);
