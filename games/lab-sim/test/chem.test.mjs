import assert from "node:assert/strict";
import test from "node:test";
import {
  phTitration, equivalenceVolume, concentrationFrom, flowPerSecond, roundBurette, gradeTitration, mixLiquid,
} from "../src/chem.js";

const L1 = { cSample: 0.1, vSample: 25, cTitrant: 0.1 };

test("точка эквивалентности считается по молям", () => {
  assert.equal(equivalenceVolume(L1), 25);
  assert.equal(equivalenceVolume({ cSample: 0.078, vSample: 50, cTitrant: 0.1 }), 39);
  assert.equal(equivalenceVolume({ cSample: 0.124, vSample: 35, cTitrant: 0.1 }), 43.4);
});

test("pH: кислая среда до эквивалента, щелочная после", () => {
  assert.equal(phTitration({ ...L1, vTitrantMl: 0 }), 1);       // 0,1 М HCl
  const half = phTitration({ ...L1, vTitrantMl: 12.5 });
  assert.ok(half > 1 && half < 2.5, `половина пути ~1.5, получено ${half}`);
  const eq = phTitration({ ...L1, vTitrantMl: 25 });
  assert.ok(eq > 6.9 && eq < 7.1, `в точке эквивалентности ~7, получено ${eq}`);
  const over = phTitration({ ...L1, vTitrantMl: 27 });
  assert.ok(over > 10.5, `перетитровано — щелочная среда, получено ${over}`);
});

test("найденная концентрация = c_титранта · V / V_аликвоты", () => {
  assert.equal(concentrationFrom({ cTitrant: 0.1, vTitrantMl: 25, vSample: 25 }), 0.1);
  assert.ok(Math.abs(concentrationFrom({ cTitrant: 0.1, vTitrantMl: 39, vSample: 50 }) - 0.078) < 1e-9);
});

test("поток из крана: закрыт — ноль, полностью — 8 мл/с", () => {
  assert.equal(flowPerSecond(0), 0);
  assert.ok(Math.abs(flowPerSecond(0.14) - 0.5) < 0.02, `капли ~0.5 мл/с, получено ${flowPerSecond(0.14)}`);
  assert.ok(flowPerSecond(0.62) > 3 && flowPerSecond(0.62) < 4);
  assert.equal(flowPerSecond(1), 8);
});

test("отсчёт читается по делениям 0,05 мл", () => {
  assert.equal(roundBurette(25.0), 25);
  assert.equal(roundBurette(25.03), 25.05);
  assert.equal(roundBurette(24.97), 24.95);
});

test("звёзды: 3 — точность 0,1 мл, дальше хуже, промах — ноль", () => {
  assert.equal(gradeTitration({ readMl: 25.0, trueMl: 25 }).stars, 3);
  assert.equal(gradeTitration({ readMl: 25.1, trueMl: 25 }).stars, 3);
  assert.equal(gradeTitration({ readMl: 25.2, trueMl: 25 }).stars, 2);
  assert.equal(gradeTitration({ readMl: 25.5, trueMl: 25 }).stars, 1);
  const over = gradeTitration({ readMl: 26, trueMl: 25 });
  assert.equal(over.stars, 0);
  assert.equal(over.verdict, "Перетитровано");
  assert.equal(gradeTitration({ readMl: 24, trueMl: 25 }).verdict, "Недотитровано");
});

test("цвет индикатора: бесцветный до 8,2, розовый выше", () => {
  const acid = mixLiquid(2.0, "phenolphthalein");
  assert.ok(Math.abs(acid.r - acid.g) < 20, "в кислой среде бесцветный");
  const base = mixLiquid(10.0, "phenolphthalein");
  assert.ok(base.r > base.g + 40, `при pH 10 розовый преобладает, получено ${JSON.stringify(base)}`);
  const none = mixLiquid(12, null);
  assert.ok(Math.abs(none.r - none.g) < 20, "без индикатора цвет не меняется");
});

/* Обратное титрование: CaCO3 + избыток HCl, остаток — NaOH. */
import { backEquivalence, carbonateMassMg, backTitrationPh } from "../src/chem.js";

const BACK = { cAcid: 0.1, vAcidMl: 25, carbonateMg: 50, cTitrant: 0.1 };

test("обратное титрование: объём щёлочи обратен содержанию", () => {
  // 50 мг CaCO3 = 0,4996 ммоль, на них уходит 0,999 ммоль HCl из 2,5 ммоль,
  // остаток 1,501 ммоль нейтрализуется 15,01 мл NaOH 0,1 М.
  const v50 = backEquivalence(BACK);
  assert.ok(Math.abs(v50 - 15.01) < 0.05, `ожидалось ~15,01 мл, получено ${v50}`);
  const v80 = backEquivalence({ ...BACK, carbonateMg: 80 });
  assert.ok(v80 < v50, "больше карбоната — меньше щёлочи");
  assert.ok(Math.abs(carbonateMassMg({ cAcid: 0.1, vAcidMl: 25, cTitrant: 0.1, vTitrantMl: v50 }) - 50) < 0.5);
});

test("обратное титрование: pH кислый до эквивалента, щелочной после", () => {
  const start = backTitrationPh({ ...BACK, vTitrantMl: 0 });
  // Остаток 1,5 ммоль в 75 мл = 0,02 М HCl → pH 1,7 (не 1,0 — объём уже большой).
  assert.ok(start > 1.4 && start < 2.0, `остаток кислоты — pH ~1,7, получено ${start}`);
  const eq = backTitrationPh({ ...BACK, vTitrantMl: backEquivalence(BACK) });
  assert.ok(eq > 6.5 && eq < 7.5, `в эквиваленте ~7, получено ${eq}`);
  const over = backTitrationPh({ ...BACK, vTitrantMl: backEquivalence(BACK) + 2 });
  assert.ok(over > 9.5, `после эквивалента щелочная среда, получено ${over}`);
});
