import { sfx } from "./audio";
import { CONFIG as C, SKINS } from "./data";
import type { ObstacleDef, ObstacleKind, Skin } from "./data";
import type { RunStats } from "./meta";
import { Pool, catBox, hitsObstacle, pickObstacle, scoreOf, spawnGap, speedFor, stepBody, touchesCoin } from "./rules";

export const W = C.width;
export const H = C.height;
const HOR = 56, BASE = 150, VX = 160, LANE_W = 56, F = 140, S = 1.6;

export type Pose = "run" | "jump" | "duck" | "dead";
export type GameState = "menu" | "play" | "pause" | "over";
interface Obstacle { active: boolean; kind: ObstacleKind; x: number; w: number; h: number; lift: number; lane: number }
interface Coin { active: boolean; x: number; y: number; lane: number }
export interface RunResult { score: number; stats: RunStats }

const newStats = (): RunStats => ({ coins: 0, distance: 0, jumps: 0, ducks: 0, runs: 1 });
const px = Math.round;

export class Game {
  state: GameState = "menu";
  skin: Skin = SKINS[0];
  onEnd: (r: RunResult) => void = () => {};
  onCoin: () => void = () => {};
  onAutoPause: () => void = () => {};
  /** Voor tests: vervangbare random. */
  rand: () => number = Math.random;
  private ctx: CanvasRenderingContext2D;
  private t = 0;
  private dist = 0;
  private speed: number = C.speedStart;
  private body = { y: 0, vy: 0 };
  private ducking = false;
  private lane = 1;
  private laneX = 1;
  private obstacles = new Pool<Obstacle>(C.poolObstacles, () => ({ active: false, kind: "crate", x: 0, w: 0, h: 0, lift: 0, lane: 1 }));
  private coins = new Pool<Coin>(C.poolCoins, () => ({ active: false, x: 0, y: 0, lane: 1 }));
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
    addEventListener("orientationchange", () => setTimeout(() => this.resize(), 150));
    document.addEventListener("visibilitychange", () => { this.last = 0; this.acc = 0; if (document.hidden && this.state === "play") this.onAutoPause(); });
    requestAnimationFrame((n) => this.frame(n));
  }

  get score(): number { return scoreOf(this.dist); }
  get coinCount(): number { return this.stats.coins; }
  get activeObstacles(): number { return this.obstacles.items.filter((o) => o.active).length; }

  /** Schaal: past 320x180 zo groot mogelijk in het scherm (ook niet-geheel). */
  private resize(): void {
    const cs = getComputedStyle(document.body);
    const w = innerWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const h = innerHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const k = Math.max(0.5, Math.min(w / W, h / H));
    const nw = `${Math.floor(W * k)}px`, nh = `${Math.floor(H * k)}px`;
    if (this.host.style.width !== nw) this.host.style.width = nw;
    if (this.host.style.height !== nh) this.host.style.height = nh;
  }

  start(): void {
    this.state = "play";
    this.dist = 0; this.speed = C.speedStart; this.body = { y: 0, vy: 0 }; this.ducking = false; this.lane = 1; this.laneX = 1;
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

  moveLane(d: number): void {
    if (this.state !== "play") return;
    this.lane = Math.max(0, Math.min(2, this.lane + d));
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
    o.w = def.w[0] + r() * (def.w[1] - def.w[0]); o.h = def.h[0] + r() * (def.h[1] - def.h[0]); o.lift = def.lift; o.lane = Math.floor(r() * 3);
    const cx = o.x + o.w / 2;
    if (def.kind === "bird") {
      for (let i = 0; i < C.coinsPerBird; i++) this.addCoin(cx - 16 + i * 16, 5, o.lane);
    } else if (r() < C.coinChanceAfterGround) {
      const n = C.coinsPerArc;
      for (let i = 0; i < n; i++) this.addCoin(cx + (i - (n - 1) / 2) * 14, 32 + Math.sin((i / (n - 1)) * Math.PI) * 22, o.lane);
    }
    this.nextSpawn = spawnGap(this.speed, r);
  }
  private addCoin(x: number, y: number, lane: number): void { const c = this.coins.acquire(); if (c) { c.x = x; c.y = y; c.lane = lane; } }

  /** Een vaste tijdstap van C.fixedStep seconden. */
  private update(dt: number): void {
    this.t += dt;
    if (this.state === "menu") { this.dist += C.speedStart * dt * 0.5; return; }
    if (this.state !== "play") return;
    this.speed = speedFor(this.score);
    this.dist += this.speed * dt;
    this.stats.distance = this.score;
    this.laneX += (this.lane - this.laneX) * Math.min(1, dt * 14);
    if (Math.abs(this.lane - this.laneX) < 0.02) this.laneX = this.lane;
    stepBody(this.body, dt, this.ducking);
    const dx = this.speed * dt;
    this.nextSpawn -= dx;
    if (this.nextSpawn <= 0) this.spawn();
    for (const o of this.obstacles.items) if (o.active) { o.x -= dx; if (o.x + o.w < -C.offscreenMargin) o.active = false; }
    for (const c of this.coins.items) if (c.active) { c.x -= dx; if (c.x < -C.offscreenMargin) c.active = false; }

    const cat = catBox(this.body.y, this.ducking);
    for (const c of this.coins.items) {
      if (c.active && Math.abs(c.lane - this.laneX) < 0.6 && touchesCoin(cat, c.x, c.y)) { c.active = false; this.stats.coins++; sfx.coin(); this.onCoin(); }
    }
    for (const o of this.obstacles.items) {
      if (o.active && Math.abs(o.lane - this.laneX) < 0.6 && hitsObstacle(cat, { x: o.x, y: o.lift, w: o.w, h: o.h })) {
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
    let n = 0;
    while (this.acc >= C.fixedStep && n++ < 6) { this.update(C.fixedStep); this.acc -= C.fixedStep; }
    if (this.acc > C.fixedStep) this.acc = 0;
    this.shake = Math.max(0, this.shake - dt);
    this.draw();
    requestAnimationFrame((n) => this.frame(n));
  }

  /** Voor tests en debuggen: stap het spel zonder requestAnimationFrame. */
  stepFrames(n: number): void { for (let i = 0; i < n; i++) this.update(C.fixedStep); }

  // --- Third-person camera achter de kat: perspectief met verdwijnpunt op de horizon ---
  private proj(d: number): number { return F / (Math.max(d, -F + 20) + F); }
  private gy(k: number): number { return HOR + (BASE - HOR) * k; }
  private lx(lane: number, k: number): number { return VX + (lane - 1) * LANE_W * k; }

  private draw(): void {
    const c = this.ctx;
    c.save();
    if (this.shake > 0) c.translate(px((this.rand() - 0.5) * 6), px((this.rand() - 0.5) * 6));
    this.drawBackground(c);
    for (const k of this.coins.items) if (k.active && k.x >= C.catX) this.drawCoin(c, k);
    for (const o of this.obstacles.items) if (o.active && o.x + o.w / 2 >= C.catX) this.drawObstacle(c, o);
    const pose: Pose = this.state === "over" ? "dead" : this.body.y > 0 ? "jump" : this.ducking ? "duck" : "run";
    const cx = this.lx(this.laneX, 1), cy = BASE - this.body.y * S;
    c.fillStyle = "rgba(0,0,0,0.35)";
    const sw = 28 - Math.min(10, px(this.body.y / 5));
    c.fillRect(px(cx - sw / 2), BASE - 1, sw, 4);
    drawCatBack(c, cx, cy, this.t, this.skin, pose, S);
    for (const k of this.coins.items) if (k.active && k.x < C.catX) this.drawCoin(c, k);
    for (const o of this.obstacles.items) if (o.active && o.x + o.w / 2 < C.catX) this.drawObstacle(c, o);
    c.restore();
  }

  private drawBackground(c: CanvasRenderingContext2D): void {
    const bands = ["#2a1740", "#3a1b4c", "#4f2058", "#7a2f6e", "#a8416a", "#d65f63", "#f58a5b"];
    const bh = Math.ceil(HOR / bands.length);
    bands.forEach((b, i) => { c.fillStyle = b; c.fillRect(0, i * bh, W, bh + 1); });
    c.fillStyle = "#fff";
    for (const s of this.stars) c.fillRect(s.x, s.y % 40, 1, 1);
    c.fillStyle = "#ffe9b8"; c.fillRect(226, 14, 16, 16); c.fillRect(224, 16, 20, 12); c.fillRect(228, 12, 12, 20);
    // ver weg: skyline op de horizon
    c.fillStyle = "#331a45";
    for (let b = 0; b < 14; b++) { const h = 8 + ((b * 53) % 22); c.fillRect(b * 24 - 4, HOR - h, 20, h + 2); }
    c.fillStyle = "#1c0f2b"; c.fillRect(0, HOR, W, H - HOR);
    // weg: trapezium met drie banen
    const kb = (H - HOR) / (BASE - HOR);
    const edge = (k: number) => LANE_W * 1.5 * k + 6 * k;
    c.fillStyle = "#3d2358";
    c.beginPath(); c.moveTo(VX - edge(0.02), HOR); c.lineTo(VX + edge(0.02), HOR); c.lineTo(VX + edge(kb), H); c.lineTo(VX - edge(kb), H); c.closePath(); c.fill();
    c.fillStyle = "#2a1740";
    c.beginPath(); c.moveTo(VX - LANE_W * 1.5 * 0.02, HOR); c.lineTo(VX + LANE_W * 1.5 * 0.02, HOR); c.lineTo(VX + LANE_W * 1.5 * kb, H); c.lineTo(VX - LANE_W * 1.5 * kb, H); c.closePath(); c.fill();
    // gebouwen langs de weg (schuiven naar de camera toe) en baanstrepen
    const per = 70, off = this.dist % per, dash = 40, doff = this.dist % dash;
    for (let i = 6; i >= -1; i--) {
      const d = i * per - off, k = this.proj(d), y = this.gy(k);
      if (y > H + 40) continue;
      for (const sd of [-1, 1]) {
        const w = 60 * k, h = (46 + ((i + 20) * 37) % 40) * k, x = VX + sd * (edge(k) + 4 * k) + (sd < 0 ? -w : 0);
        c.fillStyle = sd < 0 ? "#4a2358" : "#3f1f50"; c.fillRect(px(x), px(y - h), px(w), px(h));
        c.fillStyle = "#ffd678";
        for (let wy = 0; wy < 3; wy++) c.fillRect(px(x + w * 0.2), px(y - h + h * (0.15 + wy * 0.28)), Math.max(1, px(4 * k)), Math.max(1, px(5 * k)));
      }
    }
    c.fillStyle = "#6a4590";
    for (let i = 10; i >= -1; i--) {
      const d0 = i * dash - doff, d1 = d0 + dash * 0.4;
      const k0 = this.proj(d0), k1 = this.proj(d1), y0 = this.gy(k0), y1 = this.gy(k1);
      if (y0 > H + 4) continue;
      for (const l of [0.5, 1.5]) {
        const a = LANE_W * (l - 1) * 0 + LANE_W * (l - 1.0);
        void a;
        const xa0 = VX + (l - 1.5 + 0.0) * LANE_W * k0 * 1, xa1 = VX + (l - 1.5) * LANE_W * k1;
        c.beginPath(); c.moveTo(xa0 - k0, y0); c.lineTo(xa0 + k0, y0); c.lineTo(xa1 + k1, y1); c.lineTo(xa1 - k1, y1); c.closePath(); c.fill();
      }
    }
  }

  private drawCoin(c: CanvasRenderingContext2D, o: Coin): void {
    const k = this.proj(o.x - C.catX), x = this.lx(o.lane, k), y = this.gy(k) - o.y * S * k;
    if (y > H + 20) return;
    const r = Math.max(1, 5 * k * (1.3));
    const w = r * (0.4 + 0.6 * Math.abs(Math.sin(this.t * 6 + o.x * 0.05)));
    c.fillStyle = "#a8700f"; c.fillRect(px(x - w - 1), px(y - r - 1), px(w * 2 + 2), px(r * 2 + 2));
    c.fillStyle = "#f5b82e"; c.fillRect(px(x - w), px(y - r), px(w * 2), px(r * 2));
    c.fillStyle = "#fff0a8"; c.fillRect(px(x - w), px(y - r), 1, Math.max(1, px(r)));
  }

  private drawObstacle(c: CanvasRenderingContext2D, o: Obstacle): void {
    const k = this.proj(o.x + o.w / 2 - C.catX);
    const w = Math.max(2, px(o.w * S * k)), h = Math.max(2, px(o.h * S * k));
    const x = px(this.lx(o.lane, k) - w / 2), base = this.gy(k) - o.lift * S * k, top = px(base - h);
    if (top > H + 10) return;
    const u = (n: number) => Math.max(1, px(n * k * S));
    if (o.kind === "crate") {
      c.fillStyle = "#6e3f17"; c.fillRect(x, top, w, h);
      c.fillStyle = "#b9763a"; c.fillRect(x + u(2), top + u(2), w - u(4), h - u(4));
      c.fillStyle = "#6e3f17"; c.fillRect(x + u(2), top + h / 2 - u(1), w - u(4), u(2)); c.fillRect(x + w / 2 - u(1), top + u(2), u(2), h - u(4));
    } else if (o.kind === "plant") {
      const pot = u(10);
      c.fillStyle = "#3f9a4f"; c.fillRect(x + u(1), top, u(3), h - pot); c.fillRect(x + u(5), top + u(2), u(3), h - pot); c.fillRect(x + u(9), top + u(4), u(3), h - pot - u(2));
      c.fillStyle = "#c4553a"; c.fillRect(x, top + h - pot, w, pot);
      c.fillStyle = "#e07a5a"; c.fillRect(x - u(1), top + h - pot, w + u(2), u(3));
    } else {
      const up = Math.floor(this.t * 10) % 2 === 0;
      c.fillStyle = "#5d86b0"; c.fillRect(x + w * 0.2, top + h * 0.3, w * 0.6, h * 0.55);
      c.fillStyle = "#a9cbea"; c.fillRect(x, up ? top - u(2) : top + h * 0.5, w * 0.3, h * 0.5); c.fillRect(x + w * 0.7, up ? top - u(2) : top + h * 0.5, w * 0.3, h * 0.5);
      c.fillStyle = "#f5b82e"; c.fillRect(x + w * 0.4, top + h * 0.6, w * 0.2, u(3));
      c.fillStyle = "#fff"; c.fillRect(x + w * 0.3, top + h * 0.4, u(2), u(2)); c.fillRect(x + w * 0.6, top + h * 0.4, u(2), u(2));
    }
  }
}

/** Kat van achteren gezien (third-person camera). (x, y) = midden van de voeten op de grond. */
export function drawCatBack(c: CanvasRenderingContext2D, x: number, y: number, t: number, s: Skin, pose: Pose, sc = 1): void {
  c.save();
  c.translate(px(x), px(y));
  c.scale(sc, sc);
  const duck = pose === "duck", dead = pose === "dead", jump = pose === "jump";
  const r = (col: string, rx: number, ry: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(rx, ry, w, h); };
  const step = Math.floor(t * 10) % 2;
  const bh = duck ? 6 : 9, by = -bh - 3 - (jump ? 2 : 0);
  if (dead) c.rotate(0.5);
  // staart
  const wag = Math.floor(t * 6) % 3 - 1;
  r(s.body, -1 + wag, by - (duck ? 6 : 10), 2, duck ? 8 : 12);
  r(s.stripe ?? s.belly, -1 + wag, by - (duck ? 6 : 10), 2, 2);
  // poten (achterpoten)
  const l1 = jump ? 0 : step * 2, l2 = jump ? 0 : (1 - step) * 2;
  r(s.body, -6, by + bh - 1, 4, 4 - l1 + (jump ? 2 : 0)); r(s.body, 2, by + bh - 1, 4, 4 - l2 + (jump ? 2 : 0));
  r(s.belly, -6, -1 - l1, 4, 1); r(s.belly, 2, -1 - l2, 4, 1);
  // lijf
  r(s.body, -7, by, 14, bh);
  if (s.stripe) for (let i = 0; i < 3; i++) r(s.stripe, -5 + i * 4, by + 1, 2, bh - 3);
  // kop
  const hy = by - (duck ? 5 : 7);
  r(s.collar, -5, by - 1, 10, 2);
  r(s.body, -6, hy, 12, 9);
  r(s.body, -6, hy - 3, 3, 3); r(s.body, 3, hy - 3, 3, 3);
  r("#f59ab0", -5, hy - 2, 1, 2); r("#f59ab0", 4, hy - 2, 1, 2);
  if (s.stripe) { r(s.stripe, -1, hy + 1, 2, 3); }
  if (dead) { r("#1a1020", -5, hy + 1, 2, 1); r("#1a1020", 3, hy + 1, 2, 1); }
  c.restore();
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
