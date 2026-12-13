/**
 * Сцена лаборатории на canvas: бюретка, колба, капли, муть индикатора.
 *
 * Всё рисуется в «дизайнерских» координатах 360×640 и масштабируется под
 * экран — так одна и та же сцена одинаково выглядит на телефоне и на мониторе
 * и не расползается на разных DPR.
 */

import { mixLiquid, indicatorColor } from "./chem.js";

const DW = 360, DH = 640;

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.drops = [];
    this.splash = 0;
    this.t = 0;
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = this.canvas.getBoundingClientRect();
    // До первой раскладки rect бывает нулевым — тогда берём размер контейнера,
    // иначе canvas остаётся 1×1 и на экране пусто.
    const w = rect.width || this.canvas.parentElement?.clientWidth || window.innerWidth;
    const h = rect.height || 420;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** Капля отрывается от кончика бюретки. */
  spawnDrop() {
    if (this.drops.length > 40) return;
    this.drops.push({ y: 0, v: 0.9 + Math.random() * 0.5, r: 2.4 + Math.random() * 1.2, wob: Math.random() * 6 });
  }

  render(state, dt) {
    this.t += dt;
    const ctx = this.ctx;
    const { width: W, height: H } = this.canvas;
    ctx.clearRect(0, 0, W, H);

    // Масштаб: вписываем 360×640 в экран, выравнивая по ширине.
    const scale = Math.min(W / DW, H / DH);
    const ox = (W - DW * scale) / 2;
    const oy = (H - DH * scale) / 2;
    ctx.setTransform(scale, 0, 0, scale, ox, oy);

    this.drawBench(ctx);
    this.drawBurette(ctx, state);
    this.drawFlask(ctx, state);
    this.drawDrops(ctx, state, dt);
    this.drawLabels(ctx, state);
  }

  drawBench(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, DH);
    g.addColorStop(0, "#0e1726");
    g.addColorStop(1, "#0a1220");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, DW, DH);

    // Стеллаж-подставка: мягкая вертикальная тень под штативом.
    ctx.fillStyle = "rgba(255,255,255,0.03)";
    ctx.fillRect(96, 40, 168, 540);

    // Металлическая стойка.
    ctx.fillStyle = "#2b3648";
    ctx.fillRect(252, 60, 12, 500);
    ctx.fillStyle = "#39465c";
    ctx.fillRect(58, 552, 210, 14);
    ctx.fillStyle = "#232d3d";
    ctx.fillRect(58, 566, 210, 6);
  }

  drawBurette(ctx, state) {
    const x = 150, w = 34, top = 74, bottom = 300;
    const level = bottom - (state.vAcid / 50) * (bottom - top);   // 50 мл шкала

    // Стекло.
    this.glass(ctx, x, top, w, bottom - top, 16);
    // Жидкость в бюретке (кислота — почти прозрачная).
    const liqTop = Math.max(top + 4, level);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 3, liqTop, w - 6, bottom - liqTop);
    ctx.clip();
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, "rgba(160,205,235,0.35)");
    g.addColorStop(0.5, "rgba(205,235,255,0.55)");
    g.addColorStop(1, "rgba(140,185,215,0.35)");
    ctx.fillStyle = g;
    ctx.fillRect(x + 3, liqTop, w - 6, bottom - liqTop);
    ctx.restore();

    // Мениск.
    ctx.strokeStyle = "rgba(220,245,255,0.85)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 4, level);
    ctx.quadraticCurveTo(x + w / 2, level + 5, x + w - 4, level);
    ctx.stroke();

    // Деления шкалы 0…50 каждые 2 мл.
    ctx.strokeStyle = "rgba(200,220,240,0.35)";
    ctx.fillStyle = "rgba(200,220,240,0.55)";
    ctx.font = "8px ui-monospace, monospace";
    for (let ml = 0; ml <= 50; ml += 2) {
      const y = bottom - (ml / 50) * (bottom - top);
      const long = ml % 10 === 0;
      ctx.beginPath();
      ctx.moveTo(x + w - 1, y);
      ctx.lineTo(x + w - (long ? 12 : 7), y);
      ctx.stroke();
      if (long) ctx.fillText(String(ml), x + w + 3, y + 3);
    }

    // Кран: ручка поворачивается с углом.
    const valveY = bottom + 8;
    ctx.fillStyle = "#8b98ab";
    ctx.fillRect(x + w / 2 - 5, bottom, 10, 12);
    ctx.save();
    ctx.translate(x + w / 2, valveY + 10);
    ctx.rotate((state.valve || 0) * 1.1 - 0.2);
    ctx.fillStyle = state.valve > 0.02 ? "#7dd3fc" : "#64748b";
    this.roundRect(ctx, -16, -4, 32, 8, 4);
    ctx.fill();
    ctx.restore();

    // Кончик.
    ctx.fillStyle = "#9aa7ba";
    this.roundRect(ctx, x + w / 2 - 2, valveY + 16, 4, 14, 2);
    ctx.fill();
  }

  drawFlask(ctx, state) {
    const cx = 150, neck = 372, base = 540, half = 66;
    // Колба Эрленмейера: горло → конус.
    ctx.beginPath();
    ctx.moveTo(cx - 15, neck);
    ctx.lineTo(cx + 15, neck);
    ctx.lineTo(cx + half, base - 12);
    ctx.quadraticCurveTo(cx + half + 4, base, cx + half - 12, base);
    ctx.lineTo(cx - half + 12, base);
    ctx.quadraticCurveTo(cx - half - 4, base, cx - half, base - 12);
    ctx.closePath();
    ctx.save();
    ctx.clip();

    // Фон колбы.
    ctx.fillStyle = "rgba(255,255,255,0.03)";
    ctx.fillRect(cx - half, neck, half * 2, base - neck);

    // Жидкость: объём от 50 мл (аликвота) + добавлено.
    const total = 50 + (state.vAcid || 0);
    const filled = Math.min(1, total / 120);
    const surface = base - 12 - filled * (base - neck - 30);
    const liquid = mixLiquid(state.ph, state.indicator);
    const g = ctx.createLinearGradient(0, surface, 0, base);
    g.addColorStop(0, `rgba(${liquid.r},${liquid.g},${liquid.b},${Math.min(0.95, liquid.a + 0.15)})`);
    g.addColorStop(1, `rgba(${Math.max(0, liquid.r - 26)},${Math.max(0, liquid.g - 22)},${Math.max(0, liquid.b - 18)},${liquid.a})`);
    ctx.fillStyle = g;
    ctx.fillRect(cx - half, surface, half * 2, base - surface);

    // Поверхность: эллипс-мениск.
    ctx.beginPath();
    ctx.ellipse(cx, surface, half - 8, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${0.10 + (state.vAcid ? 0.06 : 0)})`;
    ctx.fill();

    // Вихрь при перемешивании: три дуги, вращающиеся вокруг оси.
    if (state.stir) {
      ctx.strokeStyle = `rgba(255,255,255,${0.10 + 0.05 * Math.sin(this.t * 6)})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const rx = 20 + i * 12;
        ctx.beginPath();
        ctx.ellipse(cx, surface + 8, rx, 5 + i * 2, this.t * 2 + i, 0, Math.PI * 1.2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Стекло поверх жидкости.
    ctx.beginPath();
    ctx.moveTo(cx - 15, neck);
    ctx.lineTo(cx + 15, neck);
    ctx.lineTo(cx + half, base - 12);
    ctx.quadraticCurveTo(cx + half + 4, base, cx + half - 12, base);
    ctx.lineTo(cx - half + 12, base);
    ctx.quadraticCurveTo(cx - half - 4, base, cx - half, base - 12);
    ctx.closePath();
    ctx.strokeStyle = "rgba(226,245,255,0.5)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Блик по стеклу — сразу читается как «стекло», а не как круг.
    ctx.beginPath();
    ctx.moveTo(cx - half + 18, neck + 20);
    ctx.lineTo(cx - 26, base - 26);
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 5;
    ctx.stroke();

    // Штрих-метка «50 мл» на колбе.
    ctx.fillStyle = "rgba(226,245,255,0.45)";
    ctx.font = "8px ui-monospace, monospace";
    ctx.fillText("50", cx + half - 16, base - 70);
  }

  drawDrops(ctx, state, dt) {
    const tipY = 404;
    // Новая капля — по скорости потока (медленно = редко, быстро = струйка).
    if (state.valve > 0.02) {
      this.acc = (this.acc || 0) + dt * (6 + state.valve * 26);
      while (this.acc >= 1) { this.acc -= 1; this.spawnDrop(); }
    }
    for (const drop of this.drops) {
      drop.v += dt * 140;
      drop.y += drop.v * dt;
      const y = tipY + drop.y;
      const wobble = Math.sin(this.t * 8 + drop.wob) * 1.4;
      ctx.beginPath();
      ctx.ellipse(150 + wobble, y, drop.r, drop.r * 1.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(190,225,245,0.75)";
      ctx.fill();
    }
    // Капли долетели до поверхности жидкости — всплеск.
    const surface = this.liquidSurface || 470;
    for (const drop of this.drops) {
      if (tipY + drop.y >= surface) this.splash = Math.min(1, this.splash + 0.4);
    }
    this.drops = this.drops.filter((d) => tipY + d.y < surface + 6);
    if (this.splash > 0) {
      const k = this.splash;
      ctx.beginPath();
      ctx.ellipse(150, surface, 10 + k * 16, 3 + k * 4, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,255,255,${k * 0.5})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      this.splash = Math.max(0, this.splash - dt * 2.2);
    }
  }

  drawLabels(ctx, state) {
    ctx.fillStyle = "rgba(190,215,240,0.75)";
    ctx.font = "bold 11px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText("NaOH 0,100 М", 196, 96);
    ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
    ctx.fillStyle = "rgba(160,185,210,0.6)";
    ctx.fillText("бюретка", 196, 110);

    ctx.fillStyle = "rgba(190,215,240,0.75)";
    ctx.font = "bold 11px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(state.mode === "back" ? "CaCO3 + HCl (изб.)" : "HCl + фенолфталеин", 222, 420);
    ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
    ctx.fillStyle = "rgba(160,185,210,0.6)";
    ctx.fillText(`${((state.mode === "back" ? 50 + 25 : 50) + (state.vAcid || 0)).toFixed(1)} мл`, 222, 434);

    // Тонкая рамка pH-«датчика» — игра честно показывает кислотность.
    const tint = indicatorColor(state.ph, state.indicator);
    ctx.fillStyle = `rgba(${tint.r},${tint.g},${tint.b},${0.15 + tint.alpha * 0.5})`;
    this.roundRect(ctx, 258, 470, 56, 26, 8);
    ctx.fill();
    ctx.fillStyle = "rgba(235,245,255,0.9)";
    ctx.font = "bold 12px ui-monospace, monospace";
    ctx.fillText(`pH ${state.ph.toFixed(2)}`, 266, 488);
  }

  glass(ctx, x, y, w, h, r) {
    ctx.beginPath();
    this.roundRect(ctx, x, y, w, h, r);
    ctx.fillStyle = "rgba(255,255,255,0.055)";
    ctx.fill();
    ctx.strokeStyle = "rgba(226,245,255,0.45)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
