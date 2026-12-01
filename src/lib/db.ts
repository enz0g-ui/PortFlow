import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { KpiSnapshot, Vessel } from "./types";

const DB_PATH =
  process.env.PORT_DB_PATH ?? resolve(process.cwd(), "data", "port.db");

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

CREATE TABLE IF NOT EXISTS kpi_snapshots (
  ts INTEGER PRIMARY KEY,
  port TEXT NOT NULL DEFAULT 'rotterdam',
  total INTEGER, anchored INTEGER, underway INTEGER, moored INTEGER,
  inbound_h INTEGER, outbound_h INTEGER, avg_speed REAL,
  by_class TEXT
);

CREATE TABLE IF NOT EXISTS static_ships (
  mmsi INTEGER PRIMARY KEY,
  name TEXT,
  callsign TEXT,
  ship_type INTEGER,
  destination TEXT,
  draught REAL,
  length_m REAL,
  cargo_class TEXT,
  updated_at INTEGER,
  imo INTEGER
);

CREATE TABLE IF NOT EXISTS positions (
  mmsi INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  lat REAL, lon REAL,
  sog REAL, cog REAL,
  nav_status INTEGER,
  zone TEXT,
  state TEXT,
  PRIMARY KEY (mmsi, ts)
);
CREATE INDEX IF NOT EXISTS idx_positions_ts ON positions(ts);

CREATE TABLE IF NOT EXISTS voyages (
  voyage_id TEXT PRIMARY KEY,
  mmsi INTEGER NOT NULL,
  port TEXT NOT NULL DEFAULT 'rotterdam',
  cargo_class TEXT,
  start_ts INTEGER NOT NULL,
  arrived_ts INTEGER,
  departed_ts INTEGER,
  start_lat REAL, start_lon REAL,
  start_distance_nm REAL,
  start_sog REAL,
  predicted_eta INTEGER,
  predicted_at INTEGER,
  broadcast_eta INTEGER,
  arrival_zone TEXT,
  draught_arrived REAL
);
CREATE INDEX IF NOT EXISTS idx_voyages_mmsi ON voyages(mmsi);
CREATE INDEX IF NOT EXISTS idx_voyages_arrived ON voyages(arrived_ts);
CREATE INDEX IF NOT EXISTS idx_voyages_open ON voyages(arrived_ts, departed_ts);

CREATE TABLE IF NOT EXISTS webhook_subscriptions (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  port TEXT NOT NULL,
  event TEXT NOT NULL,
  threshold REAL,
  active INTEGER DEFAULT 1,
  last_fired_at INTEGER,
  last_fired_value REAL,
  created_at INTEGER
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subscription_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  status_code INTEGER,
  ok INTEGER,
  body_preview TEXT
);
CREATE INDEX IF NOT EXISTS idx_deliveries_sub ON webhook_deliveries(subscription_id, ts DESC);

CREATE TABLE IF NOT EXISTS sar_scenes (
  scene_id TEXT PRIMARY KEY,
  port TEXT NOT NULL,
  acquired_at INTEGER NOT NULL,
  scanned_at INTEGER NOT NULL,
  bbox_s REAL, bbox_w REAL, bbox_n REAL, bbox_e REAL,
  width INTEGER,
  height INTEGER,
  detections_count INTEGER DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'sentinel1',
  status TEXT NOT NULL DEFAULT 'processed',
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_sar_scenes_port ON sar_scenes(port, acquired_at DESC);

CREATE TABLE IF NOT EXISTS sar_detections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scene_id TEXT NOT NULL,
  port TEXT NOT NULL,
  ts INTEGER NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  intensity REAL,
  size_px INTEGER,
  bbox_minx INTEGER, bbox_miny INTEGER, bbox_maxx INTEGER, bbox_maxy INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sar_det_scene ON sar_detections(scene_id);
CREATE INDEX IF NOT EXISTS idx_sar_det_port_ts ON sar_detections(port, ts DESC);

CREATE TABLE IF NOT EXISTS watchlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner TEXT NOT NULL DEFAULT 'default',
  mmsi INTEGER,
  imo INTEGER,
  label TEXT,
  notes TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_watchlist_owner ON watchlist(owner);
CREATE INDEX IF NOT EXISTS idx_watchlist_mmsi ON watchlist(mmsi);
CREATE INDEX IF NOT EXISTS idx_watchlist_imo ON watchlist(imo);
`;

interface DbHandle {
  raw: DatabaseSync;
  insertKpi: ReturnType<DatabaseSync["prepare"]>;
  upsertStatic: ReturnType<DatabaseSync["prepare"]>;
  insertPosition: ReturnType<DatabaseSync["prepare"]>;
  selectStaticAll: ReturnType<DatabaseSync["prepare"]>;
  selectKpisSince: ReturnType<DatabaseSync["prepare"]>;
  insertVoyage: ReturnType<DatabaseSync["prepare"]>;
  updateVoyageArrived: ReturnType<DatabaseSync["prepare"]>;
  updateVoyageDeparted: ReturnType<DatabaseSync["prepare"]>;
  updateVoyagePrediction: ReturnType<DatabaseSync["prepare"]>;
  updateVoyageBroadcastEta: ReturnType<DatabaseSync["prepare"]>;
  selectOpenVoyage: ReturnType<DatabaseSync["prepare"]>;
  selectClosedVoyages: ReturnType<DatabaseSync["prepare"]>;
}

const KEY = "__rotterdamPortDb" as const;
type WithDb = typeof globalThis & { [KEY]?: DbHandle };

function open(): DbHandle {
  mkdirSync(dirname(DB_PATH), { recursive: true });
  const raw = new DatabaseSync(DB_PATH);
  raw.exec(SCHEMA);

  // Évolution in-place : `imo` (dossier navire, 08/2026). PAS une migration
  // classique — les prepared statements ci-dessous référencent la colonne et
  // sont préparés AVANT que runMigrations() ne tourne (instrumentation) : une
  // base existante non migrée ferait échouer open(). D'où l'auto-réparation
  // gardée par PRAGMA, exécutée avant toute préparation.
  const staticCols = raw
    .prepare(`PRAGMA table_info(static_ships)`)
    .all() as Array<{ name: string }>;
  if (!staticCols.some((c) => c.name === "imo")) {
    raw.exec(`ALTER TABLE static_ships ADD COLUMN imo INTEGER`);
  }
  // L'index vit ICI (pas dans SCHEMA) : sur une base ancienne, SCHEMA
  // s'exécute avant l'ALTER ci-dessus — un index sur `imo` y planterait.
  raw.exec(`CREATE INDEX IF NOT EXISTS idx_static_imo ON static_ships(imo)`);

  // Évolution in-place : `source` sur positions (provenance multi-sources,
  // redondance AIS 08/2026). NULL = aisstream (historique). Même contrainte
  // que `imo` : insertPosition la référence avant runMigrations().
  const posCols = raw
    .prepare(`PRAGMA table_info(positions)`)
    .all() as Array<{ name: string }>;
  if (!posCols.some((c) => c.name === "source")) {
    raw.exec(`ALTER TABLE positions ADD COLUMN source TEXT`);
  }

  // Évolution in-place : `eta_offset_h` sur voyages = correction ETA v2
  // appliquée au moment de la prédiction (11/2026). Permet d'apprendre les
  // corrections sur l'erreur AVANT correction, sans boucle de rétroaction.
  const voyCols = raw
    .prepare(`PRAGMA table_info(voyages)`)
    .all() as Array<{ name: string }>;
  if (!voyCols.some((c) => c.name === "eta_offset_h")) {
    raw.exec(`ALTER TABLE voyages ADD COLUMN eta_offset_h REAL`);
  }

  return {
    raw,
    insertKpi: raw.prepare(
      `INSERT OR REPLACE INTO kpi_snapshots
       (ts, port, total, anchored, underway, moored, inbound_h, outbound_h, avg_speed, by_class)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    upsertStatic: raw.prepare(
      `INSERT INTO static_ships
       (mmsi, name, callsign, ship_type, destination, draught, length_m, cargo_class, updated_at, imo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(mmsi) DO UPDATE SET
         name = COALESCE(excluded.name, static_ships.name),
         callsign = COALESCE(excluded.callsign, static_ships.callsign),
         ship_type = COALESCE(excluded.ship_type, static_ships.ship_type),
         destination = COALESCE(excluded.destination, static_ships.destination),
         draught = COALESCE(excluded.draught, static_ships.draught),
         length_m = COALESCE(excluded.length_m, static_ships.length_m),
         cargo_class = COALESCE(excluded.cargo_class, static_ships.cargo_class),
         updated_at = excluded.updated_at,
         imo = COALESCE(excluded.imo, static_ships.imo)`,
    ),
    insertPosition: raw.prepare(
      `INSERT OR IGNORE INTO positions
       (mmsi, ts, lat, lon, sog, cog, nav_status, zone, state, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    selectStaticAll: raw.prepare(`SELECT * FROM static_ships`),
    selectKpisSince: raw.prepare(
      `SELECT * FROM kpi_snapshots WHERE ts >= ? AND port = ? ORDER BY ts ASC`,
    ),
    insertVoyage: raw.prepare(
      `INSERT OR IGNORE INTO voyages
       (voyage_id, mmsi, port, cargo_class, start_ts, start_lat, start_lon, start_distance_nm, start_sog, broadcast_eta)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    updateVoyageArrived: raw.prepare(
      `UPDATE voyages SET arrived_ts = ?, arrival_zone = ?, draught_arrived = ?
       WHERE voyage_id = ? AND arrived_ts IS NULL`,
    ),
    updateVoyageDeparted: raw.prepare(
      `UPDATE voyages SET departed_ts = ? WHERE voyage_id = ? AND departed_ts IS NULL`,
    ),
    updateVoyagePrediction: raw.prepare(
      `UPDATE voyages SET predicted_eta = ?, predicted_at = ?, eta_offset_h = ?
       WHERE voyage_id = ? AND (predicted_eta IS NULL OR predicted_at < ?)`,
    ),
    updateVoyageBroadcastEta: raw.prepare(
      `UPDATE voyages SET broadcast_eta = ?
       WHERE voyage_id = ? AND arrived_ts IS NULL`,
    ),
    selectOpenVoyage: raw.prepare(
      `SELECT * FROM voyages WHERE mmsi = ? AND port = ? AND arrived_ts IS NULL ORDER BY start_ts DESC LIMIT 1`,
    ),
    selectClosedVoyages: raw.prepare(
      `SELECT * FROM voyages WHERE port = ? AND arrived_ts IS NOT NULL AND arrived_ts >= ? ORDER BY arrived_ts DESC LIMIT ?`,
    ),
  };
}

export function db(): DbHandle {
  const g = globalThis as WithDb;
  if (!g[KEY]) g[KEY] = open();
  return g[KEY]!;
}

export interface StaticRow {
  mmsi: number;
  name?: string;
  callsign?: string;
  ship_type?: number;
  destination?: string;
  draught?: number;
  length_m?: number;
  cargo_class?: string;
  updated_at?: number;
  /** Numéro OMI (7 chiffres) — identifiant canonique, clé des listes de sanctions. */
  imo?: number;
}

export interface VoyageRow {
  voyage_id: string;
  mmsi: number;
  port: string;
  cargo_class?: string;
  start_ts: number;
  arrived_ts?: number;
  departed_ts?: number;
  start_lat?: number;
  start_lon?: number;
  start_distance_nm?: number;
  start_sog?: number;
  predicted_eta?: number;
  predicted_at?: number;
  broadcast_eta?: number;
  arrival_zone?: string;
  draught_arrived?: number;
  eta_offset_h?: number | null;
}

export function persistKpi(s: KpiSnapshot, port: string) {
  db().insertKpi.run(
    s.ts,
    port,
    s.totalVessels,
    s.anchored,
    s.underway,
    s.moored,
    s.inboundLastHour,
    s.outboundLastHour,
    s.avgSpeedChannel,
    JSON.stringify(s.byClass),
  );
}

export function persistStatic(row: StaticRow) {
  db().upsertStatic.run(
    row.mmsi,
    row.name ?? null,
    row.callsign ?? null,
    row.ship_type ?? null,
    row.destination ?? null,
    row.draught ?? null,
    row.length_m ?? null,
    row.cargo_class ?? null,
    row.updated_at ?? Date.now(),
    row.imo ?? null,
  );
}

export function persistPosition(v: Vessel, source?: string) {
  db().insertPosition.run(
    v.mmsi,
    v.lastUpdate,
    v.latitude,
    v.longitude,
    v.sog,
    v.cog,
    v.navStatus ?? null,
    v.zone ?? null,
    v.state,
    // NULL = aisstream (convention historique, cf. évolution in-place)
    source ?? null,
  );
}

export function loadAllStatic(): StaticRow[] {
  return db().selectStaticAll.all() as unknown as StaticRow[];
}

const POSITIONS_RETENTION_DAYS = 7;
// Rétention étendue pour les navires en watchlist (tous propriétaires
// confondus) : la chronologie fine est la matière première du « dossier
// navire » — 7 jours ne permettent aucun dossier rétrospectif. 180 jours
// pour la watchlist seulement : le disque du VPS ne paierait pas 180 jours
// de flotte entière (~4-5k navires), et le dossier ne concerne que les
// navires que les clients suivent.
const WATCHLIST_RETENTION_DAYS = 180;

// Purge à temps borné. Historique : un DELETE unique gelait le serveur 70 à
// 106 s ; les lots fixes de 5 000 le gelaient encore 1 à 5 s à chaque lot, et
// relisaient à chaque passage toutes les lignes watchlist conservées.
//  - chaque tranche vise ~40 ms de travail (taille adaptée en continu), puis
//    rend la main trois fois plus longtemps ;
//  - un plancher persistant évite de relire les lignes conservées ; un balayage
//    complet hebdomadaire rattrape les navires sortis de la watchlist.
const PRUNE_JOB = "positions-prune-floor";
const PRUNE_FULL_SWEEP_MS = 7 * 24 * 60 * 60 * 1000;
const PRUNE_SLICE_MS = 40;
const PRUNE_MIN_ROWS = 20;
const PRUNE_MAX_ROWS = 1_000;

let pruneRunning = false;

export interface PruneResult {
  removed: number;
  scanned: number;
  /** Plus long blocage de la boucle d'événements, en ms. */
  worstMs: number;
  /** Détail du pire cas par phase, pour savoir quoi corriger. */
  worstPickMs: number;
  worstDelMs: number;
  worstCommitMs: number;
  fullSweep: boolean;
}

export async function pruneOldPositions(now = Date.now()): Promise<PruneResult | null> {
  if (pruneRunning) return null;
  pruneRunning = true;
  try {
    return await prunePositionsSlices(now);
  } finally {
    pruneRunning = false;
  }
}

async function prunePositionsSlices(now: number): Promise<PruneResult> {
  const cutoff = now - POSITIONS_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const watchlistCutoff = now - WATCHLIST_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const raw = db().raw;
  raw.exec(
    `CREATE TABLE IF NOT EXISTS maintenance_jobs (
       name TEXT PRIMARY KEY, done_at INTEGER NOT NULL, detail TEXT)`,
  );
  const job = raw.prepare(`SELECT done_at, detail FROM maintenance_jobs WHERE name = ?`).get(PRUNE_JOB) as
    | { done_at: number; detail: string | null }
    | undefined;
  const floorSaved = Number(job?.detail ?? 0) || 0;
  const fullSweep = !job || now - job.done_at > PRUNE_FULL_SWEEP_MS;
  let floor = fullSweep ? 0 : floorSaved;

  const watched = new Set(
    (raw
      .prepare(`SELECT DISTINCT mmsi FROM watchlist WHERE mmsi IS NOT NULL`)
      .all() as Array<{ mmsi: number }>).map((r) => r.mmsi),
  );
  // Curseur (ts, rowid) : avance aussi sur les lignes conservées, sans relire
  // ni sauter celles qui partagent le même ts.
  let floorRid = -1;
  const pick = raw.prepare(
    `SELECT rowid AS rid, mmsi, ts FROM positions INDEXED BY idx_positions_ts
     WHERE ts >= ? AND ts < ? AND (ts > ? OR rowid > ?)
     ORDER BY ts, rowid
     LIMIT ?`,
  );
  const del = raw.prepare(`DELETE FROM positions WHERE rowid = ?`);
  let size = PRUNE_MIN_ROWS;
  let worstPickMs = 0;
  let worstDelMs = 0;
  let worstCommitMs = 0;
  let removed = 0;
  let scanned = 0;
  let worstMs = 0;
  for (;;) {
    // Une autre tâche peut avoir une transaction ouverte : on attend sa fin.
    for (let w = 0; raw.isTransaction && w < 600; w++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 100));
    }
    const t0 = performance.now();
    const rows = pick.all(floor, cutoff, floor, floorRid, size) as Array<{
      rid: number;
      mmsi: number;
      ts: number;
    }>;
    if (rows.length === 0) break;
    const tPick = performance.now();
    worstPickMs = Math.max(worstPickMs, tPick - t0);
    // Budget vérifié entre deux suppressions : la tranche s'arrête là où elle
    // en est, le curseur avance d'autant.
    let done = 0;
    let inTx = false;
    try {
      for (const r of rows) {
        if (r.ts < watchlistCutoff || !watched.has(r.mmsi)) {
          if (!inTx) {
            raw.exec("BEGIN");
            inTx = true;
          }
          removed += Number(del.run(r.rid).changes ?? 0);
        }
        done++;
        if (performance.now() - t0 > PRUNE_SLICE_MS) break;
      }
      const tDel = performance.now();
      worstDelMs = Math.max(worstDelMs, tDel - tPick);
      if (inTx) {
        raw.exec("COMMIT");
        inTx = false;
        worstCommitMs = Math.max(worstCommitMs, performance.now() - tDel);
      }
    } catch (err) {
      if (inTx) raw.exec("ROLLBACK");
      throw err;
    }
    scanned += done;
    const last = rows[done - 1];
    floor = last.ts;
    floorRid = last.rid;
    const ms = performance.now() - t0;
    if (ms > worstMs) worstMs = ms;
    if (done === rows.length && rows.length < size) break;
    size = Math.round(
      Math.min(PRUNE_MAX_ROWS, Math.max(PRUNE_MIN_ROWS, size * Math.min(1.5, PRUNE_SLICE_MS / Math.max(ms, 1)))),
    );
    await new Promise<void>((resolve) => setTimeout(resolve, Math.max(30, ms * 3)));
  }
  raw
    .prepare(`INSERT OR REPLACE INTO maintenance_jobs (name, done_at, detail) VALUES (?, ?, ?)`)
    .run(PRUNE_JOB, fullSweep ? now : job!.done_at, String(Math.max(floor, floorSaved)));
  return { removed, scanned, worstMs: Math.round(worstMs), worstPickMs: Math.round(worstPickMs), worstDelMs: Math.round(worstDelMs), worstCommitMs: Math.round(worstCommitMs), fullSweep };
}

export interface LastKnownPositionRow {
  mmsi: number;
  ts: number;
  lat: number | null;
  lon: number | null;
  sog: number | null;
  cog: number | null;
  nav_status: number | null;
  zone: string | null;
  state: string | null;
}

/**
 * Dernière position connue de chaque navire (fallback « panne de flux » :
 * mieux vaut une carte datée et honnête qu'une carte vide). Borné par
 * `since` — la rétention de la table fait le reste.
 */
export function loadLastKnownPositions(since: number): LastKnownPositionRow[] {
  return db()
    .raw.prepare(
      `SELECT p.mmsi, p.ts, p.lat, p.lon, p.sog, p.cog, p.nav_status, p.zone, p.state
       FROM positions p
       JOIN (SELECT mmsi, MAX(ts) AS mts FROM positions WHERE ts >= ? GROUP BY mmsi) last
         ON last.mmsi = p.mmsi AND last.mts = p.ts`,
    )
    .all(since) as unknown as LastKnownPositionRow[];
}

export function loadKpisSince(
  portId: string,
  sinceMs: number,
): KpiSnapshot[] {
  const rows = db().selectKpisSince.all(sinceMs, portId) as unknown as Array<{
    ts: number;
    total: number;
    anchored: number;
    underway: number;
    moored: number;
    inbound_h: number;
    outbound_h: number;
    avg_speed: number;
    by_class: string;
  }>;
  return rows.map((r) => ({
    ts: r.ts,
    totalVessels: r.total,
    anchored: r.anchored,
    underway: r.underway,
    moored: r.moored,
    inboundLastHour: r.inbound_h,
    outboundLastHour: r.outbound_h,
    avgSpeedChannel: r.avg_speed,
    byClass: JSON.parse(r.by_class),
  }));
}

export function openVoyage(input: {
  mmsi: number;
  port: string;
  cargoClass?: string;
  startTs: number;
  lat: number;
  lon: number;
  distanceNm: number;
  sog: number;
  broadcastEta?: number;
}): string {
  const id = `${input.port}_${input.mmsi}_${input.startTs}`;
  db().insertVoyage.run(
    id,
    input.mmsi,
    input.port,
    input.cargoClass ?? null,
    input.startTs,
    input.lat,
    input.lon,
    input.distanceNm,
    input.sog,
    input.broadcastEta ?? null,
  );
  return id;
}

export function markVoyageArrived(
  voyageId: string,
  arrivedTs: number,
  zone: string | undefined,
  draught: number | undefined,
) {
  db().updateVoyageArrived.run(arrivedTs, zone ?? null, draught ?? null, voyageId);
}

export function setVoyageBroadcastEta(
  voyageId: string,
  broadcastEta: number,
): boolean {
  const r = db().updateVoyageBroadcastEta.run(broadcastEta, voyageId);
  return r.changes > 0;
}

export function markVoyageDeparted(voyageId: string, departedTs: number) {
  db().updateVoyageDeparted.run(departedTs, voyageId);
}

export function setVoyagePrediction(
  voyageId: string,
  predictedEta: number,
  predictedAt: number,
  etaOffsetH: number | null = null,
) {
  db().updateVoyagePrediction.run(
    predictedEta,
    predictedAt,
    etaOffsetH,
    voyageId,
    predictedAt,
  );
}

export function findOpenVoyage(
  portId: string,
  mmsi: number,
): VoyageRow | undefined {
  return db().selectOpenVoyage.get(mmsi, portId) as unknown as
    | VoyageRow
    | undefined;
}

export function recentClosedVoyages(
  portId: string,
  sinceMs: number,
  limit = 500,
): VoyageRow[] {
  return db().selectClosedVoyages.all(
    portId,
    sinceMs,
    limit,
  ) as unknown as VoyageRow[];
}

// Cross-port feed for /receipts: closed voyages whose prediction was logged
// strictly before arrival. Ad-hoc prepare (not in DbHandle) — public page,
// not a hot path.
export function recentClosedVoyagesAllPorts(
  sinceMs: number,
  limit = 200,
): VoyageRow[] {
  return db()
    .raw.prepare(
      `SELECT * FROM voyages
       WHERE arrived_ts IS NOT NULL
         AND arrived_ts >= ?
         AND predicted_eta IS NOT NULL
         AND predicted_at IS NOT NULL
         AND predicted_at < arrived_ts
       ORDER BY arrived_ts DESC LIMIT ?`,
    )
    .all(sinceMs, limit) as unknown as VoyageRow[];
}

export function vesselLifecycle(mmsi: number, sinceMs: number): VoyageRow[] {
  return db()
    .raw.prepare(
      `SELECT * FROM voyages WHERE mmsi = ? AND start_ts >= ? ORDER BY start_ts ASC`,
    )
    .all(mmsi, sinceMs) as unknown as VoyageRow[];
}
