import type { Mechanism } from "./types";

/**
 * Присоединение: AdE к алкену и An к карбонильной группе.
 *
 * Координаты — учебная схема (не RDKit), но стрелки привязаны к атомам и связям,
 * поэтому схему можно двигать, не теряя смысла.
 */

export const ade: Mechanism = {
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

export const anCarbonyl: Mechanism = {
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

