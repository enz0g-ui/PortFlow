import type { NextRequest } from "next/server";

const WINDOW_MS = 24 * 3_600_000;

/**
 * Limite d'envois par IP et par jour pour un formulaire public. L'IP reste en
 * mémoire : jamais enregistrée.
 */
export function ipLimiter(max: number): (req: NextRequest) => boolean {
  const hits = new Map<string, number[]>();
  return (req) => {
    const ip =
      req.headers.get("cf-connecting-ip")?.trim() || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const now = Date.now();
    for (const [k, v] of hits) if (v.every((t) => t < now - WINDOW_MS)) hits.delete(k);
    const mine = (hits.get(ip) ?? []).filter((t) => t >= now - WINDOW_MS);
    if (mine.length >= max) return false;
    mine.push(now);
    hits.set(ip, mine);
    return true;
  };
}
