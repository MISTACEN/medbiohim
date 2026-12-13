/**
 * Правила игры: уровни, поток из крана, таймер, звёзды.
 *
 * Игра — не форма: всё решает время и точность. Кран держат пальцем,
 * скорость нелинейная, каждая секунда струи стоит опыта, а перетитрование
 * сразу валит уровень. Отдельно считаем «перемешивание»: без него цвет
 * запаздывает, и студент видит, зачем в лаборатории крутят колбу.
 */

import {
  phTitration, equivalenceVolume, concentrationFrom, flowPerSecond, roundBurette, gradeTitration,
  backEquivalence, carbonateMassMg, backTitrationPh,
} from "./chem.js";
import { loadSave, saveRun } from "./save.js";

export const LEVELS = [
  {
    id: "training",
    title: "Учебный титр",
    subtitle: "Аликвота HCl 25 мл — почувствовать кран",
    cSample: 0.1,
    vSample: 25,
    cTitrant: 0.1,
    timeLimit: 150,
    tolerance: { three: 0.1, two: 0.3, one: 0.6 },
    hint: "Держите «Капать» — тонкая струйка. Ниже 8 мл до конца переходите только на капли.",
  },
  {
    id: "unknown",
    title: "Неизвестная кислота",
    subtitle: "Концентрация HCl в паспорте стёрта",
    cSample: 0.078,
    vSample: 50,
    cTitrant: 0.1,
    timeLimit: 210,
    tolerance: { three: 0.1, two: 0.3, one: 0.6 },
    hint: "Розовый появился — не спешите: до эквивалента ещё могут быть десятые доли.",
  },
  {
    id: "exam",
    title: "Зачётная работа",
    subtitle: "Аликвота 35 мл, допуск 0,05 мл",
    cSample: 0.124,
    vSample: 35,
    cTitrant: 0.1,
    timeLimit: 150,
    tolerance: { three: 0.05, two: 0.15, one: 0.3 },
    hint: "Допуск жёсткий: открывать кран «Струёй» после 40 мл нельзя.",
  },
];

/** Второй опыт того же движка: обратное титрование карбоната. */
export const BACK_LEVELS = [
  {
    id: "back-easy",
    mode: "back",
    title: "Навеска 50 мг",
    subtitle: "Избыток HCl 25,00 мл, остаток — щёлочью",
    cAcid: 0.1,
    vAcidMl: 25,
    carbonateMg: 50,
    cTitrant: 0.1,
    vSample: 50,
    timeLimit: 180,
    tolerance: { three: 0.15, two: 0.4, one: 0.8 },
    hint: "Чем больше карбоната, тем меньше уйдёт щёлочи: сначала добавьте кислоту.",
  },
  {
    id: "back-unknown",
    mode: "back",
    title: "Навеска неизвестна",
    subtitle: "Содержание карбоната в пробе стёрто",
    cAcid: 0.1,
    vAcidMl: 25,
    carbonateMg: 80,
    cTitrant: 0.1,
    vSample: 50,
    timeLimit: 210,
    tolerance: { three: 0.15, two: 0.4, one: 0.8 },
    hint: "Розовый держится — значит кислота кончилась. Дальше только капли.",
  },
  {
    id: "back-exam",
    mode: "back",
    title: "Зачётная проба",
    subtitle: "Навеска 35 мг, допуск 0,10 мл",
    cAcid: 0.1,
    vAcidMl: 25,
    carbonateMg: 35,
    cTitrant: 0.1,
    vSample: 50,
    timeLimit: 150,
    tolerance: { three: 0.1, two: 0.25, one: 0.5 },
    hint: "Объём эквивалента большой (18 мл): не торопитесь на последних миллилитрах.",
  },
];

/** Два опыта на одном движке. */
export const EXPERIMENTS = [
  { id: "direct", title: "Прямое титрование", subtitle: "HCl + NaOH, ответ — C(HCl)", levels: null },
  { id: "back", title: "Обратное титрование", subtitle: "CaCO3, избыток HCl, ответ — масса", levels: null },
];

export class Game {
  constructor({ onState, onFinish, onSound }) {
    this.onState = onState || (() => {});
    this.onFinish = onFinish || (() => {});
    this.onSound = onSound || (() => {});
    this.save = loadSave();
    this.screen = "menu";
    this.level = null;
    this.running = false;
    this.raf = null;
    this.last = 0;
    this.reset(null);
  }

  reset(level) {
    this.level = level;
    this.state = {
      vAcid: 0,
      valve: 0,
      ph: level
        ? level.mode === "back"
          ? 7
          : phTitration({ cSample: level.cSample, vSample: level.vSample, cTitrant: level.cTitrant, vTitrantMl: 0 })
        : 1,
      indicator: null,
      mode: level?.mode || "direct",
      acidAdded: (level?.mode || "direct") === "direct",
      stir: false,
      stirUntil: 0,
      timeLeft: level ? level.timeLimit : 0,
      started: false,
      finished: false,
      drops: 0,
      overshoot: false,
    };
    this.trueMl = !level
      ? 0
      : level.mode === "back"
        ? backEquivalence({ cAcid: level.cAcid, vAcidMl: level.vAcidMl, carbonateMg: level.carbonateMg, cTitrant: level.cTitrant })
        : equivalenceVolume({ cSample: level.cSample, vSample: level.vSample, cTitrant: level.cTitrant });
  }

  beginLevel(experimentId, levelId) {
    // Совместимость: beginLevel("training") — прямое титрование по id уровня.
    const single = arguments.length === 1;
    const exp = single ? null : EXPERIMENTS.find((item) => item.id === experimentId);
    const pool = single ? LEVELS : exp?.id === "back" ? BACK_LEVELS : LEVELS;
    const level = pool.find((item) => item.id === (single ? experimentId : levelId));
    if (!level) return;
    this.reset(level);
    this.screen = "play";
    this.running = true;
    this.last = performance.now();
    this.onState(this.snapshot());
    this.startLoop();
  }

  snapshot() {
    return {
      screen: this.screen,
      level: this.level,
      state: { ...this.state },
      readMl: roundBurette(this.state.vAcid),
      best: this.save[this.level?.id] || null,
      levels: LEVELS.map((item) => ({ ...item, best: this.save[item.id] || null })),
      experiments: EXPERIMENTS.map((exp) => ({
        ...exp,
        levels: (exp.id === "back" ? BACK_LEVELS : LEVELS).map((item) => ({ ...item, best: this.save[item.id] || null })),
      })),
    };
  }

  /** Кран: 0 — закрыт, 0.14 — капли, 0.62 — струя. */
  setValve(v) {
    if (!this.state.started) this.state.started = true;
    this.state.valve = v;
  }

  /** Обратное титрование: внести избыток кислоты к навеске. */
  addAcid() {
    if (this.state.mode !== "back" || this.state.acidAdded) return;
    this.state.acidAdded = true;
    this.state.ph = backTitrationPh({ ...this.level, vTitrantMl: 0 });
    this.onSound("click");
    this.onState(this.snapshot());
  }

  addIndicator() {
    if (this.state.indicator) return;
    this.state.indicator = "phenolphthalein";
    this.onSound("click");
    this.onState(this.snapshot());
  }

  stir() {
    this.state.stirUntil = performance.now() + 1100;
    this.state.stir = true;
    this.onSound("stir");
  }

  /**
   * Цикл игры: requestAnimationFrame + страховочный таймер.
   *
   * В некоторых webview (и в headless-проверке) rAF не вызывается вовсе —
   * тогда игра «замирает»: кран открыт, а объём не растёт. Таймер на 33 мс
   * держит физику живой; шаг защищён от двойного вызова по времени.
   */
  startLoop() {
    this.stopLoop();
    this.last = performance.now();
    this.raf = requestAnimationFrame((ts) => this.tick(ts));
    this.interval = setInterval(() => this.tick(performance.now()), 33);
  }

  stopLoop() {
    cancelAnimationFrame(this.raf);
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
  }

  tick(ts) {
    // Два источника кадров и разная частота: шаг считаем по реальному
    // времени. Иначе в фоновой вкладке (там rAF спит, а таймеры режут до
    // 1 Гц) один кадр = один шаг, и объём ползёт в 30 раз медленнее.
    const elapsed = Math.max(0, (ts - this.last) / 1000);
    if (elapsed < 0.008) return;
    this.last = ts;

    const STEP = 1 / 30;
    let remaining = Math.min(elapsed, 2); // больше 2 с за кадр не «догоняем»
    while (remaining > 0 && this.running) {
      const dt = Math.min(STEP, remaining);
      remaining -= dt;
      this.advance(dt);
    }
    if (!this.running) return;
    this.onState(this.snapshot());
  }

  /** Один физический шаг: кран, объём, pH, таймер. */
  advance(dt) {
    const st = this.state;
    if (!st.acidAdded) return;   // без избытка кислоты титровать нечего
    if (st.valve > 0) {
      const flow = flowPerSecond(st.valve);
      const before = st.vAcid;
      st.vAcid = Math.min(50, st.vAcid + flow * dt);
      if (st.valve > 0.2 && Math.floor(before * 4) !== Math.floor(st.vAcid * 4)) this.onSound("drip");
      if (st.vAcid >= 50) return this.finish("Бюретка пуста");
    }
    st.ph = this.level.mode === "back"
      ? backTitrationPh({ ...this.level, vTitrantMl: st.vAcid })
      : phTitration({ cSample: this.level.cSample, vSample: this.level.vSample, cTitrant: this.level.cTitrant, vTitrantMl: st.vAcid });
    if (st.started) {
      st.timeLeft = Math.max(0, st.timeLeft - dt);
      if (st.timeLeft === 0) return this.finish("Время вышло");
    }
    if (st.stirUntil && performance.now() > st.stirUntil) { st.stir = false; st.stirUntil = 0; }
  }

  /** Игрок фиксирует точку эквивалентности. */
  finish(reason) {
    if (this.state.finished) return;
    this.state.finished = true;
    this.running = false;
    this.stopLoop();

    const read = roundBurette(this.state.vAcid);
    const base = gradeTitration({ readMl: read, trueMl: this.trueMl });
    const tolerance = this.level.tolerance;
    let stars = base.stars;
    if (stars === 1 && base.error <= tolerance.one) stars = 1;
    if (stars === 3 && base.error > tolerance.three) stars = 2;
    if (stars === 2 && base.error > tolerance.two) stars = 1;

    const determined = this.level.mode === "back"
      ? carbonateMassMg({ cAcid: this.level.cAcid, vAcidMl: this.level.vAcidMl, cTitrant: this.level.cTitrant, vTitrantMl: read })
      : concentrationFrom({ cTitrant: this.level.cTitrant, vTitrantMl: read, vSample: this.level.vSample });
    const noIndicator = !this.state.indicator;
    const result = {
      reason: reason || null,
      readMl: read,
      trueMl: Number(this.trueMl.toFixed(2)),
      error: base.error,
      verdict: noIndicator ? "Без индикатора" : base.verdict,
      stars: noIndicator ? 0 : stars,
      mode: this.level.mode || "direct",
      determined: this.level.mode === "back" ? Number(determined.toFixed(1)) : Number(determined.toFixed(4)),
      trueConcentration: this.level.mode === "back" ? this.level.carbonateMg : this.level.cSample,
      timeLeft: Math.round(this.state.timeLeft),
      points: Math.round((noIndicator ? 0 : stars * 100) + Math.max(0, this.state.timeLeft) * 0.6),
    };
    this.screen = "result";
    if (result.stars > 0) saveRun(this.save, this.level.id, { stars: result.stars, error: result.error, timeLeft: result.timeLeft });
    this.onSound(result.stars >= 2 ? "win" : "fail");
    this.onFinish(result, this.snapshot());
  }

  toMenu() {
    this.running = false;
    this.stopLoop();
    this.screen = "menu";
    this.reset(null);
    this.onState(this.snapshot());
  }
}
