// Genereert de PNG-iconen in public/ (node scripts/icons.mjs)
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="512" height="512"><rect width="32" height="32" fill="#2a1740"/><g transform="translate(${pad} ${pad}) scale(${(32 - 2 * pad) / 32})" shape-rendering="crispEdges"><path d="M4 4l7 5h10l7-5v14a12 12 0 0 1-24 0z" fill="#f59a3c"/><path d="M6 6l4 3-4 3zM26 6l-4 3 4 3z" fill="#ff7a59"/><rect x="10" y="15" width="3" height="3" fill="#140a20"/><rect x="19" y="15" width="3" height="3" fill="#140a20"/><rect x="15" y="19" width="2" height="2" fill="#ff7a59"/></g></svg>`;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 512, height: 512 } });
for (const [name, size, pad] of [["icon-192.png", 192, 0], ["icon-512.png", 512, 0], ["apple-touch-icon.png", 180, 0], ["maskable-512.png", 512, 5], ["maskable-192.png", 192, 5]]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<body style="margin:0">${svg(pad).replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body>`);
  writeFileSync(`public/${name}`, await p.screenshot({ clip: { x: 0, y: 0, width: size, height: size } }));
}
await b.close();
