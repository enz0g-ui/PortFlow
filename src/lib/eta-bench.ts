import { db } from "./db";
import { getStatic } from "./store";
import { isValidImo } from "./imo";

// Benchmark ETA, version « à égalité de délai » (12/2026).
//
// L'ancien benchmark comparait NOTRE dernière prédiction (souvent faite
// quelques minutes avant l'arrivée) à la PREMIÈRE ETA d'équipage captée pour
// le voyage, sur un échantillon dominé par le fluvial. Ici :
//  - pendant l'approche, on fige périodiquement notre prédiction ET l'ETA
//    d'équipage en vigueur au même instant ;
//  - à l'arrivée, on retient l'état connu à 24, 12, 6 et 3 h de l'arrivée ;
//  - navires de mer uniquement (numéro OMI valide), une arrivée par navire,
//    par port et par 24 h ;
//  - chaque arrivée éligible est comptée (lead_h = 0), y compris sans
//    prédiction : la couverture se publie avec l'erreur.
//
// Aucun filtre n'utilise l'heure d'arrivée réelle pour écarter une ETA.

const H = 3_600_000;
export const BENCH_LEADS = [24, 12, 6, 3] as const;
const SNAP_EVERY_MS = 30 * 60_000;
const SNAP_TOLERANCE_MS = 1 * H; // état pris entre T-h-1h et T-h
const SNAP_KEEP_MS = 30 * H;
const DEDUPE_MS = 24 * H;
const MAX_GAP_MS = 1 * H; // trou de réception avant l'arrivée : écartée

/** Chiffres comparatifs suspendus tant que la nouvelle mesure n'est pas validée. */
export const BENCHMARK_PAUSED: boolean = true;

interface CrewEta {
  eta: number;
  at: number;
}
interface BenchState {
  crew: Map<number, CrewEta>;
  lastSnap: Map<string, number>;
  lastSeen: Map<string, number>;
  ready: boolean;
  lastPurge: number;
}
const KEY = "__pfEtaBench" as const;
function state(): BenchState {
  const g = globalThis as typeof globalThis & { [KEY]?: BenchState };
  g[KEY] ??= { crew: new Map(), lastSnap: new Map(), lastSeen: new Map(), ready: false, lastPurge: 0 };
  return g[KEY]!;
}

function ensureBenchTables(): void {
  const s = state();
  if (s.ready) return;
  db().raw.exec(`
    CREATE TABLE IF NOT EXISTS eta_snap (
      voyage_id TEXT NOT NULL,
      ts INTEGER NOT NULL,
      predicted_eta INTEGER NOT NULL,
      crew_eta INTEGER,
      crew_at INTEGER,
      dest TEXT,
      PRIMARY KEY (voyage_id, ts)
    );
    CREATE INDEX IF NOT EXISTS idx_eta_snap_ts ON eta_snap(ts);
    CREATE TABLE IF NOT EXISTS eta_bench (
      voyage_id TEXT NOT NULL,
      lead_h INTEGER NOT NULL,
      port TEXT NOT NULL,
      mmsi INTEGER NOT NULL,
      start_ts INTEGER NOT NULL,
      arrived_ts INTEGER NOT NULL,
      snap_ts INTEGER,
      predicted_eta INTEGER,
      crew_eta INTEGER,
      crew_at INTEGER,
      dest TEXT,
      PRIMARY KEY (voyage_id, lead_h)
    );
    CREATE INDEX IF NOT EXISTS idx_eta_bench_port ON eta_bench(port, mmsi, arrived_ts);
  `);
  s.ready = true;
}

/** Dernière ETA saisie par l'équipage (message AIS statique) ; undefined = effacée. */
export function noteCrewEta(mmsi: number, eta: number | undefined, at = Date.now()): void {
  const { crew } = state();
  if (eta == null) crew.delete(mmsi);
  else crew.set(mmsi, { eta, at });
}

/** À appeler à chaque position d'un voyage ouvert, avant son arrivée. */
export function noteSeen(voyageId: string, ts: number): void {
  state().lastSeen.set(voyageId, ts);
}

/** Fige prédiction + ETA d'équipage du moment (au plus toutes les 30 min). */
export function snapPrediction(voyageId: string, mmsi: number, ts: number, predictedEta: number): void {
  const s = state();
  if (ts - (s.lastSnap.get(voyageId) ?? 0) < SNAP_EVERY_MS) return;
  const st = getStatic(mmsi);
  if (!st?.imo || !isValidImo(st.imo)) return;
  ensureBenchTables();
  s.lastSnap.set(voyageId, ts);
  const c = s.crew.get(mmsi);
  db()
    .raw.prepare(
      `INSERT OR IGNORE INTO eta_snap (voyage_id, ts, predicted_eta, crew_eta, crew_at, dest)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(voyageId, ts, Math.round(predictedEta), c?.eta ?? null, c?.at ?? null, st.destination ?? null);
  const now = Date.now();
  if (now - s.lastPurge > H) {
    s.lastPurge = now;
    const limit = now - SNAP_KEEP_MS;
    db().raw.prepare(`DELETE FROM eta_snap WHERE ts < ?`).run(limit);
    for (const [k, v] of s.lastSnap) if (v < limit) s.lastSnap.delete(k);
    for (const [k, v] of s.lastSeen) if (v < limit) s.lastSeen.delete(k);
    for (const [k, v] of s.crew) if (v.at < now - 7 * 24 * H) s.crew.delete(k);
  }
}

/** À l'arrivée : range l'état connu à chaque délai, puis efface le brouillon. */
export function settleArrival(v: {
  voyageId: string;
  mmsi: number;
  port: string;
  startTs: number;
  arrivedTs: number;
}): void {
  const s = state();
  const lastSeen = s.lastSeen.get(v.voyageId);
  s.lastSeen.delete(v.voyageId);
  s.lastSnap.delete(v.voyageId);
  const imo = getStatic(v.mmsi)?.imo;
  if (!imo || !isValidImo(imo)) return;
  ensureBenchTables();
  const raw = db().raw;
  const shortest = BENCH_LEADS[BENCH_LEADS.length - 1];
  // Navire vu trop tard, arrivée constatée après un trou de réception, ou
  // simple déplacement dans le port : hors benchmark.
  const skip =
    v.arrivedTs - v.startTs < shortest * H ||
    lastSeen == null ||
    v.arrivedTs - lastSeen > MAX_GAP_MS ||
    raw
      .prepare(`SELECT 1 FROM voyages WHERE port = ? AND mmsi = ? AND arrived_ts > ? AND arrived_ts < ? LIMIT 1`)
      .get(v.port, v.mmsi, v.arrivedTs - DEDUPE_MS, v.arrivedTs) != null;
  if (!skip) {
    const ins = raw.prepare(
      `INSERT OR IGNORE INTO eta_bench
       (voyage_id, lead_h, port, mmsi, start_ts, arrived_ts, snap_ts, predicted_eta, crew_eta, crew_at, dest)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    ins.run(v.voyageId, 0, v.port, v.mmsi, v.startTs, v.arrivedTs, null, null, null, null, null);
    const pick = raw.prepare(
      `SELECT ts, predicted_eta, crew_eta, crew_at, dest FROM eta_snap
       WHERE voyage_id = ? AND ts <= ? AND ts >= ? ORDER BY ts DESC LIMIT 1`,
    );
    for (const lead of BENCH_LEADS) {
      const at = v.arrivedTs - lead * H;
      const r = pick.get(v.voyageId, at, at - SNAP_TOLERANCE_MS) as unknown as
        | { ts: number; predicted_eta: number; crew_eta: number | null; crew_at: number | null; dest: string | null }
        | undefined;
      if (r) {
        ins.run(
          v.voyageId, lead, v.port, v.mmsi, v.startTs, v.arrivedTs,
          r.ts, r.predicted_eta, r.crew_eta, r.crew_at, r.dest,
        );
      }
    }
  }
  raw.prepare(`DELETE FROM eta_snap WHERE voyage_id = ?`).run(v.voyageId);
}

export interface BenchProgress {
  since: number | null;
  arrivals: number;
  leads: Array<{ leadH: number; predicted: number; withCrew: number }>;
}

let progressCache: { at: number; data: BenchProgress } | null = null;

/** Avancement de la collecte : comptages seuls, aucune erreur. */
export function getBenchProgress(): BenchProgress {
  if (progressCache && Date.now() - progressCache.at < 10 * 60_000) return progressCache.data;
  let data: BenchProgress = { since: null, arrivals: 0, leads: [] };
  try {
    ensureBenchTables();
    const rows = db()
      .raw.prepare(
        `SELECT lead_h l, COUNT(*) n, SUM(crew_eta IS NOT NULL) c, MIN(arrived_ts) s FROM eta_bench GROUP BY lead_h`,
      )
      .all() as unknown as Array<{ l: number; n: number; c: number; s: number }>;
    const zero = rows.find((r) => r.l === 0);
    data = {
      since: zero?.s ?? null,
      arrivals: zero?.n ?? 0,
      leads: BENCH_LEADS.map((leadH) => {
        const r = rows.find((x) => x.l === leadH);
        return { leadH, predicted: r?.n ?? 0, withCrew: r?.c ?? 0 };
      }),
    };
  } catch {
    /* base indisponible : avancement vide */
  }
  progressCache = { at: Date.now(), data };
  return data;
}
