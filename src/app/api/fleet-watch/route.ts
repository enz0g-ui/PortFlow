import { NextResponse, type NextRequest } from "next/server";
import { cleanEmail, createWatch } from "@/lib/fleet-watch";
import { parseQuery, screenVessels } from "@/lib/screen";

export const dynamic = "force-dynamic";

// Demande du CSV par e-mail + 30 jours de surveillance (après confirmation).
// L'IP sert seulement à limiter les abus, en mémoire : jamais enregistrée.

const WINDOW_MS = 24 * 3_600_000;
const MAX_PER_IP = 5;
const hits = new Map<string, number[]>();

function ipAllowed(req: NextRequest): boolean {
  const ip =
    req.headers.get("cf-connecting-ip")?.trim() || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  for (const [k, v] of hits) if (v.every((t) => t < now - WINDOW_MS)) hits.delete(k);
  const mine = (hits.get(ip) ?? []).filter((t) => t >= now - WINDOW_MS);
  if (mine.length >= MAX_PER_IP) return false;
  mine.push(now);
  hits.set(ip, mine);
  return true;
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as {
    email?: unknown;
    q?: unknown;
    noContact?: unknown;
    website?: unknown;
  } | null;
  if (!b) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  // Champ piège, invisible pour un humain : on répond comme si tout allait bien.
  if (b.website) return NextResponse.json({ ok: true });
  const email = cleanEmail(b.email);
  if (!email) return NextResponse.json({ error: "This email address does not look right." }, { status: 400 });
  const inputs = parseQuery(typeof b.q === "string" ? b.q.slice(0, 5_000) : "");
  if (inputs.length === 0) return NextResponse.json({ error: "No ship to check." }, { status: 400 });
  if (!ipAllowed(req)) {
    return NextResponse.json({ error: "Too many requests today. Write to contact@portflow.uk and we will send it." }, { status: 429 });
  }
  const { rows, at } = screenVessels(inputs);
  const r = await createWatch({ email, noContact: b.noContact === true, rows, at });
  if (r.ok) return NextResponse.json({ ok: true });
  if (r.error === "empty") {
    return NextResponse.json({ error: "We did not recognise any of these ships. Try the 7-digit IMO numbers." }, { status: 400 });
  }
  if (r.error === "limit") {
    return NextResponse.json({ error: "Too many requests today. Write to contact@portflow.uk and we will send it." }, { status: 429 });
  }
  // 503 et non 502 : Cloudflare remplace le corps des 502 par sa propre page.
  return NextResponse.json(
    { error: "The email could not be sent. Reload this page to download the CSV directly." },
    { status: 503 },
  );
}
