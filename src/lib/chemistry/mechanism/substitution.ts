import type { Mechanism } from "./types";

/**
 * Замещение: SN2 и SN1 — классика, которую спрашивают на контрольных.
 *
 * Координаты — учебная схема (не RDKit), но стрелки привязаны к атомам и связям,
 * поэтому схему можно двигать, не теряя смысла.
 */

export const sn2: Mechanism = {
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

export const sn1: Mechanism = {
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

