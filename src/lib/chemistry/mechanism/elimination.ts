import type { Mechanism } from "./types";

/**
 * Элиминирование: E2 и E1 — сравнение бимолекулярного и мономолекулярного путей.
 *
 * Координаты — учебная схема (не RDKit), но стрелки привязаны к атомам и связям,
 * поэтому схему можно двигать, не теряя смысла.
 */

export const e2: Mechanism = {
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

export const e1: Mechanism = {
  id: "e1",
  name: "E1 · мономолекулярное элиминирование",
  reactionSummary: "(CH₃)₃C–Br + H₂O → CH₂=C(CH₃)₂ + HBr",
  kind: "elimination",
  steps: [
    {
      id: "e1-1",
      title: "Ионизация: гетеролиз C–Br",
      description:
        "Связь C–Br рвётся гетеролитически: пара электронов целиком уходит к брому, а углерод остаётся с пустой p-орбиталью. Образуется плоский третичный карбокатион — интермедиат, которого у E2 нет. Это медленная, лимитирующая стадия, поэтому скорость зависит только от концентрации галогеналкана.",
      note: "Три алкила дают {{eff:tbu}} — катион устойчив, поэтому E1 идёт у трет-бутилбромида",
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
      id: "e1-2",
      title: "Отщепление β-протона основанием",
      description:
        "Карбокатион уже свободен от брома. Основание (вода) принимает β-протон от одной из метильных групп, а пара электронов рвущейся связи C–H переходит к связи C–CH₂ — она станет двойной. Карбокатион при этом исчезает, поэтому перегруппировки, характерные для карбокатиона, здесь уже не влияют на скелет.",
      note: "E1 идёт через катион, а E2 — согласованно: именно поэтому E1 может давать перегруппировки и не требует антиперипланарного расположения H и Br",
      atoms: [
        { id: "c", label: "C", x: 250, y: 160, charge: "+" },
        { id: "me1", label: "CH₂", x: 250, y: 70 },
        { id: "me2", label: "CH₃", x: 160, y: 235 },
        { id: "me3", label: "CH₃", x: 340, y: 235 },
        { id: "o", label: "H₂O", x: 80, y: 70, lonePairs: 2 },
        { id: "h", label: "H", x: 160, y: 70 },
        { id: "br", label: "Br⁻", x: 410, y: 160, charge: "−", lonePairs: 4 },
      ],
      bonds: [
        { id: "c-me1", from: "c", to: "me1", order: 1 },
        { id: "c-me2", from: "c", to: "me2", order: 1 },
        { id: "c-me3", from: "c", to: "me3", order: 1 },
        { id: "me1-h", from: "me1", to: "h", order: 1, status: "breaking" },
      ],
      arrows: [
        { id: "a1", type: "curly", from: { atomId: "o" }, to: { atomId: "h" }, curvature: 0.3, label: "пара e⁻" },
        { id: "a2", type: "curly", from: { bondId: "me1-h" }, to: { bondId: "c-me1" }, curvature: -0.45, label: "→ π" },
      ],
    },
    {
      id: "e1-3",
      title: "Продукт: алкен и H₃O⁺",
      description:
        "Пара электронов замкнула π-связь C=C, вода стала ионом гидроксония, бромид остался противоионом. Получился 2-метилпропен. Карбокатион был интермедиатом и не сохранился — в отличие от SN1, сюда не присоединился нуклеофил.",
      note: "Направление элиминирования подчиняется правилу Зайцева: более замещённый алкен устойчивее",
      atoms: [
        { id: "c", label: "C", x: 250, y: 160 },
        { id: "me1", label: "CH₂", x: 250, y: 70 },
        { id: "me2", label: "CH₃", x: 160, y: 235 },
        { id: "me3", label: "CH₃", x: 340, y: 235 },
        { id: "o", label: "H₃O⁺", x: 90, y: 70, charge: "+", lonePairs: 1 },
        { id: "br", label: "Br⁻", x: 410, y: 160, charge: "−", lonePairs: 4 },
      ],
      bonds: [
        { id: "c-me1", from: "c", to: "me1", order: 2, status: "forming" },
        { id: "c-me2", from: "c", to: "me2", order: 1 },
        { id: "c-me3", from: "c", to: "me3", order: 1 },
      ],
      arrows: [],
    },
  ],
  energy: [
    { label: "исходные", energy: 0 },
    { label: "TS ионизации", energy: 88, stepId: "e1-1" },
    { label: "карбокатион", energy: 58, stepId: "e1-2" },
    { label: "TS отщепления H⁺", energy: 66, stepId: "e1-2" },
    { label: "продукт (алкен)", energy: -18, stepId: "e1-3" },
  ],
  energyNote: "два горба и интермедиат: ионизация, затем отщепление протона",
  provenance: {
    source: "Травень В. Ф. Органическая химия, т. 1–2",
    note: "E1: медленная ионизация даёт карбокатион, быстрая стадия основания отщепляет β-протон; между горбами — «яма» катиона",
  },
};

