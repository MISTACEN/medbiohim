/**
 * Экран качественного анализа: пробирка, полка реагентов, журнал наблюдений.
 *
 * Правила — в qual.js (матрица реакций, оценка). Здесь только DOM и переходы:
 * взять пробу → капать реагенты → прочитать признак → выбрать группу.
 */
import {
  GROUPS, REAGENTS, SAMPLES, QUAL_LEVELS,
  reactionFor, gradeSample, levelVerdict,
} from "./qual.js";

const $ = (id) => document.getElementById(id);

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createQualLab({ onFinish, onSound }) {
  const screen = $("qual");
  const title = $("qual-title");
  const sub = $("qual-sub");
  const progress = $("qual-progress");
  const liquid = $("qual-liquid");
  const tubeHint = $("qual-hint");
  const shelf = $("qual-shelf");
  const log = $("qual-log");
  const groups = $("qual-groups");
  const result = $("qual-result");

  let level = null;
  let queue = [];
  let current = null;
  let used = 0;
  let points = 0;
  let maxPoints = 0;
  let answered = 0;

  function show(on) {
    screen.hidden = !on;
  }

  function reset() {
    used = 0;
    points = 0;
    maxPoints = 0;
    answered = 0;
    queue = [];
    current = null;
    result.hidden = true;
    log.innerHTML = "";
    groups.innerHTML = "";
    liquid.style.background = "linear-gradient(180deg, rgba(226,236,240,.7), rgba(148,163,184,.35))";
    liquid.dataset.state = "idle";
  }

  function startLevel(levelId) {
    level = QUAL_LEVELS.find((item) => item.id === levelId) || QUAL_LEVELS[0];
    reset();
    maxPoints = level.samples * 30;
    const pool = shuffle(level.pool.map((id) => SAMPLES.find((sample) => sample.id === id)).filter(Boolean));
    queue = pool.slice(0, level.samples);
    show(true);
    title.textContent = level.title;
    sub.textContent = level.subtitle;
    nextSample();
  }

  function nextSample() {
    current = queue.shift() || null;
    if (!current) {
      finishLevel();
      return;
    }
    used = 0;
    log.innerHTML = "";
    groups.innerHTML = "";
    liquid.style.background = "linear-gradient(180deg, rgba(226,236,240,.7), rgba(148,163,184,.35))";
    progress.textContent = `Проба ${answered + 1} из ${level.samples}`;
    tubeHint.textContent = level.known
      ? `В пробирке: ${current.name}. Проверьте реагенты и подтвердите группу.`
      : "Вещество неизвестно. Добавьте реагент — признак подскажет группу.";
    renderShelf();
    renderGroups();
  }

  function renderShelf() {
    shelf.innerHTML = "";
    for (const reagent of Object.values(REAGENTS)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chip";
      button.textContent = reagent.label;
      button.dataset.reagent = reagent.id;
      button.addEventListener("click", () => addReagent(reagent));
      shelf.appendChild(button);
    }
  }

  function addReagent(reagent) {
    if (!current) return;
    const reaction = reactionFor(current.group, reagent.id);
    used += 1;
    onSound?.(reaction.positive ? "ok" : "drop");

    const row = document.createElement("p");
    row.className = "log-row" + (reaction.positive ? " positive" : "");
    row.innerHTML = `<b>${reagent.label}</b> — ${reaction.observation}`;
    log.appendChild(row);

    if (reaction.color) {
      liquid.style.background = `linear-gradient(180deg, ${reaction.color}cc, ${reaction.color}66)`;
      liquid.dataset.state = reaction.precipitate ? "precipitate" : reaction.mirror ? "mirror" : "tinted";
    } else if (reaction.gas) {
      liquid.dataset.state = "gas";
      liquid.classList.add("bubbling");
      window.setTimeout(() => liquid.classList.remove("bubbling"), 1200);
    }
    if (!reaction.positive && level.hints) {
      tubeHint.textContent = "Признака нет — это тоже информация: проба на эту группу отрицательная.";
    }
  }

  function renderGroups() {
    groups.innerHTML = "";
    for (const group of Object.values(GROUPS)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chip";
      button.textContent = group.label;
      button.dataset.group = group.id;
      button.addEventListener("click", () => answer(group.id));
      groups.appendChild(button);
    }
  }

  function answer(groupId) {
    if (!current) return;
    const correct = groupId === current.group;
    const graded = gradeSample({ correct, reagentsUsed: used, group: current.group });
    points += graded.points;
    answered += 1;
    onSound?.(correct ? "win" : "fail");

    const verdict = document.createElement("p");
    verdict.className = "log-row " + (correct ? "positive" : "negative");
    verdict.innerHTML = correct
      ? `Верно: <b>${GROUPS[current.group].label}</b>${current.name.toLowerCase() === GROUPS[current.group].label.toLowerCase() ? "" : ` — это ${current.name}`}. +${graded.points} очков (${graded.extra ? `лишних реагентов: ${graded.extra}` : "без лишних"}).`
      : `Неверно. Это <b>${GROUPS[current.group].label}</b> (${current.name}). 0 очков.`;
    log.appendChild(verdict);
    groups.innerHTML = "";

    const next = document.createElement("button");
    next.type = "button";
    next.className = "primary";
    next.textContent = "Следующая проба";
    next.addEventListener("click", nextSample);
    groups.appendChild(next);
  }

  function finishLevel() {
    const { stars, ratio } = levelVerdict(points, maxPoints);
    result.hidden = false;
    $("qual-stars").textContent = "★".repeat(stars) + "☆".repeat(Math.max(0, 3 - stars));
    $("qual-verdict").textContent =
      ratio >= 0.9 ? "Отличный анализ" : ratio >= 0.6 ? "Группы определены" : "Есть ошибки в выводах";
    $("qual-points").textContent = `${points} из ${maxPoints}`;
    title.textContent = level.title;
    sub.textContent = "Готово";
    progress.textContent = "";
    shelf.innerHTML = "";
    groups.innerHTML = "";
    onFinish?.({ level: level.id, stars, points, maxPoints });
  }

  function back() {
    show(false);
    onFinish?.(null);
  }

  return { startLevel, show, back };
}
