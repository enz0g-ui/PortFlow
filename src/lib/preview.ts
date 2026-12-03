import { getVesselSheet, type Exposure } from "./brief";
import { BRIEF_FREE_DAYS, BRIEF_VERDICT_DAYS } from "./brief-access";

/**
 * Aperçu court d'un navire, affiché au survol d'un nom partout sur le site.
 * N'expose que ce que la fiche gratuite montre déjà : le verdict (calculé sur
 * la fenêtre de référence, comme la fiche) et les comptes des 30 derniers
 * jours. Mis en cache quelques minutes : un survol ne doit rien coûter.
 */

export interface VesselPreview {
  mmsi: number;
  name: string | null;
  imo: number | null;
  flag: string | null;
  cargoClass: string | null;
  role: "cargo" | "service" | "unknown";
  exposure: Exposure;
  lists: string[];
  listedContacts: number;
  lastSeen: {
    ts: number;
    place: string;
    portId: string | null;
    lat: number | null;
    lon: number | null;
    sog: number | null;
  } | null;
  last30: { contacts: number; transfers: number; dark: number };
}

const TTL_MS = 5 * 60_000;
const MAX = 500;
const cache = new Map<number, { at: number; value: VesselPreview | null }>();

export function getVesselPreview(mmsi: number, now = Date.now()): VesselPreview | null {
  const hit = cache.get(mmsi);
  if (hit && now - hit.at < TTL_MS) return hit.value;
  const ref = getVesselSheet(mmsi, BRIEF_VERDICT_DAYS);
  let value: VesselPreview | null = null;
  if (ref) {
    const recent = getVesselSheet(mmsi, BRIEF_FREE_DAYS) ?? ref;
    const ls = ref.lastSeen;
    value = {
      mmsi,
      name: ref.name,
      imo: ref.imo,
      flag: ref.flag ?? ref.midFlag?.country ?? null,
      cargoClass: ref.cargoClass,
      role: ref.role,
      exposure: ref.exposure,
      lists: [...new Set(ref.sanctions.map((s) => s.list))].sort(),
      listedContacts: ref.listedContacts.length,
      lastSeen: ls
        ? { ts: ls.ts, place: ls.place.label, portId: ls.place.portId ?? null, lat: ls.place.lat ?? null, lon: ls.place.lon ?? null, sog: ls.sog }
        : null,
      last30: {
        contacts: recent.counts.contacts,
        transfers: recent.counts.transfers,
        dark: recent.counts.dark,
      },
    };
  }
  if (cache.size >= MAX) cache.delete(cache.keys().next().value as number);
  cache.set(mmsi, { at: now, value });
  return value;
}
