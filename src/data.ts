// Alle spelwaarden staan hier. Niets hiervan is hardcoded in de spelcode.
export const CONFIG = {
  width: 320,
  height: 180,
  ground: 140,
  catX: 48,
  fixedStep: 1 / 60,
  maxFrame: 0.1,
  gravity: 900,
  jumpVelocity: 270,
  fastFallFactor: 2,
  duckBounce: -80,
  catWidth: 14,
  catHeight: 14,
  catDuckHeight: 8,
  hitInset: 2,
  coinRadius: 4,
  coinPadding: 4,
  speedStart: 128,
  speedMax: 300,
  speedPerMeter: 0.18,
  metersPerPixel: 0.1,
  firstSpawn: 280,
  spawnGapBase: 0.55,
  spawnGapRandom: 0.5,
  spawnGapMin: 70,
  offscreenMargin: 24,
  poolObstacles: 12,
  poolCoins: 40,
  coinChanceAfterGround: 0.6,
  coinsPerArc: 5,
  coinsPerBird: 3,
  overDelayMs: 700,
  xpPerMeterDivisor: 8,
};

export type ObstacleKind = "crate" | "plant" | "bird";
export interface ObstacleDef { kind: ObstacleKind; weight: number; w: [number, number]; h: [number, number]; lift: number }
export const OBSTACLES: ObstacleDef[] = [
  { kind: "crate", weight: 38, w: [17, 25], h: [15, 21], lift: 0 },
  { kind: "plant", weight: 32, w: [12, 12], h: [21, 25], lift: 0 },
  { kind: "bird", weight: 30, w: [18, 18], h: [9, 9], lift: 8 },
];

export interface Skin {
  id: string; name: string; price: number; seasonLevel?: number; premium?: boolean;
  body: string; belly: string; stripe: string | null; eye: string; collar: string;
}
export const SKINS: Skin[] = [
  { id: "tijger", name: "Oranje Tijger", price: 0, body: "#f08a2c", belly: "#ffd9a0", stripe: "#b85a14", eye: "#3fae5a", collar: "#d8334a" },
  { id: "nacht", name: "Middernacht", price: 60, body: "#2c2a3d", belly: "#4a4766", stripe: null, eye: "#f4d03f", collar: "#46d1c8" },
  { id: "sneeuw", name: "Sneeuwvlok", price: 120, body: "#f2f0f7", belly: "#ffffff", stripe: "#c9c4dc", eye: "#4aa3e8", collar: "#e8548c" },
  { id: "siam", name: "Siamees", price: 220, body: "#e8d3b4", belly: "#f6ead6", stripe: "#5a4032", eye: "#3b82d6", collar: "#8a5cf0" },
  { id: "kosmos", name: "Kosmos (seizoen)", price: 0, seasonLevel: 6, body: "#5b3fd1", belly: "#9a86f2", stripe: "#f6e27a", eye: "#7cf0e0", collar: "#f6e27a" },
  { id: "goud", name: "Goudkat (premium)", price: 0, seasonLevel: 8, premium: true, body: "#e8b923", belly: "#fff0a8", stripe: "#a8700f", eye: "#2a1740", collar: "#d8334a" },
];

export type Stat = "coins" | "distance" | "jumps" | "ducks" | "runs";
export interface MissionDef { id: string; text: string; stat: Stat; target: number; coins: number; xp: number }
export const DAILY_MISSION_COUNT = 3;
export const MISSION_POOL: MissionDef[] = [
  { id: "m_coins", text: "Verzamel {n} muntjes", stat: "coins", target: 40, coins: 25, xp: 40 },
  { id: "m_dist", text: "Ren {n} meter", stat: "distance", target: 1500, coins: 30, xp: 50 },
  { id: "m_jump", text: "Spring {n} keer", stat: "jumps", target: 30, coins: 20, xp: 30 },
  { id: "m_duck", text: "Buk {n} keer", stat: "ducks", target: 15, coins: 20, xp: 30 },
  { id: "m_runs", text: "Speel {n} rondes", stat: "runs", target: 5, coins: 25, xp: 40 },
];

export const LEVEL_XP = 100;
export const PREMIUM_PRICE = 300;
export interface Reward { coins: number; skin?: string }
export interface SeasonLevel { level: number; free: Reward; premium: Reward }
export const SEASON_NAME = "Daken bij Maanlicht";
export const SEASON: SeasonLevel[] = [
  { level: 1, free: { coins: 15 }, premium: { coins: 30 } },
  { level: 2, free: { coins: 20 }, premium: { coins: 40 } },
  { level: 3, free: { coins: 30 }, premium: { coins: 60 } },
  { level: 4, free: { coins: 40 }, premium: { coins: 80 } },
  { level: 5, free: { coins: 60 }, premium: { coins: 120 } },
  { level: 6, free: { coins: 0, skin: "kosmos" }, premium: { coins: 150 } },
  { level: 7, free: { coins: 80 }, premium: { coins: 160 } },
  { level: 8, free: { coins: 100 }, premium: { coins: 0, skin: "goud" } },
];
