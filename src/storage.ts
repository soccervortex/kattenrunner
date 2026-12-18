export interface MissionState { id: string; progress: number; claimed: boolean }
export interface Save {
  coins: number; best: number; owned: string[]; skin: string; muted: boolean;
  day: string; missions: MissionState[]; xp: number;
  premium: boolean; claimedFree: number[]; claimedPremium: number[];
}

const KEY = "kattenrunner.save.v2";

export function defaultSave(): Save {
  return { coins: 0, best: 0, owned: ["tijger"], skin: "tijger", muted: false, day: "", missions: [], xp: 0, premium: false, claimedFree: [], claimedPremium: [] };
}

export function load(store: Pick<Storage, "getItem"> = localStorage): Save {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return defaultSave();
    return { ...defaultSave(), ...JSON.parse(raw) };
  } catch {
    return defaultSave();
  }
}

export function persist(s: Save, store: Pick<Storage, "setItem"> = localStorage): void {
  try { store.setItem(KEY, JSON.stringify(s)); } catch { /* opslag vol of geblokkeerd: spel werkt door */ }
}
