import { db } from "./db";
import { sanctionedIndex, staticFor } from "./brief";
import { listChokepointTransits as imfTransits } from "./portwatch";

// Données des pages publiques /chokepoints. Deux sources, jamais mélangées :
// les passages quotidiens publiés par le FMI (PortWatch) et les navires
// distincts captés par nos récepteurs. Pas d'évolution semaine sur semaine sur
// nos comptages : la couverture AIS varie trop pour qu'elle ait un sens.

const D = 86_400_000;

export interface ChokepointPage {
  slug: string;
  id: string;
  name: string;
  imf: string | null;
  between: string;
  blurb: string;
  /** Nos récepteurs y voient trop peu pour qu'un comptage soit utile. */
  thin?: boolean;
}

export const CHOKEPOINT_PAGES: ChokepointPage[] = [
  { slug: "hormuz", id: "cp_hormuz", name: "Strait of Hormuz", imf: "chokepoint6", between: "Iran and Oman", blurb: "The only sea exit from the Persian Gulf, and the route for Gulf crude and Qatari LNG.", thin: true },
  { slug: "suez", id: "cp_suez", name: "Suez Canal", imf: "chokepoint1", between: "the Mediterranean and the Red Sea", blurb: "The short route between Europe and Asia; the alternative is the Cape of Good Hope.", thin: true },
  { slug: "bab-el-mandeb", id: "cp_bab_el_mandeb", name: "Bab el-Mandeb", imf: "chokepoint4", between: "Yemen, Djibouti and Eritrea", blurb: "The southern gate of the Red Sea, on the way to and from Suez.", thin: true },
  { slug: "malacca", id: "cp_malacca", name: "Strait of Malacca", imf: "chokepoint5", between: "Malaysia and Sumatra", blurb: "The main route between the Indian Ocean and East Asia." },
  { slug: "singapore", id: "cp_singapore", name: "Singapore Strait", imf: null, between: "Singapore and Indonesia", blurb: "The eastern end of the Malacca route, next to a major bunkering and transshipment port." },
  { slug: "bosphorus", id: "cp_bosphorus", name: "Bosphorus & Dardanelles", imf: "chokepoint3", between: "the Black Sea and the Aegean", blurb: "The Turkish Straits, the only sea access to the Black Sea." },
  { slug: "gibraltar", id: "cp_gibraltar", name: "Strait of Gibraltar", imf: "chokepoint8", between: "Spain and Morocco", blurb: "The passage between the Atlantic and the Mediterranean." },
  { slug: "dover", id: "cp_dover", name: "Dover Strait", imf: "chokepoint9", between: "England and France", blurb: "The narrowest part of the English Channel, towards the North Sea ports." },
  { slug: "skagerrak", id: "cp_skagerrak", name: "Skagerrak & Kattegat", imf: null, between: "Denmark, Norway and Sweden", blurb: "The way out of the Baltic towards the North Sea, used by Russian Baltic exports." },
  { slug: "gulf-of-finland", id: "cp_gulf_of_finland", name: "Gulf of Finland", imf: null, between: "Finland and Estonia", blurb: "The approach to Primorsk, Ust-Luga and Vysotsk, Russia's main Baltic oil ports." },
  { slug: "panama", id: "cp_panama", name: "Panama Canal", imf: "chokepoint2", between: "the Atlantic and the Pacific", blurb: "The lock canal through Central America." },
  { slug: "good-hope", id: "cp_good_hope", name: "Cape of Good Hope", imf: "chokepoint7", between: "the Atlantic and the Indian Ocean", blurb: "The route around Africa, taken when ships avoid the Red Sea." },
  { slug: "magellan", id: "cp_magellan", name: "Strait of Magellan", imf: "chokepoint21", between: "the Atlantic and the Pacific", blurb: "The sheltered route around the tip of South America.", thin: true },
];

export function chokepointPage(slug: string): ChokepointPage | undefined {
  return CHOKEPOINT_PAGES.find((c) => c.slug === slug);
}

export interface ImfSummary {
  latest: number;
  avg7: number;
  avgPrev: number;
  prevDays: number;
  tanker7: number | null;
  series: Array<{ date: number; n: number }>;
}

export interface ListedTransit {
  mmsi: number;
  name: string | null;
  lists: string[];
  lastAt: number;
}

export interface ChokepointStats {
  ships7d: number | null;
  listed7d: number | null;
  /** Navires listés aujourd'hui (une des quatre listes), passés en 7 jours. */
  listedShips: ListedTransit[];
  imf: ImfSummary | null;
}

const cache = new Map<string, { at: number; data: ChokepointStats }>();

const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;

export function chokepointStats(c: ChokepointPage): ChokepointStats {
  const hit = cache.get(c.id);
  if (hit && Date.now() - hit.at < 15 * 60_000) return hit.data;

  let ships7d: number | null = null;
  let listed7d: number | null = null;
  let listedShips: ListedTransit[] = [];
  try {
    const rows = db()
      .raw.prepare(
        `SELECT mmsi, MAX(entered_at) at FROM chokepoint_transits
         WHERE chokepoint_id = ? AND entered_at >= ? GROUP BY mmsi`,
      )
      .all(c.id, Date.now() - 7 * D) as unknown as Array<{ mmsi: number; at: number }>;
    ships7d = rows.length;
    // Listés aujourd'hui, toutes listes : même règle que le reste du site.
    const sanc = sanctionedIndex();
    const hits = rows.filter((r) => sanc.has(r.mmsi));
    const names = staticFor(hits.map((r) => r.mmsi));
    listedShips = hits
      .map((r) => ({
        mmsi: r.mmsi,
        name: names.get(r.mmsi)?.name?.trim() || sanc.get(r.mmsi)!.name,
        lists: sanc.get(r.mmsi)!.lists,
        lastAt: r.at,
      }))
      .sort((a, b) => b.lastAt - a.lastAt);
    listed7d = listedShips.length;
  } catch {
    /* pas de comptage affiché */
  }

  let imf: ImfSummary | null = null;
  if (c.imf) {
    try {
      const rows = imfTransits({ chokepointId: c.imf, daysBack: 120 })
        .filter((r) => r.totalTransits != null)
        .sort((a, b) => a.dateUtc - b.dateUtc)
        .slice(-90);
      const last7 = rows.slice(-7);
      const prev = rows.slice(0, -7);
      if (last7.length === 7 && prev.length >= 30) {
        const tk = last7.map((r) => r.tankerTransits).filter((n): n is number => n != null);
        imf = {
          latest: rows[rows.length - 1].dateUtc,
          avg7: mean(last7.map((r) => r.totalTransits!)),
          avgPrev: mean(prev.map((r) => r.totalTransits!)),
          prevDays: prev.length,
          tanker7: tk.length === 7 ? mean(tk) : null,
          series: rows.map((r) => ({ date: r.dateUtc, n: r.totalTransits! })),
        };
      }
    } catch {
      /* FMI indisponible */
    }
  }
  const data = { ships7d, listed7d, listedShips, imf };
  cache.set(c.id, { at: Date.now(), data });
  return data;
}

export function fmtAvg(n: number): string {
  return n >= 10 ? String(Math.round(n)) : n.toFixed(1);
}
