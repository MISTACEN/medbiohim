/**
 * Химическая модель титрования сильной кислоты раствором сильного основания.
 *
 * Схема как в лаборатории кафедры (шаблон chem-titration-01): в колбе —
 * аликвота HCl неизвестной концентрации с фенолфталеином, в бюретке —
 * NaOH 0,100 М. До эквивалента среда кислая (индикатор бесцветный), после —
 * щелочная (малиновый). Концентрацию считаем из объёма: c(HCl) = c(NaOH)·V/V_ал.
 *
 * pH выводится из остатка сильного электролита с поправкой на автопротолиз
 * воды, поэтому в точке эквивалентности он ~7, а не «как нарисовано».
 */
const KW = 1e-14;

/** pH после добавления V_титранта мл к аликвоте. */
export function phTitration({ cSample, vSample, cTitrant, vTitrantMl, ph0 = 1.0 }) {
  if (vTitrantMl <= 0) return ph0;
  const nSample = cSample * (vSample / 1000);     // моль HCl в колбе
  const nTitrant = cTitrant * (vTitrantMl / 1000); // моль NaOH добавлено
  const totalL = (vSample + vTitrantMl) / 1000;

  if (nTitrant < nSample) {
    const cH = (nSample - nTitrant) / totalL;
    return -Math.log10(Math.max(cH, 1e-7));
  }
  const cOh = (nTitrant - nSample) / totalL;
  const h = cOh > 1e-7 ? KW / cOh : Math.sqrt(KW);
  return Math.min(14, -Math.log10(h));
}

/** Объём титранта до точки эквивалентности, мл. */
export function equivalenceVolume({ cSample, vSample, cTitrant }) {
  return (cSample * vSample) / cTitrant;
}

/** Найденная концентрация аликвоты: c = c_титранта · V_титранта / V_аликвоты. */
export function concentrationFrom({ cTitrant, vTitrantMl, vSample }) {
  return (cTitrant * vTitrantMl) / vSample;
}

/** Цвет фенолфталеина: бесцветный до ~8.2, розовый 8.2–9.6, малиновый выше. */
export function indicatorColor(ph, indicator = "phenolphthalein") {
  if (indicator !== "phenolphthalein") return { r: 255, g: 255, b: 255, alpha: 0 };
  const t = (ph - 8.2) / 1.4;
  const k = Math.max(0, Math.min(1, t));
  return { r: 214, g: 51, b: 132, alpha: k * 0.72 };
}

/** Смешение цвета раствора с индикатором: прозрачный → розовый → малиновый. */
export function mixLiquid(ph, indicator) {
  const base = { r: 226, g: 236, b: 240 };
  const tint = indicatorColor(ph, indicator);
  return {
    r: Math.round(base.r + (tint.r - base.r) * tint.alpha),
    g: Math.round(base.g + (tint.g - base.g) * tint.alpha),
    b: Math.round(base.b + (tint.b - base.b) * tint.alpha),
    a: 0.55 + tint.alpha * 0.25,
  };
}

/**
 * Капля из крана: объём в мл за секунду при заданном угле.
 * У реального крана малые углы дают тонкую струйку, поэтому квадрат.
 */
export function flowPerSecond(valve) {
  const v = Math.max(0, Math.min(1, valve));
  return v <= 0.01 ? 0 : 0.35 + v * v * 7.65; // мл/с: 0.35 … 8
}

/** Отсчёт по делениям бюретки 0,05 мл (без хвоста вида 24.950000000000003). */
export function roundBurette(ml) {
  return Number((Math.round(ml / 0.05) * 0.05).toFixed(2));
}

/** Погрешность, звёзды и вердикт. */
export function gradeTitration({ readMl, trueMl }) {
  // Погрешность округляем до сотых до сравнения: 25.1 − 25.0 в double даёт
  // 0.10000000000000142, и точный результат получал бы 2 звезды.
  const error = Math.round(Math.abs(readMl - trueMl) * 100) / 100;
  const overshoot = Math.round((readMl - trueMl) * 100) / 100;
  let stars = 0;
  if (error <= 0.1) stars = 3;
  else if (error <= 0.3) stars = 2;
  else if (error <= 0.6) stars = 1;
  const verdict =
    stars === 0
      ? overshoot > 0 ? "Перетитровано" : "Недотитровано"
      : stars === 3 ? "Точное титрование" : stars === 2 ? "Хороший результат" : "Грубое титрование";
  return { error: Number(error.toFixed(2)), overshoot: Number(overshoot.toFixed(2)), stars, verdict };
}

/* ────────────────────────────────────────────────────────────────────────
 * Обратное титрование (второй опыт): карбонат кальция.
 *
 * К навеске CaCO3 добавляют заведомый избыток HCl (25,00 мл, 0,100 М):
 *   CaCO3 + 2 HCl → CaCl2 + CO2 + H2O
 * Остаток кислоты оттитровывают NaOH 0,100 М. Тогда
 *   n(CaCO3) = (n(HCl) − n(NaOH)) / 2,
 *   m(CaCO3) = n · M(CaCO3).
 * Это тот случай, когда объём титранта НЕ равен содержанию: чем больше
 * карбоната, тем меньше уходит щёлочи — на этом и держится опыт.
 * ──────────────────────────────────────────────────────────────────────── */
export const M_CACO3 = 100.0869;

/** Объём NaOH до эквивалента, мл (по массе карбоната). */
export function backEquivalence({ cAcid, vAcidMl, carbonateMg, cTitrant }) {
  const nAcid = (cAcid * vAcidMl) / 1000;
  const nConsumed = (2 * carbonateMg) / 1000 / M_CACO3;
  return ((nAcid - nConsumed) / cTitrant) * 1000;
}

/** Масса карбоната по объёму щёлочи, мг. */
export function carbonateMassMg({ cAcid, vAcidMl, cTitrant, vTitrantMl }) {
  const nAcid = (cAcid * vAcidMl) / 1000;
  const nBase = (cTitrant * vTitrantMl) / 1000;
  return Math.max(0, ((nAcid - nBase) / 2) * M_CACO3 * 1000);
}

/** pH в колбе при обратном титровании: остаток кислоты → скачок. */
export function backTitrationPh({ cAcid, vAcidMl, carbonateMg, cTitrant, vTitrantMl, vLiquidMl = 50 }) {
  const nAcid = (cAcid * vAcidMl) / 1000 - (2 * carbonateMg) / 1000 / M_CACO3;
  const nBase = (cTitrant * vTitrantMl) / 1000;
  const totalL = (vLiquidMl + vAcidMl + vTitrantMl) / 1000;
  if (nBase <= 0) return nAcid > 0 ? -Math.log10(Math.max(nAcid / totalL, 1e-7)) : 7;
  if (nBase < nAcid) return -Math.log10(Math.max((nAcid - nBase) / totalL, 1e-7));
  const cOh = (nBase - nAcid) / totalL;
  const h = cOh > 1e-7 ? KW / cOh : Math.sqrt(KW);
  return Math.min(14, -Math.log10(h));
}
