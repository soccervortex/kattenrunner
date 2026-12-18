// Browsertest: npm run build && node tests/e2e.mjs
import { chromium, devices } from "playwright";
import { spawn } from "node:child_process";
const srv = spawn("npx", ["vite", "preview", "--port", "4173"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const ok = (c, m) => { if (!c) { console.error("FAIL", m); process.exitCode = 1; } else console.log("ok", m); };
const b = await chromium.launch();
try {
  for (const [name, opts] of [["desktop", { viewport: { width: 1000, height: 600 } }], ["mobiel", { ...devices["iPhone 13 landscape"] }]]) {
    const ctx = await b.newContext(opts); const p = await ctx.newPage();
    const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    await p.goto("http://localhost:4173/");
    const size = await p.evaluate(() => { const c = document.getElementById("game"); return [c.width, c.height, document.getElementById("app").offsetWidth]; });
    ok(size[0] === 320 && size[1] === 180 && size[2] % 320 === 0, `${name}: gehele schaal ${size}`);
    const man = await p.evaluate(async () => { const r = await fetch(document.querySelector("link[rel=manifest]").href); return r.json(); });
    ok(man.display === "standalone" && man.icons.some((i) => i.purpose === "maskable") && man.icons.some((i) => i.sizes === "512x512"), `${name}: manifest`);
    ok(await p.evaluate(() => !!document.querySelector("link[rel=apple-touch-icon]")), `${name}: apple-touch-icon`);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.waitForFunction(() => caches.keys().then((k) => k.length > 0));
    await p.reload(); await p.waitForTimeout(500);
    ok(await p.evaluate(() => !!navigator.serviceWorker.controller), `${name}: service worker actief`);
    await ctx.setOffline(true); await p.reload();
    ok(await p.evaluate(() => !!document.querySelector("[data-a=play]")), `${name}: offline werkt`);
    await ctx.setOffline(false);
    await p.click("[data-a=play]");
    if (name === "desktop") {
      await p.keyboard.press("Space"); await p.keyboard.press("KeyP");
      ok(await p.evaluate(() => __game.state) === "pause", "pauze (P)");
      await p.keyboard.press("KeyP");
      ok(await p.evaluate(() => __game.state) === "play", "verder");
    } else {
      ok(await p.locator(".pad").count() === 2, "mobiel: knoppen zichtbaar");
      await p.locator(".pad.jump").dispatchEvent("pointerdown");
    }
    await p.waitForFunction(() => __game.state === "over", null, { timeout: 120000 });
    ok(true, `${name}: game over na botsing`);
    ok(errs.length === 0, `${name}: geen scriptfouten ${errs.join()}`);
    await ctx.close();
  }
} finally { await b.close(); srv.kill(); }
