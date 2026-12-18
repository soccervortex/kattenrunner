import { sfx } from "./audio";
import { CONFIG as C, SKINS } from "./data";
import type { ObstacleDef, ObstacleKind, Skin } from "./data";
import type { RunStats } from "./meta";
import { Pool, catBox, hitsObstacle, pickObstacle, scoreOf, spawnGap, speedFor, stepBody, touchesCoin } from "./rules";

export const W = C.width;
export const H = C.height;
const G = C.ground;

export type Pose = "run" | "jump" | "duck" | "dead";
export type GameState = "menu" | "play" | "pause" | "over";
interface Obstacle { active: boolean; kind: ObstacleKind; x: number; w: number; h: number; lift: number }
interface Coin { active: boolean; x: number; y: number }
export interface RunResult { score: number; stats: RunStats }

const newStats = (): RunStats => ({ coins: 0, distance: 0, jumps: 0, ducks: 0, runs: 1 });
const px = Math.round;

export class Game {
  state: GameState = "menu";
  skin: Skin = SKINS[0];
  onEnd: (r: RunResult) => void = () => {};
  onCoin: () => void = () => {};
  /** Voor tests: vervangbare random. */
  rand: () => number = Math.random;
  private ctx: CanvasRenderingContext2D;
  private t = 0;
  private dist = 0;
  private speed: number = C.speedStart;
  private body = { y: 0, vy: 0 };
  private ducking = false;
  private obstacles = new Pool<Obstacle>(C.poolObstacles, () => ({ active: false, kind: "crate", x: 0, w: 0, h: 0, lift: 0 }));
  private coins = new Pool<Coin>(C.poolCoins, () => ({ active: false, x: 0, y: 0 }));
  private nextSpawn: number = C.firstSpawn;
  private stats = newStats();
  private shake = 0;
  private last = 0;
  private acc = 0;
  private stars = Array.from({ length: 30 }, (_, i) => ({ x: (i * 97) % W, y: (i * 31) % 90 }));

  constructor(canvas: HTMLCanvasElement, private host: HTMLElement) {
    canvas.width = W; canvas.height = H;
    this.ctx = canvas.getContext("2d")!;
    this.ctx.imageSmoothingEnabled = false;
    this.resize();
    addEventListener("resize", () => this.resize());
    requestAnimationFrame((n) => this.frame(n));
  }

  get score(): number { return scoreOf(this.dist); }
  get coinCount(): number { return this.stats.coins; }
  get activeObstacles(): number { return this.obstacles.items.filter((o) => o.active).length; }

  /** Gehele schaalfactor: elke pixel van 320x180 wordt k x k schermpixels. */
  private resize(): void {
    const cs = getComputedStyle(document.body);
    const w = innerWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const h = innerHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const k = Math.max(1, Math.floor(Math.min(w / W, h / H)));
    this.host.style.width = `${W * k}px`;
    this.host.style.height = `${H * k}px`;
  }

  start(): void {
    this.state = "play";
    this.dist = 0; this.speed = C.speedStart; this.body = { y: 0, vy: 0 }; this.ducking = false;
    this.obstacles.releaseAll(); this.coins.releaseAll();
    this.nextSpawn = C.firstSpawn; this.shake = 0; this.acc = 0;
    this.stats = newStats();
  }

  togglePause(): void {
    if (this.state === "play") this.state = "pause";
    else if (this.state === "pause") { this.state = "play"; this.acc = 0; }
  }
  toMenu(): void { this.state = "menu"; }

  jump(): void {
    if (this.state !== "play" || this.body.y > 0 || this.ducking) return;
    this.body.vy = C.jumpVelocity; this.body.y = 0.01; this.stats.jumps++; sfx.jump();
  }

  duck(on: boolean): void {
    if (this.state !== "play") return;
    if (on && !this.ducking && this.body.y === 0) { this.stats.ducks++; sfx.duck(); }
    if (on && this.body.y > 0) this.body.vy = Math.min(this.body.vy, C.duckBounce);
    this.ducking = on;
  }

  private spawn(): void {
    const def: ObstacleDef = pickObstacle(this.rand);
    const o = this.obstacles.acquire();
    if (!o) { this.nextSpawn = 40; return; }
    const r = this.rand;
    o.kind = def.kind; o.x = W + C.offscreenMargin;
    o.w = def.w[0] + r() * (def.w[1] - def.w[0]); o.h = def.h[0] + r() * (def.h[1] - def.h[0]); o.lift = def.lift;
    const cx = o.x + o.w / 2;
    if (def.kind === "bird") {
      for (let i = 0; i < C.coinsPerBird; i++) this.addCoin(cx - 16 + i * 16, 5);
    } else if (r() < C.coinChanceAfterGround) {
      const n = C.coinsPerArc;
      for (let i = 0; i < n; i++) this.addCoin(cx + (i - (n - 1) / 2) * 14, 32 + Math.sin((i / (n - 1)) * Math.PI) * 22);
    }
    this.nextSpawn = spawnGap(this.speed, r);
  }
  private addCoin(x: number, y: number): void { const c = this.coins.acquire(); if (c) { c.x = x; c.y = y; } }

  /** Een vaste tijdstap van C.fixedStep seconden. */
  private update(dt: number): void {
    this.t += dt;
    if (this.state === "menu") { this.dist += C.speedStart * dt * 0.5; return; }
    if (this.state !== "play") return;
    this.speed = speedFor(this.score);
    this.dist += this.speed * dt;
    this.stats.distance = this.score;
    stepBody(this.body, dt, this.ducking);
    const dx = this.speed * dt;
    this.nextSpawn -= dx;
    if (this.nextSpawn <= 0) this.spawn();
    for (const o of this.obstacles.items) if (o.active) { o.x -= dx; if (o.x + o.w < -C.offscreenMargin) o.active = false; }
    for (const c of this.coins.items) if (c.active) { c.x -= dx; if (c.x < -C.offscreenMargin) c.active = false; }

    const cat = catBox(this.body.y, this.ducking);
    for (const c of this.coins.items) {
      if (c.active && touchesCoin(cat, c.x, c.y)) { c.active = false; this.stats.coins++; sfx.coin(); this.onCoin(); }
    }
    for (const o of this.obstacles.items) {
      if (o.active && hitsObstacle(cat, { x: o.x, y: o.lift, w: o.w, h: o.h })) {
        this.state = "over"; this.shake = 0.3; sfx.hit();
        this.onEnd({ score: this.score, stats: { ...this.stats } });
        return;
      }
    }
  }

  private frame(now: number): void {
    const dt = Math.min(C.maxFrame, (now - (this.last || now)) / 1000);
    this.last = now;
    this.acc += dt;
    while (this.acc >= C.fixedStep) { this.update(C.fixedStep); this.acc -= C.fixedStep; }
    this.shake = Math.max(0, this.shake - dt);
    this.draw();
    requestAnimationFrame((n) => this.frame(n));
  }

  /** Voor tests en debuggen: stap het spel zonder requestAnimationFrame. */
  stepFrames(n: number): void { for (let i = 0; i < n; i++) this.update(C.fixedStep); }

  private draw(): void {
    const c = this.ctx;
    c.save();
    if (this.shake > 0) c.translate(px((this.rand() - 0.5) * 6), px((this.rand() - 0.5) * 6));
    this.drawBackground(c);
    c.fillStyle = "#f5b82e";
    for (const k of this.coins.items) if (k.active) this.drawCoin(c, k.x, G - k.y);
    for (const o of this.obstacles.items) if (o.active) this.drawObstacle(c, o);
    const pose: Pose = this.state === "over" ? "dead" : this.body.y > 0 ? "jump" : this.ducking ? "duck" : "run";
    c.fillStyle = "rgba(0,0,0,0.3)";
    const sw = 22 - Math.min(8, px(this.body.y / 6));
    c.fillRect(C.catX - sw / 2, G, sw, 2);
    drawCat(c, C.catX, G - px(this.body.y), this.t, this.skin, pose);
    c.restore();
  }

  private drawBackground(c: CanvasRenderingContext2D): void {
    const bands = ["#2a1740", "#3a1b4c", "#4f2058", "#7a2f6e", "#a8416a", "#d65f63", "#f58a5b"];
    const bh = Math.ceil(G / bands.length);
    bands.forEach((b, i) => { c.fillStyle = b; c.fillRect(0, i * bh, W, bh + 1); });
    c.fillStyle = "#fff";
    for (const s of this.stars) c.fillRect(s.x, s.y, 1, 1);
    c.fillStyle = "#ffe9b8"; c.fillRect(250, 26, 16, 16); c.fillRect(248, 28, 20, 12); c.fillRect(252, 24, 12, 20);
    c.fillStyle = "#f6d28e"; c.fillRect(252, 30, 3, 3); c.fillRect(260, 36, 2, 2);
    this.skyline(c, 0.15, "#4a2358", 1, 40);
    this.skyline(c, 0.35, "#331a45", 2, 20);
    c.fillStyle = "#1c0f2b"; c.fillRect(0, G, W, H - G);
    c.fillStyle = "#3d2358"; c.fillRect(0, G, W, 3);
    c.fillStyle = "#2a1740";
    const off = px(this.dist) % 32;
    for (let x = -off; x < W; x += 32) c.fillRect(x, G + 14, 18, 2);
  }

  private skyline(c: CanvasRenderingContext2D, par: number, col: string, seed: number, lift: number): void {
    const span = 240, off = px(this.dist * par) % span;
    for (let i = -1; i < 3; i++) for (let b = 0; b < 8; b++) {
      const h = 24 + ((b * 53 + seed * 37) % 36);
      const x = i * span - off + b * 30, top = G - h - lift * 0.3;
      c.fillStyle = col; c.fillRect(x, top, 25, h + 40);
      if (b % 3 === seed % 3) { c.fillRect(x + 2, top - 3, 21, 3); c.fillRect(x + 6, top - 6, 13, 3); }
      if (b % 2 === 0) { c.fillStyle = "#ffd678"; c.fillRect(x + 6, top + 7, 3, 4); }
    }
  }

  private drawCoin(c: CanvasRenderingContext2D, x: number, y: number): void {
    const w = 2 + (Math.floor(this.t * 6 + x * 0.05) % 3) * 2;
    c.fillStyle = "#a8700f"; c.fillRect(px(x) - w / 2 - 1, px(y) - 5, w + 2, 10);
    c.fillStyle = "#f5b82e"; c.fillRect(px(x) - w / 2, px(y) - 4, w, 8);
    c.fillStyle = "#fff0a8"; c.fillRect(px(x) - w / 2, px(y) - 3, 1, 3);
  }

  private drawObstacle(c: CanvasRenderingContext2D, o: Obstacle): void {
    const x = px(o.x), w = px(o.w), h = px(o.h), top = G - px(o.lift) - h;
    if (o.kind === "crate") {
      c.fillStyle = "#6e3f17"; c.fillRect(x, top, w, h);
      c.fillStyle = "#b9763a"; c.fillRect(x + 2, top + 2, w - 4, h - 4);
      c.fillStyle = "#6e3f17";
      for (let i = 0; i < Math.min(w, h) - 4; i += 1) { c.fillRect(x + 2 + i, top + 2 + i, 1, 1); c.fillRect(x + w - 3 - i, top + 2 + i, 1, 1); }
    } else if (o.kind === "plant") {
      c.fillStyle = "#3f9a4f"; c.fillRect(x + 1, top, 3, h - 10); c.fillRect(x + 5, top - 2 + 2, 3, h - 8); c.fillRect(x + 9, top + 3, 3, h - 13);
      c.fillStyle = "#c4553a"; c.fillRect(x, G - 10, w, 10);
      c.fillStyle = "#e07a5a"; c.fillRect(x - 1, G - 12, w + 2, 3);
    } else {
      const up = Math.floor(this.t * 10) % 2 === 0;
      c.fillStyle = "#5d86b0"; c.fillRect(x + 4, top + 3, 12, 5); c.fillRect(x, top + 2, 6, 5);
      c.fillStyle = "#f5b82e"; c.fillRect(x - 3, top + 4, 3, 2);
      c.fillStyle = "#fff"; c.fillRect(x + 2, top + 3, 2, 2);
      c.fillStyle = "#a9cbea"; c.fillRect(x + 8, up ? top - 2 : top + 8, 6, 5);
    }
  }
}

/** Tekent de kat met alleen rechthoeken. (x, y) = midden van de voeten op de grond. */
export function drawCat(c: CanvasRenderingContext2D, x: number, y: number, t: number, s: Skin, pose: Pose): void {
  c.save();
  c.translate(px(x), px(y));
  const duck = pose === "duck", dead = pose === "dead";
  const step = Math.floor(t * 10) % 2;
  const by = duck ? -9 : -14, bh = duck ? 6 : 8, bw = duck ? 20 : 16;
  const r = (col: string, rx: number, ry: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(rx, ry, w, h); };
  // staart
  const wag = Math.floor(t * 6) % 2;
  r(s.body, -bw / 2 - 4, by - 1, 4, 2);
  r(s.body, -bw / 2 - 5, by - 6 - wag - (duck ? -3 : 0), 2, 6);
  // poten
  const legY = by + bh;
  const l1 = pose === "run" ? step * 2 : 0, l2 = pose === "run" ? (1 - step) * 2 : 0;
  const reach = pose === "jump" ? 3 : 0;
  r(s.body, -bw / 2 + 1 - reach, legY, 3, -legY - l1); r(s.body, -bw / 2 + 5, legY, 3, -legY - l2);
  r(s.body, bw / 2 - 8, legY, 3, -legY - l2); r(s.body, bw / 2 - 4 + reach, legY, 3, -legY - l1);
  // lijf
  r(s.body, -bw / 2, by, bw, bh);
  r(s.belly, -bw / 2 + 3, by + bh - 3, bw - 6, 3);
  if (s.stripe) for (let i = 0; i < 3; i++) r(s.stripe, -bw / 2 + 3 + i * 4, by, 2, 3);
  // kop
  const hx = bw / 2 - 4, hy = by - (duck ? 3 : 6);
  r(s.collar, hx - 1, hy + 6, 3, 2);
  r(s.body, hx, hy, 9, 8);
  r(s.body, hx, hy - 3, 2, 3); r(s.body, hx + 7, hy - 3, 2, 3);
  r("#f59ab0", hx + 1, hy - 2, 1, 2);
  if (s.stripe) r(s.stripe, hx + 4, hy, 1, 2);
  r(s.belly, hx + 5, hy + 4, 4, 3);
  if (dead) { r("#1a1020", hx + 1, hy + 2, 2, 1); r("#1a1020", hx + 5, hy + 2, 2, 1); }
  else { r(s.eye, hx + 1, hy + 2, 2, 2); r(s.eye, hx + 5, hy + 2, 2, 2); r("#1a1020", hx + 2, hy + 2, 1, 2); r("#1a1020", hx + 6, hy + 2, 1, 2); }
  r("#e0607e", hx + 8, hy + 4, 1, 1);
  c.restore();
}
