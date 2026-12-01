import { db } from "./db";

/**
 * Historique des listes de sanctions, lu dans `sanctions_changes` (écrit par
 * finishIngest). Les dates sont celles de nos relevés : une liste peut avoir
 * changé un peu plus tôt.
 */

export const CHANGE_SOURCES = [
  { source: "ofac", label: "OFAC" },
  { source: "eu_vessels", label: "EU vessel list" },
  { source: "uksl", label: "UK Sanctions List" },
  { source: "un_sc", label: "UN Security Council" },
] as const;

export type ChangeKind = "added" | "removed" | "relisted" | "changed";
export type ChangeView = "added" | "removed" | "changed";

export interface SanctionsChange {
  id: number;
  source: string;
  kind: ChangeKind;
  field: string | null;
  before: string | null;
  after: string | null;
  at: number;
  shipName: string | null;
  imo: number | null;
  flag: string | null;
  regime: string | null;
  listedOn: number | null;
  /** Autres listes où le navire figure aujourd'hui. */
  alsoOn: string[];
}

export interface SourceSummary {
  source: string;
  label: string;
  active: number;
  since: number | null;
  lastFetch: number | null;
  added30d: number;
  removed30d: number;
}

const DAY = 86_400_000;

export function listLabel(source: string): string {
  return CHANGE_SOURCES.find((s) => s.source === source)?.label ?? source;
}

const FIELD: Record<string, string> = { ship_name: "name", flag: "flag", imo: "IMO number" };

/** Phrase courte, commune à la page et à la fiche navire. */
export function changeText(c: SanctionsChange): string {
  const l = listLabel(c.source);
  if (c.kind === "added") return `${l}: added`;
  if (c.kind === "removed") return `${l}: removed`;
  if (c.kind === "relisted") return `${l}: back on the list`;
  return `${l}: ${FIELD[c.field ?? ""] ?? c.field} ${c.before ?? "empty"} → ${c.after ?? "empty"}`;
}

export function getSourceSummaries(now = Date.now()): SourceSummary[] {
  const raw = db().raw;
  const active = raw
    .prepare(`SELECT source s, COUNT(*) n FROM sanctioned_vessels WHERE delisted_at IS NULL GROUP BY source`)
    .all() as unknown as Array<{ s: string; n: number }>;
  const fetches = raw
    .prepare(
      `SELECT source s, MIN(fetched_at) a, MAX(fetched_at) b
       FROM sanctions_list_versions WHERE ok = 1 GROUP BY source`,
    )
    .all() as unknown as Array<{ s: string; a: number; b: number }>;
  const moves = raw
    .prepare(
      `SELECT source s, SUM(kind IN ('added','relisted')) a, SUM(kind = 'removed') r
       FROM sanctions_changes WHERE at >= ? GROUP BY source`,
    )
    .all(now - 30 * DAY) as unknown as Array<{ s: string; a: number; r: number }>;
  return CHANGE_SOURCES.map((c) => {
    const f = fetches.find((x) => x.s === c.source);
    const m = moves.find((x) => x.s === c.source);
    return {
      ...c,
      active: active.find((x) => x.s === c.source)?.n ?? 0,
      since: f?.a ?? null,
      lastFetch: f?.b ?? null,
      added30d: m?.a ?? 0,
      removed30d: m?.r ?? 0,
    };
  });
}

interface Row {
  id: number;
  source: string;
  kind: ChangeKind;
  field: string | null;
  before: string | null;
  after: string | null;
  at: number;
  ship_name: string | null;
  imo: number | null;
  flag: string | null;
  regime: string | null;
  listed_on: number | null;
}

function toChanges(rows: Row[]): SanctionsChange[] {
  const other = db().raw.prepare(
    `SELECT DISTINCT source s FROM sanctioned_vessels
     WHERE imo = ? AND source <> ? AND delisted_at IS NULL ORDER BY source`,
  );
  const otherName = db().raw.prepare(
    `SELECT ship_name n FROM sanctioned_vessels
     WHERE imo = ? AND ship_name IS NOT NULL AND ship_name NOT GLOB 'IMO*[0-9]*' LIMIT 1`,
  );
  // La liste britannique met parfois « IMO 1234567 » à la place du nom.
  const realName = (r: Row): string | null => {
    if (r.ship_name && !/^IMO\s*\d{7}$/i.test(r.ship_name.trim())) return r.ship_name;
    if (!r.imo) return r.ship_name;
    return (otherName.get(r.imo) as { n: string } | undefined)?.n ?? null;
  };
  return rows.map((r) => ({
    id: r.id,
    source: r.source,
    kind: r.kind,
    field: r.field,
    before: r.before,
    after: r.after,
    at: r.at,
    shipName: realName(r),
    imo: r.imo,
    flag: r.flag,
    regime: r.regime,
    listedOn: r.listed_on,
    alsoOn: r.imo
      ? (other.all(r.imo, r.source) as unknown as Array<{ s: string }>)
          .map((x) => x.s)
          .filter((s) => CHANGE_SOURCES.some((c) => c.source === s))
      : [],
  }));
}

/**
 * La vue « added » ne garde que les navires encore listés : c'est la seule
 * vue indexable, elle ne doit nommer que des navires listés.
 */
export function getChanges(view: ChangeView, days = 180, now = Date.now()): SanctionsChange[] {
  const where =
    view === "added"
      ? `kind IN ('added','relisted') AND EXISTS (
           SELECT 1 FROM sanctioned_vessels s
           WHERE s.source = c.source AND s.delisted_at IS NULL
             AND (s.source_id = c.source_id OR s.imo = c.imo))`
      : `kind = '${view}'`;
  const rows = db()
    .raw.prepare(
      `SELECT c.* FROM sanctions_changes c WHERE at >= ? AND ${where}
       ORDER BY at DESC, ship_name LIMIT 300`,
    )
    .all(now - days * DAY) as unknown as Row[];
  return toChanges(rows);
}

/** Changements d'un navire (par IMO ; par MMSI seulement si l'IMO manque). */
export function getVesselChanges(mmsi: number, imo: number | null): SanctionsChange[] {
  const rows = db()
    .raw.prepare(
      imo
        ? `SELECT * FROM sanctions_changes WHERE imo = ? ORDER BY at DESC LIMIT 30`
        : `SELECT * FROM sanctions_changes WHERE imo IS NULL AND mmsi = ? ORDER BY at DESC LIMIT 30`,
    )
    .all(imo ?? mmsi) as unknown as Row[];
  return toChanges(rows);
}
