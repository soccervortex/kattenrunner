import { DAILY_MISSION_COUNT, LEVEL_XP, MISSION_POOL, SEASON } from "./data";
import type { Stat } from "./data";
import type { Save } from "./storage";

export type RunStats = Record<Stat, number>;
export const MAX_XP = SEASON.length * LEVEL_XP;
export const addXp = (s: Save, xp: number): void => { s.xp = Math.min(s.xp + xp, MAX_XP); };
export const missionText = (text: string, n: number): string => text.replace("{n}", String(n));

export function today(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function hash(s: string): number {
  let h = 2166136261;
  for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Zorgt dat er missies voor vandaag zijn (zelfde dag, zelfde missies). */
export function ensureDaily(s: Save, day = today()): boolean {
  if (s.day === day && s.missions.length) return false;
  let h = hash(day);
  const pool = [...MISSION_POOL];
  const pick: typeof pool = [];
  while (pick.length < DAILY_MISSION_COUNT && pool.length) {
    pick.push(pool.splice(h % pool.length, 1)[0]);
    h = (Math.imul(h, 1103515245) + 12345) >>> 0;
  }
  s.day = day;
  s.missions = pick.map((m) => ({ id: m.id, progress: 0, claimed: false }));
  return true;
}

export function applyRun(s: Save, run: RunStats): void {
  for (const m of s.missions) {
    const def = MISSION_POOL.find((d) => d.id === m.id);
    if (def) m.progress = Math.min(def.target, m.progress + run[def.stat]);
  }
}

export function claimMission(s: Save, id: string): boolean {
  const m = s.missions.find((x) => x.id === id), d = MISSION_POOL.find((x) => x.id === id);
  if (!m || !d || m.claimed || m.progress < d.target) return false;
  m.claimed = true; s.coins += d.coins; addXp(s, d.xp);
  return true;
}

export const levelOf = (xp: number): number => Math.min(SEASON.length, Math.floor(xp / LEVEL_XP));

export function buySkin(s: Save, skins: { id: string; price: number; seasonLevel?: number }[], id: string): boolean {
  const k = skins.find((x) => x.id === id);
  if (!k || k.seasonLevel || s.owned.includes(id) || s.coins < k.price) return false;
  s.coins -= k.price; s.owned.push(id); s.skin = id;
  return true;
}

export function buyPremium(s: Save, price: number): boolean {
  if (s.premium || s.coins < price) return false;
  s.coins -= price; s.premium = true;
  return true;
}

/** track: "free" of "premium". Premium vraagt het premiumpas. */
export function claimSeason(s: Save, level: number, track: "free" | "premium"): boolean {
  const row = SEASON.find((x) => x.level === level);
  const list = track === "free" ? s.claimedFree : s.claimedPremium;
  if (!row || levelOf(s.xp) < level || list.includes(level)) return false;
  if (track === "premium" && !s.premium) return false;
  const r = row[track];
  list.push(level);
  s.coins += r.coins;
  if (r.skin && !s.owned.includes(r.skin)) s.owned.push(r.skin);
  return true;
}
