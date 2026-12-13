/**
 * Звук через WebAudio без файлов: капля — короткий пинг с падающей высотой,
 * стекло — шорох, победа — аккорд. Звук всегда опционален: без него игра
 * остаётся полной (и на iOS до первого касания контекст спит).
 */
let ctx = null;

function context() {
  if (ctx) return ctx;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  return ctx;
}

function blip(freq, dur = 0.08, type = "sine", gain = 0.05) {
  const ac = context();
  if (!ac || ac.state === "suspended") return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.value = gain;
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
  osc.connect(g).connect(ac.destination);
  osc.start();
  osc.stop(ac.currentTime + dur);
}

export function playSound(kind) {
  const ac = context();
  if (ac && ac.state === "suspended") ac.resume().catch(() => {});
  if (kind === "drip") blip(680 + Math.random() * 120, 0.06, "sine", 0.03);
  else if (kind === "click") blip(420, 0.05, "triangle", 0.04);
  else if (kind === "stir") blip(180, 0.25, "sawtooth", 0.02);
  else if (kind === "win") { [523, 659, 784].forEach((f, i) => setTimeout(() => blip(f, 0.16, "sine", 0.06), i * 110)); }
  else if (kind === "fail") blip(160, 0.3, "sawtooth", 0.05);
  // Качественный анализ: «есть признак» и «признака нет» звучат по-разному,
  // чтобы реакция читалась и без взгляда на пробирку.
  else if (kind === "ok") blip(760, 0.12, "sine", 0.05);
  else if (kind === "drop") blip(300, 0.08, "triangle", 0.03);
}
