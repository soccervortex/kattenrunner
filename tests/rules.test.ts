import { describe, expect, it } from "vitest";
import { CONFIG as C, SEASON, SKINS } from "../src/data";
import { Pool, catBox, hitsObstacle, scoreOf, speedFor, stepBody, touchesCoin } from "../src/rules";
import { addXp, buyPremium, buySkin, claimMission, claimSeason, ensureDaily, levelOf, applyRun } from "../src/meta";
import { defaultSave, load, persist } from "../src/storage";

describe("spelregels", () => {
  it("snelheid stijgt met score en stopt bij het maximum", () => {
    expect(speedFor(0)).toBe(C.speedStart);
    expect(speedFor(100)).toBeGreaterThan(speedFor(10));
    expect(speedFor(1e6)).toBe(C.speedMax);
  });
  it("sprong komt omhoog en landt weer", () => {
    const b = { y: 0.01, vy: C.jumpVelocity };
    let top = 0, n = 0;
    while (b.y > 0 && n++ < 1000) { stepBody(b, C.fixedStep, false); top = Math.max(top, b.y); }
    expect(top).toBeGreaterThan(30);
    expect(b.y).toBe(0);
  });
  it("bukken maakt de kat lager, in de lucht niet", () => {
    expect(catBox(0, true).h).toBeLessThan(catBox(0, false).h);
    expect(catBox(10, true).h).toBe(C.catHeight);
  });
  it("kist raakt de kat op de grond, niet tijdens een hoge sprong", () => {
    const o = { x: C.catX - 5, y: 0, w: 20, h: 18 };
    expect(hitsObstacle(catBox(0, false), o)).toBe(true);
    expect(hitsObstacle(catBox(40, false), o)).toBe(false);
  });
  it("vogel mist een bukkende kat", () => {
    const bird = { x: C.catX - 5, y: 8, w: 18, h: 9 };
    expect(hitsObstacle(catBox(0, false), bird)).toBe(true);
    expect(hitsObstacle(catBox(0, true), bird)).toBe(false);
  });
  it("muntje wordt gepakt binnen bereik", () => {
    expect(touchesCoin(catBox(0, false), C.catX, 5)).toBe(true);
    expect(touchesCoin(catBox(0, false), C.catX + 100, 5)).toBe(false);
  });
  it("pool hergebruikt objecten en geeft null als hij vol is", () => {
    const p = new Pool(2, () => ({ active: false }));
    const a = p.acquire(), b = p.acquire();
    expect(a && b && p.acquire()).toBeNull();
    a!.active = false;
    expect(p.acquire()).toBe(a);
  });
  it("score telt gelopen afstand", () => { expect(scoreOf(1000)).toBe(Math.floor(1000 * C.metersPerPixel)); });
});

describe("meta", () => {
  it("skin kopen kost munten en lukt niet zonder saldo", () => {
    const s = defaultSave();
    expect(buySkin(s, SKINS, "nacht")).toBe(false);
    s.coins = 100;
    expect(buySkin(s, SKINS, "nacht")).toBe(true);
    expect(s.coins).toBe(100 - SKINS.find((k) => k.id === "nacht")!.price);
    expect(buySkin(s, SKINS, "nacht")).toBe(false);
    expect(buySkin(s, SKINS, "kosmos")).toBe(false);
  });
  it("dagelijkse missies zijn stabiel per dag en wisselen per dag", () => {
    const a = defaultSave(), b = defaultSave();
    ensureDaily(a, "2026-01-01"); ensureDaily(b, "2026-01-01");
    expect(a.missions).toEqual(b.missions);
    expect(a.missions).toHaveLength(3);
    expect(ensureDaily(a, "2026-01-01")).toBe(false);
    expect(ensureDaily(a, "2026-01-02")).toBe(true);
  });
  it("missie ophalen pas na voltooien en maar een keer", () => {
    const s = defaultSave(); ensureDaily(s, "2026-01-01");
    const id = s.missions[0].id;
    expect(claimMission(s, id)).toBe(false);
    applyRun(s, { coins: 1e6, distance: 1e6, jumps: 1e6, ducks: 1e6, runs: 1e6 });
    expect(claimMission(s, id)).toBe(true);
    expect(claimMission(s, id)).toBe(false);
    expect(s.coins).toBeGreaterThan(0);
  });
  it("seizoenspad: gratis spoor op niveau, premium vraagt pas", () => {
    const s = defaultSave();
    expect(claimSeason(s, 1, "free")).toBe(false);
    addXp(s, 100);
    expect(levelOf(s.xp)).toBe(1);
    expect(claimSeason(s, 1, "free")).toBe(true);
    expect(claimSeason(s, 1, "free")).toBe(false);
    expect(claimSeason(s, 1, "premium")).toBe(false);
    s.coins = 1000;
    expect(buyPremium(s, 300)).toBe(true);
    expect(claimSeason(s, 1, "premium")).toBe(true);
    addXp(s, 1e6);
    expect(levelOf(s.xp)).toBe(SEASON.length);
    claimSeason(s, 8, "premium");
    expect(s.owned).toContain("goud");
  });
  it("opslag bewaart en herstelt, en overleeft kapotte data", () => {
    const mem: Record<string, string> = {};
    const store = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
    const s = defaultSave(); s.coins = 42;
    persist(s, store);
    expect(load(store).coins).toBe(42);
    Object.keys(mem).forEach((k) => { mem[k] = "{kapot"; });
    expect(load(store).coins).toBe(0);
  });
});
