import type { Mechanism } from "./types";

/**
 * Электрофильное замещение в арене (SEAr): нитрование бензола.
 *
 * Координаты — учебная схема (не RDKit), но стрелки привязаны к атомам и связям,
 * поэтому схему можно двигать, не теряя смысла.
 */

export const seAr: Mechanism = {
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

