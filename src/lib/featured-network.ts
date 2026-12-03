import { peekBrief } from "./brief";
import { getNetwork, type Network } from "./screen";

/**
 * Toile de relations mise en vitrine sur la landing : celle d'un navire
 * LISTÉ, choisie parmi ceux qui ont eu des contacts en mer récents, la plus
 * fournie l'emporte. La landing est indexée : les navires non listés n'y sont
 * pas nommés (libellé générique), seuls les navires listés gardent leur nom.
 * Les nœuds restent des liens vers les fiches, où le détail est complet.
 */

const DAYS = 90;
const TTL_MS = 30 * 60_000;
const MAX_CANDIDATES = 15;
const MIN_SHIPS_MET = 3;
export const UNLISTED_LABEL = "Not listed";

let cache: { at: number; value: FeaturedNetwork | null } | null = null;

export interface FeaturedNetwork {
  net: Network;
  centerMmsi: number;
  centerName: string;
  lists: string[];
  shipsMet: number;
  transfers: number;
  days: number;
}

function score(net: Network): number {
  const r1 = net.nodes.filter((n) => n.ring === 1 && n.kind === "vessel").length;
  const r2 = net.nodes.filter((n) => n.ring === 2).length;
  const tr = net.edges.filter((e) => e.best === "transfer").length;
  if (r1 < MIN_SHIPS_MET) return -1;
  return r1 * 5 + r2 + tr * 2;
}

function mask(net: Network): Network {
  return {
    ...net,
    nodes: net.nodes.map((n) =>
      n.kind === "port" || n.ring === 0 || n.sanctioned ? n : { ...n, label: UNLISTED_LABEL },
    ),
  };
}

export function getFeaturedNetwork(now = Date.now()): FeaturedNetwork | null {
  if (cache && now - cache.at < TTL_MS) return cache.value;
  let value: FeaturedNetwork | null = null;
  try {
    const brief = peekBrief("30d");
    if (brief) {
      const candidates: number[] = [];
      for (const e of brief.events) {
        if (e.kind !== "sts" || candidates.includes(e.mmsi)) continue;
        candidates.push(e.mmsi);
        if (candidates.length >= MAX_CANDIDATES) break;
      }
      let best: { net: Network; s: number } | null = null;
      for (const m of candidates) {
        const net = getNetwork(m, DAYS);
        const center = net.nodes.find((n) => n.ring === 0);
        if (!center?.sanctioned || !center.identified) continue;
        const s = score(net);
        if (s >= 0 && (!best || s > best.s)) best = { net, s };
      }
      if (best) {
        const center = best.net.nodes.find((n) => n.ring === 0)!;
        value = {
          net: mask(best.net),
          centerMmsi: center.mmsi!,
          centerName: center.label,
          lists: center.lists,
          shipsMet: best.net.nodes.filter((n) => n.ring === 1 && n.kind === "vessel").length,
          transfers: best.net.edges.filter((e) => e.best === "transfer").length,
          days: DAYS,
        };
      }
    }
  } catch (err) {
    console.error("[featured-network]", err);
  }
  // Brief pas encore en cache au démarrage : on retentera vite.
  cache = { at: value ? now : now - TTL_MS + 60_000, value };
  return value;
}
