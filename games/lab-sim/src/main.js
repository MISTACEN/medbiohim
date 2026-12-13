/**
 * Точка входа: меню → игра → результат.
 *
 * Здесь только связка DOM и правил: правила в game.js, химия в chem.js,
 * сцена на canvas в scene.js. Так каждую часть можно менять отдельно — и
 * позже упаковать это же ядро в приложение (Tauri/Electron для Steam)
 * без переписывания.
 */
import { Game, LEVELS, EXPERIMENTS } from "./game.js";
import { Scene } from "./scene.js";
import { playSound } from "./audio.js";
import { labSessionFromUrl, submitToJournal } from "./submit.js";
import { QUAL_LEVELS } from "./qual.js";
import { createQualLab } from "./qual-ui.js";
import { loadSave, saveRun } from "./save.js";

// Ошибки игры не должны молча убивать цикл: пишем их в window.__labErrors,
// чтобы их было видно и в консоли, и в проверке на проде.
window.__labErrors = [];
window.addEventListener("error", (event) => {
  window.__labErrors.push(String(event.message || event.error || "error"));
});
window.addEventListener("unhandledrejection", (event) => {
  window.__labErrors.push(String(event.reason || "rejection"));
});

const $ = (id) => document.getElementById(id);
const screens = { menu: $("menu"), play: $("play"), qual: $("qual"), result: $("result") };

function show(name) {
  for (const [key, node] of Object.entries(screens)) node.hidden = key !== name;
}

function starsText(n) {
  return "★".repeat(n) + "☆".repeat(Math.max(0, 3 - n));
}

const qualLab = createQualLab({
  onFinish: (summary) => {
    // null — вышли в меню; иначе запоминаем лучший результат уровня (как у
    // титрования) и показываем звёзды в меню.
    if (!summary) {
      show("menu");
      if (lastSnapshot) renderMenu(lastSnapshot);
      return;
    }
    const store = loadSave();
    saveRun(store, `qual:${summary.level}`, { stars: summary.stars, points: summary.points, error: -summary.points });
    show("qual");
  },
  onSound: playSound,
});

$("qual-back").addEventListener("click", () => qualLab.back());
$("qual-menu").addEventListener("click", () => {
  show("menu");
  if (lastSnapshot) renderMenu(lastSnapshot);
});

const scene = new Scene($("scene"));
const game = new Game({
  onState: renderState,
  onFinish: renderResult,
  onSound: playSound,
});

let lastResult = null;
let lastSnapshot = null;

function renderMenu(snapshot) {
  const list = $("levels");
  list.innerHTML = "";
  // Два опыта на одном движке: прямое и обратное титрование.
  for (const experiment of snapshot.experiments || [{ id: "direct", title: "Титрование", levels: snapshot.levels }]) {
    const heading = document.createElement("p");
    heading.className = "kicker";
    heading.textContent = experiment.title;
    list.appendChild(heading);
    for (const level of experiment.levels || []) {
      const button = document.createElement("button");
      button.className = "level";
      button.dataset.level = level.id;
      button.dataset.experiment = experiment.id;
      button.innerHTML = `
        <span><h2>${level.title}</h2><p>${level.subtitle}</p></span>
        <span class="stars">${level.best ? starsText(level.best.stars) : "—"}</span>`;
      button.addEventListener("click", () => game.beginLevel(experiment.id, level.id));
      list.appendChild(button);
    }
  }

  // Качественный анализ: пробирка и полка реагентов (по методичке практикума).
  const qualHeading = document.createElement("p");
  qualHeading.className = "kicker";
  qualHeading.textContent = "Качественный анализ";
  list.appendChild(qualHeading);
  const qualStore = loadSave();
  for (const level of QUAL_LEVELS) {
    const best = qualStore[`qual:${level.id}`];
    const button = document.createElement("button");
    button.className = "level";
    button.dataset.qualLevel = level.id;
    button.innerHTML = `
      <span><h2>${level.title}</h2><p>${level.subtitle}</p></span>
      <span class="stars">${best ? starsText(best.stars) : "—"}</span>`;
    button.addEventListener("click", () => { show("qual"); qualLab.startLevel(level.id); });
    list.appendChild(button);
  }
}

function fmtMl(value) {
  return `${value.toFixed(2).replace(".", ",")} мл`;
}

function renderState(snapshot) {
  lastSnapshot = snapshot;
  if (snapshot.screen === "menu") {
    show("menu");
    renderMenu(snapshot);
    return;
  }
  if (snapshot.screen === "play") {
    show("play");
    const level = snapshot.level;
    $("level-title").textContent = level.title;
    $("level-sub").textContent = level.subtitle;
    const left = Math.max(0, Math.round(snapshot.state.timeLeft));
    $("timer").textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    $("timer").classList.toggle("low", left <= 30);
    $("read").textContent = fmtMl(snapshot.readMl);
    $("ph").textContent = snapshot.state.ph.toFixed(2);
    const flow = snapshot.state.valve > 0.3 ? "струя" : snapshot.state.valve > 0 ? "капли" : "закрыт";
    $("flow").textContent = flow;
    const mode = snapshot.state.mode || "direct";
    const acid = $("add-acid");
    acid.hidden = mode !== "back";
    acid.disabled = Boolean(snapshot.state.acidAdded);
    acid.textContent = snapshot.state.acidAdded ? "Кислота внесена" : "Добавить HCl 25,00 мл";
    const indicator = $("indicator");
    indicator.textContent = snapshot.state.indicator ? "Индикатор добавлен" : "Добавить индикатор";
    indicator.classList.toggle("on", Boolean(snapshot.state.indicator));
    indicator.disabled = Boolean(snapshot.state.indicator);
    $("finish").disabled = !snapshot.state.indicator || !snapshot.state.acidAdded;
    $("hint").textContent = !snapshot.state.acidAdded
      ? "Сначала внесите избыток HCl (25,00 мл) — иначе титровать нечего."
      : snapshot.state.indicator
        ? level.hint
        : "Добавьте фенолфталеин — без индикатора точку не поймать.";
  }
}

function renderResult(result, snapshot) {
  lastResult = result;
  lastSnapshot = snapshot;
  show("result");
  $("stars").textContent = starsText(result.stars);
  // Причину («бюретка пуста») показываем только у провала: рядом с
  // «Точное титрование» она звучит как противоречие.
  $("verdict").textContent = result.stars === 0 && result.reason ? `${result.verdict} · ${result.reason}` : result.verdict;
  $("fact-read").textContent = fmtMl(result.readMl);
  $("fact-true").textContent = fmtMl(result.trueMl);
  $("fact-error").textContent = `±${fmtMl(result.error)}`;
  $("fact-points").textContent = String(result.points);
  // Опыт заканчивается концентрацией, а не объёмом: объём — инструмент, ответ — C(HCl).
  const isBack = result.mode === "back";
  const shown = (value) => isBack
    ? `${Number(value).toFixed(1).replace(".", ",")} мг`
    : `${Number(value).toFixed(3).replace(".", ",")} М`;
  $("fact-conc").closest("div").firstElementChild.textContent = isBack ? "Ваша масса CaCO3" : "Ваша C(HCl)";
  $("fact-conc-true").closest("div").firstElementChild.textContent = isBack ? "Истинная масса" : "Истинная C(HCl)";
  $("fact-conc").textContent = shown(result.determined);
  $("fact-conc-true").textContent = shown(result.trueConcentration);

  const sessionId = labSessionFromUrl();
  const journal = $("journal");
  if (!sessionId) {
    journal.hidden = true;
  } else {
    journal.hidden = false;
    journal.textContent = "Отправляю результат в журнал лабораторных…";
    void submitToJournal({ sessionId, result }).then((sent) => {
      const grade = sent?.grade ? ` (${sent.grade.score}/${sent.grade.max_score})` : "";
      journal.textContent = sent.ok
        ? `Результат записан в журнал лабораторных MEDBIOHIM${grade}.`
        : sent.reason === "no-checkpoints"
          ? "В этой лабораторной нет контрольных точек — опыт некуда записать."
          : sent.reason === "finish-failed"
            ? `Контрольная точка ушла${grade}, но завершить лабораторную не удалось: ${sent.message || "откройте её в журнале"}.`
            : "Не удалось отправить в журнал: нет сети или сессия истекла. Результат сохранён на устройстве.";
    });
  }

  const experiment = (snapshot.experiments || []).find((exp) => (exp.levels || []).some((level) => level.id === snapshot.level.id));
  const levels = experiment?.levels || LEVELS;
  const index = levels.findIndex((level) => level.id === snapshot.level.id);
  $("next").hidden = index < 0 || index >= levels.length - 1;
  $("next").onclick = () => game.beginLevel(experiment?.id || "direct", levels[Math.min(levels.length - 1, index + 1)].id);
}

/* Кран: держим палец — течёт, отпускаем — закрывается. */
for (const button of document.querySelectorAll(".valve")) {
  const valve = Number(button.dataset.valve);
  const open = (event) => {
    event.preventDefault();
    button.classList.add("pressed");
    game.setValve(valve);
  };
  const close = () => {
    button.classList.remove("pressed");
    game.setValve(0);
  };
  button.addEventListener("pointerdown", open);
  button.addEventListener("pointerup", close);
  button.addEventListener("pointercancel", close);
  button.addEventListener("pointerleave", close);
}

$("add-acid").addEventListener("click", () => game.addAcid());
$("indicator").addEventListener("click", () => game.addIndicator());
$("stir").addEventListener("click", () => game.stir());
$("finish").addEventListener("click", () => game.finish(null));
$("back").addEventListener("click", () => { game.toMenu(); });
$("to-menu").addEventListener("click", () => { game.toMenu(); });
$("retry").addEventListener("click", () => { if (lastSnapshot?.level) game.beginLevel(lastSnapshot.level.id); });

document.addEventListener("keydown", (event) => {
  if (game.screen !== "play") return;
  if (event.key === "ArrowDown" || event.key === " ") { event.preventDefault(); game.setValve(0.14); }
  if (event.key === "ArrowUp") { event.preventDefault(); game.setValve(0.62); }
  if (event.key === "Enter") game.finish(null);
});
document.addEventListener("keyup", (event) => {
  if (game.screen !== "play") return;
  if (["ArrowDown", "ArrowUp", " "].includes(event.key)) game.setValve(0);
});

/* Анимация сцены: играет всегда, даже когда открыт результат (фон живой). */
let lastFrame = performance.now();
function frame(now) {
  try {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (screen_is("play")) {
      scene.resize();
      scene.render(game.state, dt);
    }
  } catch (error) {
    if (window.__labErrors.length < 20) window.__labErrors.push("frame: " + String(error && error.stack || error));
  }
  requestAnimationFrame(frame);
}

// Страховка от webview, где rAF не тикает: сцена всё равно обновляется.
setInterval(() => frame(performance.now()), 40);
function screen_is(name) { return !screens[name].hidden; }

window.addEventListener("resize", () => scene.resize());
scene.resize();
renderState(game.snapshot());
requestAnimationFrame(frame);

// Для проверки из консоли и автотестов: состояние игры доступно, но не
// подменяет правила — тесты играют теми же кнопками, что и человек.
window.__labSim = { game, scene, LEVELS, EXPERIMENTS };
