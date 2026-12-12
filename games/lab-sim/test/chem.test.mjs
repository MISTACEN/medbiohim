import assert from "node:assert/strict";
import test from "node:test";
import {
  phAfter, equivalenceVolume, flowPerSecond, roundBurette, gradeTitration, mixLiquid,
} from "../src/chem.js";

const L1 = { cBase: 0.1, vBase: 25, cAcid: 0.1 };

test("точка эквивалентности считается по молям", () => {
  assert.equal(equivalenceVolume(L1), 25);
  assert.equal(equivalenceVolume({ cBase: 0.078, vBase: 50, cAcid: 0.1 }), 39);
  assert.equal(equivalenceVolume({ cBase: 0.124, vBase: 35, cAcid: 0.1 }), 43.4);
});

test("pH до эквивалента — щелочная среда, после — кислая", () => {
  const start = phAfter({ ...L1, vAcidMl: 0 });
  assert.equal(start, 12.6);                       // исходная щёлочь
  const half = phAfter({ ...L1, vAcidMl: 12.5 });
  assert.ok(half > 12 && half < 13, `половина пути должна быть ~12.5, получено ${half}`);
  const eq = phAfter({ ...L1, vAcidMl: 25 });
  assert.ok(eq > 6.9 && eq < 7.1, `в точке эквивалентности ~7, получено ${eq}`);
  const over = phAfter({ ...L1, vAcidMl: 27 });
  assert.ok(over < 3.2, `перетитровано — кислая среда, получено ${over}`);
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
  const acid = mixLiquid(7.0, "phenolphthalein");
  assert.ok(Math.abs(acid.r - acid.g) < 20, "при pH 7 раствор почти бесцветный");
  const base = mixLiquid(10.0, "phenolphthalein");
  assert.ok(base.r > base.g + 40, `при pH 10 розовый преобладает, получено ${JSON.stringify(base)}`);
  const none = mixLiquid(12, null);
  assert.ok(Math.abs(none.r - none.g) < 20, "без индикатора цвет не меняется");
});
