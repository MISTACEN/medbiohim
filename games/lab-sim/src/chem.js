/**
 * Химическая модель титрования (сильная кислота / сильное основание).
 *
 * Игра намеренно считает не «красиво», а по существу:
 *   n(кислоты) = c(HCl) · V(добавлено)
 *   n(основания) = c(NaOH) · V(аликвота)
 *   pH — по остатку сильного электролита, с поправкой на автопротолиз воды
 *       (иначе у точки эквивалентности получается «pH 7 ровно», чего в
 *       реальной лаборатории не бывает: там 6.9–7.1 из-за ионной силы).
 *
 * Точка эквивалентности = объём кислоты, при котором n равны.
 * Всё остальное (звёзды, штрафы) — в game.js.
 */

const KW = 1e-14;

/** pH раствора после добавления V_acid мл кислоты. */
export function phAfter({ cBase, vBase, cAcid, vAcidMl, ph0 = 12.6 }) {
  if (vAcidMl <= 0) return ph0;
  const nBase = cBase * (vBase / 1000);            // моль в колбе
  const nAcid = cAcid * (vAcidMl / 1000);          // моль добавлено
  const totalL = (vBase + vAcidMl) / 1000;

  if (nAcid < nBase) {
    // Щёлочь в избытке: считаем [OH-] по остатку. В самом начале объём
    // маленький, концентрация падает как n/V — это и даёт плавный ход pH.
    const cOh = (nBase - nAcid) / totalL;
    const poh = -Math.log10(cOh);
    return Math.min(14, 14 - poh);
  }
  // Кислота в избытке (или ровно эквивалент): [H+] по остатку, но не ниже
  // вклада воды — иначе pH улетает в бесконечность на самой точке.
  const cH = (nAcid - nBase) / totalL;
  const h = cH > 1e-7 ? cH : Math.sqrt(KW);
  return -Math.log10(h);
}

/** Объём кислоты до точки эквивалентности, мл. */
export function equivalenceVolume({ cBase, vBase, cAcid }) {
  return (cBase * vBase) / cAcid;
}

/**
 * Цвет индикатора. Фенолфталеин: бесцветный до ~8.2, розовый 8.2–10,
 * малиновый выше. Возвращаем RGB-компоненты, чтобы сцена смешивала их с
 * цветом раствора, а не переключала «картинку».
 */
export function indicatorColor(ph, indicator = "phenolphthalein") {
  if (indicator !== "phenolphthalein") return { r: 255, g: 255, b: 255, alpha: 0 };
  const t = (ph - 8.2) / 1.4;               // 0 при 8.2, 1 при 9.6
  const k = Math.max(0, Math.min(1, t));
  return { r: 214, g: 51, b: 132, alpha: k * 0.72 };
}

/** Смешение цвета раствора с индикатором: прозрачный → розовый → малиновый. */
export function mixLiquid(ph, indicator) {
  const base = { r: 226, g: 236, b: 240 };   // бесцветный раствор
  const tint = indicatorColor(ph, indicator);
  return {
    r: Math.round(base.r + (tint.r - base.r) * tint.alpha),
    g: Math.round(base.g + (tint.g - base.g) * tint.alpha),
    b: Math.round(base.b + (tint.b - base.b) * tint.alpha),
    a: 0.55 + tint.alpha * 0.25,
  };
}

/**
 * Капля из крана: объём в мл за один «тик» при заданном угле крана.
 * Угол 0 — закрыт, 1 — полностью открыт. Скорость нелинейная: у реального
 * крана малые углы дают тонкую струйку, поэтому возводим в квадрат.
 */
export function flowPerSecond(valve) {
  const v = Math.max(0, Math.min(1, valve));
  return v <= 0.01 ? 0 : 0.35 + v * v * 7.65;   // мл/с: 0.35 … 8 мл/с
}

/** Оценка объёма по делениям бюретки (0.05 мл) — как читает человек. */
export function roundBurette(ml) {
  // Деления 0,05 мл; `toFixed` убирает хвост вида 24.950000000000003,
  // который иначе уезжает в результат и в сравнение с эталоном.
  return Number((Math.round(ml / 0.05) * 0.05).toFixed(2));
}

/** Погрешность и звёзды. Возвращает и вердикт словами, и число звёзд. */
export function gradeTitration({ readMl, trueMl }) {
  // Погрешность округляем до сотых до сравнения: у 25.1 − 25.0 в double
  // выходит 0.10000000000000142, и точный результат получал бы 2 звезды.
  const error = Math.round(Math.abs(readMl - trueMl) * 100) / 100;
  const overshoot = readMl - trueMl;
  let stars = 0;
  if (error <= 0.10) stars = 3;
  else if (error <= 0.30) stars = 2;
  else if (error <= 0.60) stars = 1;
  const verdict =
    stars === 0
      ? overshoot > 0 ? "Перетитровано" : "Недотитровано"
      : stars === 3 ? "Точное титрование" : stars === 2 ? "Хороший результат" : "Грубое титрование";
  return { error: Number(error.toFixed(2)), overshoot: Number(overshoot.toFixed(2)), stars, verdict };
}
