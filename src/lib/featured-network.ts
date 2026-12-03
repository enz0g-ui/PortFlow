import { db } from "./db";
import { getNetwork, type Network, type NetNode } from "./screen";

/**
 * Toile de relations mise en vitrine sur la landing (aperçu cliquable vers
 * la fiche) : la plus fournie des 90 derniers jours, recalculée toutes les
 * 30 minutes. La landing est indexée : un navire non listé n'y est jamais
 * nommé, il apparaît par son type et son pavillon ; seuls les navires
 * listés gardent leur nom. La fiche, à un clic, a le détail complet.
 */

const DAYS = 90;
const TTL_MS = 30 * 60_000;
const MAX_CANDIDATES = 15;
const MIN_SHIPS_MET = 3;

export interface FeaturedNetwork {
  net: Network;
  centerMmsi: number;
  centerLabel: string;
  centerListed: boolean;
  shipsMet: number;
  secondRing: number;
  transfers: number;
  listedInWeb: number;
  days: number;
}

let cache: { at: number; value: FeaturedNetwork | null } | null = null;

function cap(s: string): string {
  return s
    .split("-")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** Libellé neutre d'un navire non listé : type et pavillon, jamais le nom. */
export function anonLabel(n: Pick<NetNode, "cargoClass" | "flagCode">): string {
  const kind = n.cargoClass ? cap(n.cargoClass) : "Ship";
  return n.flagCode ? `${kind} · ${n.flagCode}` : kind;
}

function mask(net: Network): Network {
  return {
    ...net,
    nodes: net.nodes.map((n) =>
      n.kind === "port" || n.sanctioned ? n : { ...n, label: anonLabel(n) },
    ),
  };
}

function stats(net: Network) {
  const shipsMet = net.nodes.filter((n) => n.ring === 1 && n.kind === "vessel").length;
  const secondRing = net.nodes.filter((n) => n.ring === 2).length;
  const transfers = net.edges.filter((e) => e.best === "transfer").length;
  const listedInWeb = net.nodes.filter((n) => n.sanctioned).length;
  return { shipsMet, secondRing, transfers, listedInWeb };
}

export function getFeaturedNetwork(now = Date.now()): FeaturedNetwork | null {
  if (cache && now - cache.at < TTL_MS) return cache.value;
  let value: FeaturedNetwork | null = null;
  try {
    const since = now - DAYS * 86_400_000;
    const rows = db()
      .raw.prepare(
        `SELECT m, COUNT(*) AS n FROM (
           SELECT mmsi_a AS m FROM encounters WHERE start_ts >= ?1
           UNION ALL SELECT mmsi_b FROM encounters WHERE start_ts >= ?1
         ) GROUP BY m ORDER BY n DESC LIMIT ?2`,
      )
      .all(since, MAX_CANDIDATES) as Array<{ m: number; n: number }>;
    let best: { net: Network; s: number } | null = null;
    for (const { m } of rows) {
      const net = getNetwork(m, DAYS);
      const center = net.nodes.find((n) => n.ring === 0);
      if (!center?.identified) continue;
      const st = stats(net);
      if (st.shipsMet < MIN_SHIPS_MET) continue;
      const s = st.shipsMet * 5 + st.secondRing + st.transfers * 2 + st.listedInWeb * 4;
      if (!best || s > best.s) best = { net, s };
    }
    if (best) {
      const masked = mask(best.net);
      const center = masked.nodes.find((n) => n.ring === 0)!;
      value = {
        net: masked,
        centerMmsi: center.mmsi!,
        centerLabel: center.label,
        centerListed: center.sanctioned,
        ...stats(best.net),
        days: DAYS,
      };
    }
  } catch (err) {
    console.error("[featured-network]", err);
  }
  cache = { at: value ? now : now - TTL_MS + 60_000, value };
  return value;
}
