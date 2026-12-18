#!/usr/bin/env node
// Entonnoir des clics UI enregistrés par /api/ev (table ui_events : nom,
// MMSI, heure ; ni IP ni cookie).
//
// Usage (sur le serveur, racine du projet) :
//   node scripts/ui-funnel.js            → 30 derniers jours
//   node scripts/ui-funnel.js 7          → 7 derniers jours
// Depuis le PC :
//   bash scripts/remote.sh exec "cd /opt/projects/portflow && node scripts/ui-funnel.js 7"

const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");

const days = Number(process.argv[2]) || 30;
const since = Date.now() - days * 86_400_000;
const db = new DatabaseSync(path.resolve(process.cwd(), "data/port.db"), { readOnly: true });

const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ui_events'").get();
if (!has) {
  console.log("Aucun événement enregistré pour l'instant.");
  process.exit(0);
}

const count = (ev) =>
  db.prepare("SELECT COUNT(*) AS n FROM ui_events WHERE ev = ? AND ts >= ?").get(ev, since).n;
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)} %` : "—");

const view = count("land.view");
const webView = count("land.web_view");
const webClick = count("land.web_click");
const arrive = count("land.web_arrive");
const webCta = count("land.web_cta");

console.log(`Landing, ${days} derniers jours\n`);
console.log(`  Visites (JS)                 ${view}`);
console.log(`    dont venues de LinkedIn    ${count("land.from_li")}`);
console.log(`  Toile vue (40 % à l'écran)   ${webView}   ${pct(webView, view)} des visites`);
console.log(`  Clic sur la toile            ${webClick}   ${pct(webClick, webView)} des vues de la toile`);
console.log(`  Arrivée sur la fiche         ${arrive}   ${pct(arrive, webClick)} des clics`);
console.log(`  « Map your own ships »       ${webCta}   ${pct(webCta, webView)} des vues de la toile`);

// Ce que font ensuite ceux qui arrivent par la toile : actions sur la fiche
// du même navire dans l'heure qui suit une arrivée.
const after = db
  .prepare(
    `SELECT e.ev AS ev, COUNT(*) AS n FROM ui_events e
       JOIN ui_events a ON a.ev = 'land.web_arrive' AND a.mmsi = e.mmsi
        AND e.ts > a.ts AND e.ts <= a.ts + 3600000
      WHERE a.ts >= ? AND e.ev NOT LIKE 'land.%'
      GROUP BY e.ev ORDER BY n DESC`,
  )
  .all(since);
console.log("\n  Ensuite, sur la fiche (dans l'heure) :");
if (after.length === 0) console.log("    rien encore");
for (const r of after) console.log(`    ${r.ev.padEnd(28)} ${r.n}`);

console.log("\nRepères sur la même landing :");
for (const [ev, label] of [
  ["land.screen", "Vérification lancée (hero)"],
  ["land.demo", "Démo"],
  ["land.brief", "Briefing du jour"],
]) {
  const n = count(ev);
  console.log(`  ${label.padEnd(28)} ${n}   ${pct(n, view)} des visites`);
}

console.log("\nVérification de flotte (/brief/screen) :");
console.log(`  ${"Visites (JS)".padEnd(28)} ${count("land.scr_view")}`);
console.log(`  ${"E-mail laissé pour le CSV".padEnd(28)} ${count("land.scr_mail")}`);
if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fleet_watches'").get()) {
  const fw = db
    .prepare("SELECT COUNT(*) n, SUM(confirmed_at IS NOT NULL) ok, SUM(alerts_sent) al FROM fleet_watches WHERE created_at >= ?")
    .get(since);
  console.log(`  ${"Surveillances confirmées".padEnd(28)} ${fw.ok ?? 0} sur ${fw.n} demandes, ${fw.al ?? 0} alertes envoyées`);
}

console.log("\nPage /sanctions-changes :");
for (const [ev, label] of [
  ["land.sc_view", "Visites (JS)"],
  ["land.sc_from_li", "  dont venues de LinkedIn"],
  ["land.sc_imo", "Clic sur un IMO"],
  ["land.sc_plans", "Clic « See plans »"],
  ["land.sc_news", "Inscription newsletter"],
])
  console.log(`  ${label.padEnd(28)} ${count(ev)}`);

if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='data_requests'").get()) {
  const rq = db
    .prepare("SELECT source, COUNT(*) n, SUM(notified_at IS NULL) w FROM data_requests WHERE created_at >= ? GROUP BY source ORDER BY n DESC")
    .all(since);
  console.log("\nDemandes de chiffres (« Tell us what you follow ») :");
  if (rq.length === 0) console.log("  aucune");
  for (const r of rq) console.log(`  ${r.source.padEnd(28)} ${r.n}${r.w ? `   (${r.w} avis pas encore parti)` : ""}`);
}

console.log("\nTous les événements :");
for (const r of db
  .prepare("SELECT ev, COUNT(*) AS n FROM ui_events WHERE ts >= ? GROUP BY ev ORDER BY n DESC")
  .all(since))
  console.log(`  ${r.ev.padEnd(30)} ${r.n}`);
