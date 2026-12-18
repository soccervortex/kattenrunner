import { CONFIG as C, OBSTACLES } from "./data";
import type { ObstacleDef } from "./data";

/** Eenvoudige pool: objecten worden hergebruikt, er wordt tijdens het spel niet gealloceerd. */
export class Pool<T extends { active: boolean }> {
  readonly items: T[];
  constructor(size: number, make: () => T) { this.items = Array.from({ length: size }, make); }
  acquire(): T | null {
    for (const it of this.items) if (!it.active) { it.active = true; return it; }
    return null;
  }
  releaseAll(): void { for (const it of this.items) it.active = false; }
}

export interface Box { x: number; y: number; w: number; h: number } // y = hoogte boven de grond (onderkant)

export const speedFor = (score: number): number => Math.min(C.speedMax, C.speedStart + score * C.speedPerMeter * 10);
export const scoreOf = (dist: number): number => Math.floor(dist * C.metersPerPixel);

export function catBox(y: number, ducking: boolean): Box {
  const h = ducking && y === 0 ? C.catDuckHeight : C.catHeight;
  return { x: C.catX - C.catWidth / 2, y, w: C.catWidth, h };
}

export function hitsObstacle(cat: Box, o: Box): boolean {
  const i = C.hitInset;
  return o.x + i < cat.x + cat.w && o.x + o.w - i > cat.x && o.y + o.h - i > cat.y && o.y + i < cat.y + cat.h;
}

export function touchesCoin(cat: Box, cx: number, cy: number): boolean {
  const p = C.coinPadding;
  return cx > cat.x - p && cx < cat.x + cat.w + p && cy > cat.y - p && cy < cat.y + cat.h + p;
}

export interface Body { y: number; vy: number }
export function stepBody(b: Body, dt: number, ducking: boolean): void {
  if (b.y <= 0 && b.vy <= 0) return;
  b.vy -= C.gravity * dt * (ducking ? C.fastFallFactor : 1);
  b.y += b.vy * dt;
  if (b.y <= 0) { b.y = 0; b.vy = 0; }
}

export function pickObstacle(rand: () => number): ObstacleDef {
  const total = OBSTACLES.reduce((a, o) => a + o.weight, 0);
  let r = rand() * total;
  for (const o of OBSTACLES) { r -= o.weight; if (r < 0) return o; }
  return OBSTACLES[0];
}

export const spawnGap = (speed: number, rand: () => number): number =>
  Math.max(C.spawnGapMin, speed * (C.spawnGapBase + rand() * C.spawnGapRandom));
