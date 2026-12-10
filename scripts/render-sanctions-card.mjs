#!/usr/bin/env node
// Image + chiffres du post LinkedIn hebdomadaire « listes de sanctions »
// (mission M6 de Karl). Lit la page publique /sanctions-changes : ajouts
// (nommés, ce sont des navires listés) et retraits (comptés seulement, jamais
// nommés). Aucune donnée inventée : tout vient de la page.
//
// Usage : node scripts/render-sanctions-card.mjs [sortie.png] [--days 7] [--base https://portflow.uk]

import sharp from "sharp";

const args = process.argv.slice(2);
const out = args.find((a) => a.endsWith(".png")) ?? "sanctions-card.png";
const opt = (k, d) => (args.indexOf(k) >= 0 ? args[args.indexOf(k) + 1] : d);
const base = opt("--base", "https://portflow.uk");
const days = Number(opt("--days", 7));

const get = async (path) =>
  (await fetch(`${base}${path}`, { headers: { "user-agent": "portflow-card/1" } })).text();
const strip = (t) =>
  t
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

// Jour UTC courant et début de fenêtre (inclus).
const today = new Date();
today.setUTCHours(0, 0, 0, 0);
const from = today.getTime() - (days - 1) * 86_400_000;

/** Groupes { day, ts, rows: html[] } dans la fenêtre. */
function groups(html, since = from) {
  const res = [];
  const parts = html.split('<h2 class="mb-2 text-sm font-semibold text-slate-200">').slice(1);
  for (const p of parts) {
    const day = p.slice(0, p.indexOf("<")).trim();
    const ts = Date.parse(`${day.replace("Sept", "Sep")} UTC`);
    if (!Number.isFinite(ts) || ts < since) continue;
    const rows = p.split('<div class="grid grid-cols-1 gap-x-4').slice(1);
    res.push({ day, ts, rows });
  }
  return res;
}

function parseRow(r) {
  const name = strip((r.match(/<span class="font-medium text-slate-100">([\s\S]*?)<\/span>/) ?? [])[1] ?? "");
  const imo = (r.match(/IMO <!-- -->(\d{7})/) ?? [])[1] ?? null;
  const flagM = r.match(/<div class="text-xs text-slate-500">[\s\S]*?(?:<\/a>|no IMO in the list)\s*·\s*([^<]+)<\/div>/);
  const listBlock = (r.match(/<div class="text-slate-300">([\s\S]*?)(?:<div class="text-xs text-slate-500">also on|<span class="text-xs text-slate-500"> · back|<\/div>)/) ?? [])[1] ?? "";
  const also = (r.match(/also on: (?:<!-- -->)?([^<]+)/) ?? [])[1] ?? "";
  return {
    name: name && name !== "Name not given" ? name : null,
    imo,
    flag: flagM ? strip(flagM[1]) : null,
    list: strip(listBlock),
    alsoOn: also ? also.split(",").map((s) => s.trim()).filter(Boolean) : [],
    relisted: /back on the list/.test(r),
  };
}

const addedHtml = await get("/sanctions-changes");
const removedHtml = await get("/sanctions-changes?view=removed");

const added = groups(addedHtml).flatMap((g) => g.rows.map((r) => ({ ...parseRow(r), day: g.day })));
const removedByList = {};
let removed = 0;
for (const g of groups(removedHtml))
  for (const r of g.rows) {
    removed++;
    const l = parseRow(r).list || "list";
    removedByList[l] = (removedByList[l] ?? 0) + 1;
  }

// Navires listés aujourd'hui, par liste (cartes en haut de page).
const listedToday = [];
for (const m of addedHtml.matchAll(
  /<div class="text-sm font-medium text-slate-100">([^<]+)<\/div><div class="mt-2 font-mono[^>]*>([\d,]+)<\/div>/g,
))
  listedToday.push({ list: strip(m[1]), n: Number(m[2].replace(/,/g, "")) });

const addedByList = {};
for (const a of added) addedByList[a.list] = (addedByList[a.list] ?? 0) + 1;
const alreadyElsewhere = added.filter((a) => a.alsoOn.length > 0).length;

// Ajouts par semaine sur 12 semaines (fenêtres de 7 jours finissant aujourd'hui).
const WEEKS = 12;
const weekly = Array(WEEKS).fill(0);
for (const g of groups(addedHtml, today.getTime() - (WEEKS * 7 - 1) * 86_400_000)) {
  const i = WEEKS - 1 - Math.floor((today.getTime() - g.ts) / (7 * 86_400_000));
  if (i >= 0 && i < WEEKS) weekly[i] += g.rows.length;
}

const fmtDay = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const period = `${fmtDay(new Date(from))} – ${fmtDay(today)}`;

// ---- Carte 1200×1200 ----
const W = 1200;
const H = 1200;
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const font = "Inter, 'Segoe UI', 'DejaVu Sans', Arial, sans-serif";
const shown = added.slice(0, 6);
const rowsSvg = shown
  .map((a, i) => {
    const y = 470 + i * 92;
    const sub = [a.imo ? `IMO ${a.imo}` : "no IMO in the list", a.flag].filter(Boolean).join(" · ");
    const right = a.alsoOn.length ? `also on: ${a.alsoOn.join(", ")}` : "not on the other lists we follow";
    return `<rect x="60" y="${y - 40}" width="${W - 120}" height="80" rx="10" fill="#0f1a2b" stroke="#1e293b"/>
  <text x="84" y="${y - 6}" font-size="28" font-weight="600" fill="#f1f5f9">${esc(a.name ?? "Name not given")}</text>
  <text x="84" y="${y + 24}" font-size="19" fill="#94a3b8">${esc(sub)}</text>
  <text x="${W - 84}" y="${y - 6}" text-anchor="end" font-size="22" fill="#ef6a75">${esc(a.list)}${a.relisted ? " · back" : ""}</text>
  <text x="${W - 84}" y="${y + 24}" text-anchor="end" font-size="18" fill="#64748b">${esc(right.length > 52 ? right.slice(0, 51) + "…" : right)}</text>`;
  })
  .join("\n");
const more = added.length > shown.length ? `+ ${added.length - shown.length} more on portflow.uk/sanctions-changes` : "";
const removedLine = removed
  ? `${removed} removed (${Object.entries(removedByList).map(([l, n]) => `${l} ${n}`).join(", ")}) · not named`
  : "No removal";
const histo = (() => {
  if (shown.length > 3) return "";
  const top = 470 + 3 * 92 + 40;
  const h = 170;
  const max = Math.max(1, ...weekly);
  const bw = (W - 120) / WEEKS;
  const bars = weekly
    .map((n, i) => {
      const bh = Math.round((n / max) * h);
      const x = 60 + i * bw + 8;
      const y = top + 40 + h - bh;
      const last = i === WEEKS - 1;
      return `<rect x="${x}" y="${y}" width="${bw - 16}" height="${Math.max(bh, 2)}" rx="4" fill="${last ? "#ef6a75" : "#334155"}"/>
  <text x="${x + (bw - 16) / 2}" y="${y - 8}" text-anchor="middle" font-size="17" fill="${last ? "#f1f5f9" : "#64748b"}">${n}</text>`;
    })
    .join("\n");
  return `<text x="60" y="${top}" font-size="20" letter-spacing="2" fill="#64748b">VESSELS ADDED PER WEEK · LAST ${WEEKS} WEEKS</text>
  ${bars}
  <line x1="60" y1="${top + 40 + h + 1}" x2="${W - 60}" y2="${top + 40 + h + 1}" stroke="#1e293b"/>`;
})();
const totals = listedToday.map((t) => `${t.list} ${t.n.toLocaleString("en-GB")}`).join("  ·  ");

const card = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><radialGradient id="bg" cx="50%" cy="40%" r="75%"><stop offset="0%" stop-color="#0d1726"/><stop offset="100%" stop-color="#05080e"/></radialGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <g font-family="${font}">
  <text x="60" y="92" font-size="22" letter-spacing="3" fill="#38bdf8">SANCTIONS LISTS · ${esc(period.toUpperCase())}</text>
  <text x="60" y="190" font-size="92" font-weight="700" fill="#f1f5f9">${added.length}</text>
  <text x="${60 + String(added.length).length * 56 + 24}" y="190" font-size="44" font-weight="500" fill="#cbd5e1">${added.length === 1 ? "vessel added" : "vessels added"}</text>
  <text x="60" y="250" font-size="26" fill="#94a3b8">${esc(Object.entries(addedByList).map(([l, n]) => `${l} ${n}`).join(" · ") || "OFAC · EU · UK · UN")}</text>
  <text x="60" y="300" font-size="26" fill="#94a3b8">${esc(removedLine)}</text>
  <text x="60" y="390" font-size="20" letter-spacing="2" fill="#64748b">${added.length ? "ADDED THIS WEEK" : ""}</text>
  ${rowsSvg}
  <text x="60" y="${470 + shown.length * 92}" font-size="20" fill="#64748b">${esc(more)}</text>
  ${histo}
  <text x="60" y="${H - 150}" font-size="19" fill="#64748b">Listed today: ${esc(totals)}</text>
  <text x="60" y="${H - 120}" font-size="17" fill="#475569">Dated by the day we saw the change. For a decision, check the official list.</text>
  <line x1="60" y1="${H - 92}" x2="${W - 60}" y2="${H - 92}" stroke="#1e293b"/>
  <text x="60" y="${H - 48}" font-size="26" font-weight="600" fill="#e2e8f0">PORT FLOW</text>
  <text x="${W - 60}" y="${H - 48}" text-anchor="end" font-size="24" fill="#38bdf8">portflow.uk</text>
  </g>
</svg>`;

if (added.length + removed > 0) await sharp(Buffer.from(card)).png().toFile(out);
console.log(
  JSON.stringify({ out, period, days, weekly, added, addedByList, alreadyElsewhere, removed, removedByList, listedToday }),
);
