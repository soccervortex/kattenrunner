import { Game, drawCat } from "./game";
import { CONFIG, LEVEL_XP, MISSION_POOL, PREMIUM_PRICE, SEASON, SEASON_NAME, SKINS } from "./data";
import { sfx, setMuted } from "./audio";
import { load, persist } from "./storage";
import { addXp, applyRun, buyPremium, buySkin, claimMission, claimSeason, ensureDaily, levelOf, missionText } from "./meta";
import type { RunResult } from "./game";

const save = load();
ensureDaily(save);
persist(save);
setMuted(save.muted);

const ui = document.getElementById("ui")!;
const game = new Game(document.getElementById("game") as HTMLCanvasElement, document.getElementById("app")!);
type Screen = "menu" | "shop" | "missions" | "season" | "play" | "pause" | "over";
let screen: Screen = "menu";
let lastResult: RunResult | null = null;
let lastGain = { coins: 0, xp: 0, record: false };
let toast = "";

const skinOf = () => SKINS.find((s) => s.id === save.skin) ?? SKINS[0];
game.skin = skinOf();
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const muteBtn = () => `<button class="icon" data-a="mute" aria-label="Geluid aan of uit">${save.muted ? "🔇" : "🔊"}</button>`;
const coinsBadge = () => `<span class="badge">🪙 <b id="coins">${save.coins}</b></span>`;
function lane(level: number, track: "free" | "premium"): string {
  const r = SEASON.find((x) => x.level === level)![track];
  const open = levelOf(save.xp) >= level && (track === "free" || save.premium);
  const got = (track === "free" ? save.claimedFree : save.claimedPremium).includes(level);
  const label = r.skin ? `Skin ${SKINS.find((s) => s.id === r.skin)!.name.split(" ")[0]}` : `🪙 ${r.coins}`;
  return `<div class="step ${open ? "open" : ""}"><small>Niv. ${level}</small><b>${label}</b>${got ? `<span class="tag">Opgehaald</span>` : `<button class="btn small gold" data-a="season-claim" data-track="${track}" data-id="${level}" ${open ? "" : "disabled"}>Ophalen</button>`}</div>`;
}
const iosHint = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator as unknown as { standalone?: boolean }).standalone
  ? `<p class="hint ios-tip">Op je beginscherm: tik op Deel en kies Zet op beginscherm.</p>` : "";
const back = `<button class="btn ghost" data-a="menu">Terug</button>`;

function render(): void {
  game.skin = skinOf();
  const t = toast ? `<div class="toast">${esc(toast)}</div>` : "";
  if (screen === "menu") {
    ui.innerHTML = `<div class="panel center"><h1>Kattenrunner</h1><p class="sub">Ren over de daken van de stad!</p>
      <button class="btn big" data-a="play">Spelen</button>
      <div class="row"><button class="btn" data-a="shop">Winkel</button><button class="btn" data-a="missions">Missies</button><button class="btn" data-a="season">Seizoen</button></div>
      <p class="hint">Spatie of pijl omhoog: springen. Pijl omlaag: bukken.<br>Aanraken: veeg links of rechts = baan wisselen, veeg omhoog = springen, veeg omlaag of knop = bukken.</p>
      <p class="best">Record: ${save.best} m</p>${iosHint()}</div>
      <div class="top">${coinsBadge()}${muteBtn()}</div>${t}`;
  } else if (screen === "shop") {
    ui.innerHTML = `<div class="panel"><h2>Winkel</h2><div class="grid">${SKINS.map((s) => {
      const owned = save.owned.includes(s.id);
      const act = owned
        ? save.skin === s.id ? `<span class="tag">Gekozen</span>` : `<button class="btn small" data-a="equip" data-id="${s.id}">Kiezen</button>`
        : s.seasonLevel ? `<span class="tag dim">Seizoen niveau ${s.seasonLevel}</span>`
        : `<button class="btn small gold" data-a="buy" data-id="${s.id}" ${save.coins < s.price ? "disabled" : ""}>🪙 ${s.price}</button>`;
      return `<div class="card ${save.skin === s.id ? "sel" : ""}"><canvas class="prev" data-skin="${s.id}" width="40" height="32"></canvas><b>${s.name}</b>${act}</div>`;
    }).join("")}</div>${back}</div><div class="top">${coinsBadge()}${muteBtn()}</div>${t}`;
    ui.querySelectorAll<HTMLCanvasElement>("canvas.prev").forEach((cv) => {
      const sk = SKINS.find((s) => s.id === cv.dataset.skin)!;
      const c = cv.getContext("2d")!;
      drawCat(c, 20, 30, 0.3, sk, "run");
    });
  } else if (screen === "missions") {
    ui.innerHTML = `<div class="panel"><h2>Dagelijkse missies</h2><p class="sub">Nieuwe missies elke dag.</p>${save.missions.map((m) => {
      const d = MISSION_POOL.find((x) => x.id === m.id)!;
      const done = m.progress >= d.target;
      const pct = Math.round((m.progress / d.target) * 100);
      return `<div class="mission"><div><b>${missionText(d.text, d.target)}</b><div class="bar"><i style="width:${pct}%"></i></div>
        <small>${m.progress} / ${d.target} &middot; 🪙 ${d.coins} &middot; ${d.xp} XP</small></div>
        ${m.claimed ? `<span class="tag">Opgehaald</span>` : `<button class="btn small gold" data-a="claim" data-id="${m.id}" ${done ? "" : "disabled"}>Ophalen</button>`}</div>`;
    }).join("")}${back}</div><div class="top">${coinsBadge()}${muteBtn()}</div>${t}`;
  } else if (screen === "season") {
    const lvl = levelOf(save.xp);
    const into = lvl >= SEASON.length ? LEVEL_XP : save.xp % LEVEL_XP;
    ui.innerHTML = `<div class="panel"><h2>Seizoen: ${SEASON_NAME}</h2><p class="sub">Niveau ${lvl} van ${SEASON.length} &middot; ${into} / ${LEVEL_XP} XP naar het volgende</p>
      <div class="bar wide"><i style="width:${(into / LEVEL_XP) * 100}%"></i></div>
      <div class="track"><p class="lane">Gratis</p>${SEASON.map((r) => lane(r.level, "free")).join("")}<p class="lane">Premium${save.premium ? "" : ` <button class="btn small gold" data-a="premium">🪙 ${PREMIUM_PRICE} kopen</button>`}</p>${SEASON.map((r) => lane(r.level, "premium")).join("")}</div>${back}</div><div class="top">${coinsBadge()}${muteBtn()}</div>${t}`;
  } else if (screen === "pause") {
    ui.innerHTML = `<div class="panel center"><h2>Pauze</h2><button class="btn big" data-a="resume">Verder</button><button class="btn" data-a="menu">Menu</button></div>`;
  } else if (screen === "play") {
    ui.innerHTML = `<div class="hud"><span class="badge">📏 <b id="score">0</b> m</span><span class="badge">🪙 <b id="runcoins">0</b></span><button class="icon" data-a="pause" aria-label="Pauze">⏸</button>${muteBtn()}</div>
      <button class="pad jump" data-pad="jump" aria-label="Springen">&#9650; Spring</button><button class="pad duck" data-pad="duck" aria-label="Bukken">&#9660; Buk</button>`;
  } else {
    const r = lastResult!;
    ui.innerHTML = `<div class="panel center"><h2>Au! Game over</h2><p class="big-score">${r.score} m</p>
      ${lastGain.record ? `<p class="record">Nieuw record!</p>` : `<p class="sub">Record: ${save.best} m</p>`}
      <p>🪙 +${lastGain.coins} muntjes &middot; +${lastGain.xp} seizoens-XP</p>
      <button class="btn big" data-a="play">Opnieuw</button><div class="row"><button class="btn" data-a="shop">Winkel</button><button class="btn" data-a="missions">Missies</button><button class="btn" data-a="menu">Menu</button></div></div>
      <div class="top">${coinsBadge()}${muteBtn()}</div>`;
  }
  toast = "";
}

function go(s: Screen): void { screen = s; render(); }
function say(m: string): void { toast = m; render(); }

function startRun(): void {
  game.skin = skinOf();
  game.start();
  go("play");
}

game.onCoin = () => { const e = document.getElementById("runcoins"); if (e) e.textContent = String(game.coinCount); };
game.onEnd = (r) => {
  lastResult = r;
  const xp = Math.floor(r.score / CONFIG.xpPerMeterDivisor) + r.stats.coins;
  const record = r.score > save.best;
  if (record) save.best = r.score;
  save.coins += r.stats.coins;
  const before = levelOf(save.xp);
  addXp(save, xp);
  applyRun(save, r.stats);
  lastGain = { coins: r.stats.coins, xp, record };
  persist(save);
  setTimeout(() => { if (screen === "play") { go("over"); if (levelOf(save.xp) > before) say(`Seizoensniveau ${levelOf(save.xp)} bereikt!`); } }, CONFIG.overDelayMs);
};

setInterval(() => { const e = document.getElementById("score"); if (e && game.state === "play") e.textContent = String(game.score); }, 100);

ui.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-a]");
  if (!el) return;
  const a = el.dataset.a, id = el.dataset.id ?? "";
  if (a !== "mute") sfx.click();
  switch (a) {
    case "play": startRun(); return;
    case "menu": game.toMenu(); go("menu"); return;
    case "shop": case "missions": case "season": go(a); return;
    case "pause": game.togglePause(); go("pause"); return;
    case "resume": game.togglePause(); go("play"); return;
    case "premium": if (buyPremium(save, PREMIUM_PRICE)) { persist(save); sfx.buy(); say("Premiumpas actief!"); } return;
    case "mute": save.muted = !save.muted; setMuted(save.muted); persist(save); render(); return;
    case "equip": save.skin = id; persist(save); render(); return;
    case "buy":
      if (buySkin(save, SKINS, id)) { persist(save); sfx.buy(); say(`${SKINS.find((x) => x.id === id)!.name} gekocht!`); }
      return;
    case "claim":
      if (claimMission(save, id)) { persist(save); sfx.buy(); say("Missie opgehaald!"); }
      return;
    case "season-claim":
      if (claimSeason(save, Number(id), el.dataset.track === "premium" ? "premium" : "free")) { persist(save); sfx.buy(); say("Beloning opgehaald!"); }
      return;
  }
});

// invoer: toetsenbord
addEventListener("keydown", (e) => {
  if (e.repeat) return;
  if (e.code === "KeyP" || e.code === "Escape") {
    if (screen === "play") { game.togglePause(); go("pause"); } else if (screen === "pause") { game.togglePause(); go("play"); }
    return;
  }
  if (screen !== "play") {
    if ((e.code === "Space" || e.code === "Enter") && (screen === "menu" || screen === "over") && !(e.target as HTMLElement).closest("button")) { e.preventDefault(); startRun(); }
    return;
  }
  if (["Space", "ArrowUp", "KeyW"].includes(e.code)) { e.preventDefault(); game.jump(); }
  if (["ArrowDown", "KeyS"].includes(e.code)) { e.preventDefault(); game.duck(true); }
  if (["ArrowLeft", "KeyA"].includes(e.code)) { e.preventDefault(); game.moveLane(-1); }
  if (["ArrowRight", "KeyD"].includes(e.code)) { e.preventDefault(); game.moveLane(1); }
});
addEventListener("keyup", (e) => { if (["ArrowDown", "KeyS"].includes(e.code)) game.duck(false); });

// invoer: aanraken. Alles reageert direct op pointerdown/pointermove (geen wachten op loslaten).
// Veeg links/rechts = baan, omhoog = springen, omlaag = bukken, tik = springen, knoppen onderin.
const stage = document.getElementById("app")!;
const SWIPE = 18;
let start: { x: number; y: number; id: number; acted: boolean; t: number } | null = null;
let duckId: number | null = null;
stage.addEventListener("pointerdown", (e) => {
  sfx.unlock();
  if (screen !== "play") return;
  const pad = (e.target as HTMLElement).closest<HTMLElement>("[data-pad]");
  if (pad) {
    e.preventDefault();
    if (pad.dataset.pad === "jump") game.jump(); else { duckId = e.pointerId; game.duck(true); }
    return;
  }
  if ((e.target as HTMLElement).closest("button")) return;
  start = { x: e.clientX, y: e.clientY, id: e.pointerId, acted: false, t: performance.now() };
}, { passive: false });
stage.addEventListener("pointermove", (e) => {
  if (!start || start.id !== e.pointerId) return;
  const dy = e.clientY - start.y, dx = e.clientX - start.x;
  if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) { game.moveLane(dx < 0 ? -1 : 1); start.x = e.clientX; start.y = e.clientY; start.acted = true; return; }
  if (dy < -SWIPE) { game.jump(); start.acted = true; start.y = e.clientY; }
  else if (dy > SWIPE) { game.duck(true); duckId = e.pointerId; start.acted = true; start.y = e.clientY; }
});
const release = (e: PointerEvent) => {
  if (start && start.id === e.pointerId) { if (!start.acted && performance.now() - start.t < 300) game.jump(); start = null; }
  if (duckId === e.pointerId) { duckId = null; game.duck(false); }
};
addEventListener("pointerup", release);
addEventListener("pointercancel", release);
game.onAutoPause = () => { if (screen === "play") { game.togglePause(); go("pause"); } };
document.addEventListener("contextmenu", (e) => e.preventDefault());

render();
(window as unknown as { __game: Game }).__game = game;

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
