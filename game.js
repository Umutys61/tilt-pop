import { Game, SIZE, DIRS } from "./rules.js";

const $ = id => document.getElementById(id);
const root = document.documentElement;
const board = $("board"), layer = $("pieces");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const tr = () => root.dataset.lang === "tr";
const number = n => n.toLocaleString(root.dataset.lang);
const wait = ms => new Promise(done => setTimeout(done, ms));
const col = p => p % SIZE, row = p => SIZE - 1 - Math.floor(p / SIZE);

let game, pieces, best = 0, busy = false, queued = "", played = false, hintDir = "";

/* Ses: kapalı başlar, dosyalar ilk açılışta iner. */
const sound = { on: false, context: null, clips: {} };
async function toggleSound() {
  sound.on = !sound.on;
  $("sound").setAttribute("aria-pressed", sound.on);
  if (!sound.on || sound.context) return;
  sound.context = new AudioContext();
  await Promise.all(["slide", "pop", "bomb", "rocket", "over"].map(async name => {
    const data = await (await fetch(`sfx/${name}.wav`)).arrayBuffer();
    sound.clips[name] = await sound.context.decodeAudioData(data);
  }));
}
function hear(name, rate = 1) {
  if (!sound.on || !sound.clips[name]) return;
  const source = sound.context.createBufferSource(), gain = sound.context.createGain();
  source.buffer = sound.clips[name];
  source.playbackRate.value = rate;
  gain.gain.value = .5;
  source.connect(gain).connect(sound.context.destination);
  source.start();
}

/* Tahta */
const spot = p => `translate(${col(p) * 100}%, ${row(p) * 100}%)`;
const art = cell => cell.color < 0 ? (cell.color < -1 ? "rainbow" : "gray") : (cell.charge || "block") + cell.color;

function sprite(name, size) {
  const img = new Image(size, Math.round(size * 148 / 144));
  img.src = `img/${name}.webp`;
  img.alt = "";
  img.draggable = false;
  return img;
}

function place(p, cell, from) {
  const el = document.createElement("div");
  el.className = "piece";
  el.append(sprite(art(cell), 144));
  el.style.transform = spot(p);
  layer.append(el);
  pieces.set(p, el);
  if (from) el.firstChild.animate([from, { transform: "none", opacity: 1 }], { duration: calm.matches ? 0 : 200, easing: "cubic-bezier(.3,1.5,.6,1)" });
  return el;
}

function center(cells) {
  const mean = f => cells.reduce((sum, p) => sum + f(p), 0) / cells.length;
  return [(mean(col) + .5) / SIZE * 100, (mean(row) + .5) / SIZE * 100];
}

function drop(el, x, y, frames, duration, easing = "ease-out") {
  el.style.left = x + "%";
  el.style.top = y + "%";
  layer.append(el);
  el.animate(frames, { duration, easing, fill: "forwards" }).finished.then(() => el.remove());
}

function floatText(text, cells, chain) {
  const el = document.createElement("b"), [x, y] = center(cells);
  el.className = chain ? "float chain" : "float";
  el.textContent = text;
  const rise = calm.matches ? 0 : 60;
  drop(el, Math.min(84, Math.max(16, x)), Math.max(10, y), [
    { transform: "translate(-50%,-50%) scale(.6)", opacity: 0 },
    { transform: "translate(-50%,-50%) scale(1.1)", opacity: 1, offset: .2 },
    { transform: "translate(-50%,-50%) scale(1)", opacity: 1, offset: .65 },
    { transform: `translate(-50%, calc(-50% - ${rise}px))`, opacity: 0 }], 850);
}

function burst(p, color) {
  const [x, y] = center([p]);
  for (let i = 0; i < 4; i++) {
    const bit = sprite(`shard${color < 0 ? 5 : color}${i % 2}`, 40), angle = Math.random() * 6.3, far = 60 + Math.random() * 110;
    bit.className = "bit";
    drop(bit, x, y, [
      { transform: "translate(-50%,-50%)", opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(angle) * far}%), calc(-50% + ${Math.sin(angle) * far}%))`, opacity: 1, offset: .4 },
      { transform: `translate(calc(-50% + ${Math.cos(angle) * far * 2}%), calc(-50% + ${Math.sin(angle) * far * 2 + 160}%)) rotate(${far * 3}deg) scale(.5)`, opacity: 0 }], 560);
  }
}

function remove(p, color) {
  const el = pieces.get(p);
  if (!el) return;
  pieces.delete(p);
  const end = () => el.remove();
  if (calm.matches) return end();
  el.firstChild.animate([{ transform: "scale(1)" }, { transform: "scale(1.18)", offset: .3 }, { transform: "scale(.2)", opacity: 0 }], { duration: 240, fill: "forwards" }).finished.then(end);
  setTimeout(burst, 70, p, color);
}

function shake(x, y, duration = 170) {
  if (calm.matches) return;
  board.animate([{ transform: "none" }, { transform: `translate(${x}px,${y}px)`, offset: .3 }, { transform: `translate(${-x / 3}px,${-y / 3}px)`, offset: .65 }, { transform: "none" }], { duration, easing: "ease-out" });
}

// Roket: patladığı yerden satırın veya sütunun iki ucuna uzanan, tahtadan taşmayan ışık.
function beam({ at, charge }) {
  hear("rocket");
  shake(charge === "row" ? 7 : 0, charge === "row" ? 0 : 7, 200);
  if (calm.matches) return;
  const light = document.createElement("i"), [x, y] = center([at]), row = charge === "row", axis = row ? "X" : "Y";
  light.className = "beam " + charge;
  light.style.transformOrigin = row ? x + "% 50%" : "50% " + y + "%";
  drop(light, row ? 50 : x, row ? y : 50, [
    { transform: `translate(-50%,-50%) scale${axis}(.05)`, opacity: 1 },
    { transform: "translate(-50%,-50%)", opacity: 1, offset: .45 },
    { transform: "translate(-50%,-50%)", opacity: 0 }], 360);
}

const show = {
  async slide({ moves }) {
    const longest = Math.max(...moves.map(m => Math.abs(col(m.from) - col(m.to)) + Math.abs(row(m.from) - row(m.to))), 0);
    const duration = calm.matches ? 0 : 100 + 18 * longest;
    const moving = moves.map(m => { const el = pieces.get(m.from); pieces.delete(m.from); return [el, m]; });
    for (const [el, m] of moving) {
      pieces.set(m.to, el);
      el.style.transform = spot(m.to);
      el.animate([{ transform: spot(m.from) }, { transform: spot(m.to) }], { duration, easing: "cubic-bezier(.4,.1,.5,1)" });
    }
    hear("slide");
    await wait(duration + 20);
  },
  async pop({ chain, gift, groups, gray, blasts, born }) {
    hear("pop", 1 + .12 * (chain - 1));
    for (const g of groups) { g.cells.forEach(p => remove(p, g.color)); floatText("+" + g.points, g.cells); }
    gray.forEach(p => remove(p, -1));
    for (const b of blasts) {
      if (b.charge === "bomb") {
        const ring = document.createElement("i"), [x, y] = center([b.at]);
        ring.className = "ring";
        hear("bomb");
        shake(5, 7, 240);
        if (!calm.matches) drop(ring, x, y, [{ transform: "translate(-50%,-50%) scale(.4)", opacity: 1 }, { transform: "translate(-50%,-50%) scale(3.4)", opacity: 0 }], 380);
      } else beam(b);
      b.cells.forEach(p => remove(p, -1));
      if (b.points) floatText("+" + b.points, b.cells);
    }
    if (chain > 1 && !gift) floatText("×" + chain, [24], true);
    await wait(250);
    if (born.length) {
      born.forEach(b => place(b.at, b.cell, { transform: "scale(.2)", opacity: 0 }));
      await wait(200);
    }
  },
  async spawn({ cells, dir }) {
    const [dx, dy] = DIRS[dir];
    for (const c of cells) place(c.at, c.cell, { transform: `translate(${-dx * 70}%, ${dy * 70}%)`, opacity: 0 });
    await wait(150);
  },
  async refill({ cells }) {
    for (const c of cells) place(c.at, c.cell, { transform: "scale(.2)", opacity: 0 });
    await wait(240);
  },
  async clear({ points }) { floatText("+" + points, [24], true); await wait(500); },
  async stage({ number: n }) { floatText((tr() ? "KADEME " : "STAGE ") + n, [31], true); await wait(400); },
  async over() { hear("over"); await wait(500); $("over").hidden = false; $("again").focus({ preventScroll: true }); }
};

function status() {
  best = Math.max(best, game.score);
  $("score").textContent = $("final").textContent = number(game.score);
  $("best").textContent = number(best);
  document.querySelectorAll("[data-stage]").forEach(el => { el.textContent = game.stage.number; });
  const { from, to } = game.stage;
  $("fill").style.transform = `translateX(${Math.min(1, (game.popped - from) / (to - from)) * 100 - 100}%)`;
  $("next").replaceChildren(...game.next.map(cell => { const slot = document.createElement("i"); slot.append(sprite(art(cell), 34)); return slot; }));
  board.classList.toggle("danger", game.board.filter(c => !c).length < 2 * game.next.length + 2);
}

async function move(dir) {
  if (busy) { queued = dir; return; }
  if (game.over) return;
  const before = game.score, events = game.step(dir);
  if (!events.length) { shake(DIRS[dir][0] * 7, -DIRS[dir][1] * 7); return; }
  played = true;
  $("finger").getAnimations().forEach(a => a.cancel());
  busy = true;
  for (const event of events) await show[event.type](event);
  status();
  if (game.score > before) $("say").textContent = (tr() ? "Skor " : "Score ") + number(game.score);
  busy = false;
  if (queued) { const next = queued; queued = ""; move(next); }
}

// İlk hamlesi patlayan bir tahta seçilir; parmak o yönü gösterir. Kurallar değişmez.
function start() {
  let hint = "";
  for (let tries = 0; !hint && tries < 60; tries++) {
    const seed = Math.floor(Math.random() * 2 ** 31);
    game = new Game(seed);
    hint = ["left", "right", "up"].find(dir => new Game(seed).step(dir)[1]?.type === "pop") || "";
  }
  queued = "";
  pieces = new Map();
  layer.replaceChildren();
  game.board.forEach((cell, p) => { if (cell) place(p, cell); });
  $("over").hidden = true;
  status();
  hintDir = hint;
  point();
}

function point() {
  if (played || !hintDir || calm.matches || !board.offsetWidth) return;
  const [dx, dy] = DIRS[hintDir];
  $("finger").getAnimations().forEach(a => a.cancel());
  $("finger").animate([
    { transform: `translate(${-dx * 90}%, ${dy * 80}%)`, opacity: 0 },
    { transform: `translate(${-dx * 90}%, ${dy * 80}%)`, opacity: 1, offset: .2 },
    { transform: `translate(${dx * 90}%, ${-dy * 80}%)`, opacity: 1, offset: .65 },
    { transform: `translate(${dx * 90}%, ${-dy * 80}%)`, opacity: 0, offset: .8 },
    { opacity: 0 }], { duration: 1600, iterations: 3, delay: 900, easing: "ease-in-out" });
}

/* Girdi: kaydırma, ok tuşları, yön düğmeleri */
const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
// Telefondaki oyun ekranında kaydırma her yerden başlayabilir; sayfa değil bloklar oynar.
const screen = document.querySelector(".screen");
let grab = null;
screen.addEventListener("pointerdown", e => {
  if (!e.isPrimary || e.target.closest("button, #over") || !(board.contains(e.target) || root.dataset.screen === "game")) return;
  grab = [e.clientX, e.clientY];
  screen.setPointerCapture(e.pointerId);
});
screen.addEventListener("pointermove", e => {
  if (!grab || !e.isPrimary) return;
  const x = e.clientX - grab[0], y = e.clientY - grab[1];
  if (Math.max(Math.abs(x), Math.abs(y)) < 26) return;
  grab = null;
  move(Math.abs(x) > Math.abs(y) ? (x > 0 ? "right" : "left") : (y > 0 ? "down" : "up"));
});
for (const end of ["pointerup", "pointercancel"]) screen.addEventListener(end, () => { grab = null; });
document.addEventListener("keydown", e => {
  if (!KEYS[e.key] || e.ctrlKey || e.altKey || e.metaKey || !board.offsetWidth || document.querySelector("dialog[open]")) return;
  e.preventDefault();
  if (!e.repeat) move(KEYS[e.key]);
});
document.querySelectorAll("[data-dir]").forEach(b => b.addEventListener("click", () => move(b.dataset.dir)));

$("again").addEventListener("click", () => { start(); board.focus({ preventScroll: true }); });
$("restart").addEventListener("click", () => { if (!busy) start(); });
$("sound").addEventListener("click", toggleSound);

/* Pencereler */
// Açılan her pencere ve telefondaki oyun ekranı geçmişe bir adım ekler; geri tuşu siteden çıkmaz, onu kapatır.
const dialogs = document.querySelectorAll("dialog");
const narrow = matchMedia("(max-width: 860px)");
const view = () => history.state?.view || "";

function sync() {
  dialogs.forEach(d => { if (d.open && d.id !== view()) d.close(); });
  const wanted = [...dialogs].find(d => d.id === view());
  if (wanted && !wanted.open) wanted.showModal();
  const playing = view() === "game", changed = playing !== (root.dataset.screen === "game");
  root.dataset.screen = playing ? "game" : "menu";
  if (!changed || !narrow.matches) return;
  scrollTo(0, 0);
  if (playing) { board.focus({ preventScroll: true }); point(); } else $("play").focus({ preventScroll: true });
}

function go(name) {
  history.pushState({ view: name }, "");
  sync();
}

document.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => go(b.dataset.open)));
dialogs.forEach(d => {
  d.addEventListener("click", e => { if (e.target === d || e.target.closest("[data-close]")) d.close(); });
  d.addEventListener("close", () => { if (view() === d.id) history.back(); });
});
$("play").addEventListener("click", () => { if (narrow.matches) go("game"); else { board.focus({ preventScroll: true }); point(); } });
$("menu").addEventListener("click", () => history.back());
addEventListener("popstate", () => {
  // Eski adımın adresi eski tema veya dili taşıyabilir; ekrandaki seçim geçerlidir.
  setTheme(root.dataset.theme);
  history.replaceState(history.state, "", "#" + root.dataset.lang);
  sync();
});

/* Temalar */
const themes = document.querySelectorAll("[data-pick]");
const mark = () => themes.forEach(b => b.setAttribute("aria-pressed", b.dataset.pick === root.dataset.theme));
themes.forEach(b => b.addEventListener("click", () => { setTheme(b.dataset.pick); mark(); }));
mark();

addEventListener("languagechange", status);
$("cells").replaceChildren(...Array.from({ length: SIZE * SIZE }, () => document.createElement("i")));
start();
sync();
