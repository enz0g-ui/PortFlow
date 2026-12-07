#!/usr/bin/env node
// Image LinkedIn de la toile de relations mise en vitrine sur la landing.
// Lit la landing publique (déjà anonymisée : navires non listés affichés par
// type et pavillon), retire les animations du SVG et compose une carte PNG
// 1200×1200 avec le titre et la légende de la page. Aucune donnée inventée :
// tout vient de la page.
//
// Usage : node scripts/render-web-card.mjs [sortie.png] [--base https://portflow.uk]

import sharp from "sharp";

const args = process.argv.slice(2);
const out = args.find((a) => a.endsWith(".png")) ?? "web-card.png";
const bi = args.indexOf("--base");
const base = bi >= 0 ? args[bi + 1] : "https://portflow.uk";

const html = await (await fetch(`${base}/?home`, { headers: { "user-agent": "portflow-card/1" } })).text();
const sec = html.indexOf('data-ev-view="land.web_view"');
if (sec < 0) throw new Error("Pas de toile sur la landing en ce moment.");
const s0 = html.indexOf("<svg", sec);
const s1 = html.indexOf("</svg>", s0) + 6;
let svg = html.slice(s0, s1);

const strip = (t) => t.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").trim();
const h2 = html.slice(html.indexOf("<h2", sec), html.indexOf("</h2>", sec));
const spanAt = h2.indexOf('<span class="block');
const line1 = strip(spanAt > 0 ? h2.slice(0, spanAt) : h2);
const line2 = spanAt > 0 ? strip(h2.slice(spanAt)) : "";

// Comptes et nature du navire central, pour le texte du post.
const centerLabel = strip((svg.match(/font-size="15"[^>]*>([^<]*)</) ?? [])[1] ?? "");
const listed = (svg.match(/fill="#4a1820"/g) ?? []).length;
const shipsMet = Number((line1.match(/(\d+) ships met/) ?? [])[1] ?? 0);
const secondRing = Number((line2.match(/(\d+) more/) ?? [])[1] ?? 0);

// Rendu statique : sans animations (les nœuds partent à opacité 0 en CSS) ni
// pulsations.
svg = svg
  .replace(/<style>[\s\S]*?<\/style>/g, "")
  .replace(/<animate\b[^>]*\/>/g, "")
  .replace(/<animate\b[\s\S]*?<\/animate>/g, "")
  .replace(/\sstyle="animation-delay:[^"]*"/g, "")
  .replace(/class="pfe pfd"/g, 'stroke-dasharray="6 5"')
  .replace(/class="[^"]*"/g, "")
  .replace(/<g data-tip[\s\S]*?<\/g>/g, "")
  .replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
// Info-bulles : groupes pftip déjà sans classe ; on retire ceux qui restent.
svg = svg.replace(/<g[^>]*data-tip="[^"]*"[^>]*>[\s\S]*?<\/g>/g, "");

const W = 1200;
const H = 1200;
const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const font = "Inter, 'Segoe UI', 'DejaVu Sans', Arial, sans-serif";
const graphW = 1140;
const graphH = Math.round((graphW * 540) / 900);
const gy = 250;

const card = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="bg" cx="50%" cy="55%" r="70%">
      <stop offset="0%" stop-color="#0d1726"/><stop offset="100%" stop-color="#05080e"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <text x="60" y="92" font-family="${font}" font-size="22" letter-spacing="3" fill="#38bdf8">LIVE FROM OUR AIS · LAST 90 DAYS</text>
  <text x="60" y="150" font-family="${font}" font-size="46" font-weight="600" fill="#f1f5f9">${esc(line1)}</text>
  <text x="60" y="206" font-family="${font}" font-size="40" font-weight="500" fill="#94a3b8">${esc(line2)}</text>
  <g font-family="${font}" transform="translate(${(W - graphW) / 2}, ${gy}) scale(${graphW / 900})">${svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "")}</g>
  <g font-family="${font}" font-size="21" fill="#94a3b8">
    <circle cx="72" cy="${gy + graphH + 52}" r="8" fill="#4a1820" stroke="#ef6a75" stroke-width="2"/>
    <text x="90" y="${gy + graphH + 59}">on a sanctions list (named)</text>
    <circle cx="400" cy="${gy + graphH + 52}" r="8" fill="#18263a" stroke="#5f7592" stroke-width="2"/>
    <text x="418" y="${gy + graphH + 59}">not listed (type · flag only)</text>
    <line x1="745" y1="${gy + graphH + 52}" x2="785" y2="${gy + graphH + 52}" stroke="#cbd5e1" stroke-width="4"/>
    <text x="797" y="${gy + graphH + 59}">probable transfer</text>
    <line x1="60" y1="${gy + graphH + 100}" x2="100" y2="${gy + graphH + 100}" stroke="#cbd5e1" stroke-width="2.5" stroke-dasharray="7 6"/>
    <text x="112" y="${gy + graphH + 107}">contact at sea</text>
    <text x="330" y="${gy + graphH + 107}">inner ring: met this ship · outer ring: met those ships</text>
  </g>
  <line x1="60" y1="${H - 92}" x2="${W - 60}" y2="${H - 92}" stroke="#1e293b"/>
  <text x="60" y="${H - 48}" font-family="${font}" font-size="26" font-weight="600" fill="#e2e8f0">PORT FLOW</text>
  <text x="${W - 60}" y="${H - 48}" text-anchor="end" font-family="${font}" font-size="24" fill="#38bdf8">portflow.uk</text>
</svg>`;

await sharp(Buffer.from(card)).png().toFile(out);
console.log(JSON.stringify({ out, line1, line2, centerLabel, shipsMet, secondRing, listed }));
