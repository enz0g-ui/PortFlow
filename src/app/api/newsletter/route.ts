import { NextResponse, type NextRequest } from "next/server";
import { cleanSource, cleanTopic, notifyRequests, saveRequest } from "@/lib/data-requests";
import { cleanEmail } from "@/lib/fleet-watch";
import { ipLimiter } from "@/lib/ip-limit";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";

// Formulaire « Tell us what you follow » (AskForm). L'adresse garde son nom
// d'origine : des pages en cache l'appellent encore. La demande est d'abord
// enregistrée ; un avis au propriétaire en panne ne la fait donc pas échouer.

const ipAllowed = ipLimiter(5);

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as {
    email?: unknown;
    topic?: unknown;
    source?: unknown;
    website?: unknown;
  } | null;
  if (!b) return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  // Champ piège, invisible pour un humain : on répond comme si tout allait bien.
  if (b.website) return NextResponse.json({ ok: true });
  const email = cleanEmail(b.email);
  if (!email) {
    return NextResponse.json({ ok: false, error: "This email address does not look right." }, { status: 400 });
  }
  const tooMany = { ok: false, error: "Too many requests today. Please try again tomorrow." };
  if (!ipAllowed(req)) return NextResponse.json(tooMany, { status: 429 });
  try {
    const r = saveRequest({ email, topic: cleanTopic(b.topic), source: cleanSource(b.source) });
    if (r === "limit") return NextResponse.json(tooMany, { status: 429 });
  } catch (err) {
    log.warn("data request not saved", { error: (err as Error).message });
    return NextResponse.json(
      { ok: false, error: "Your request could not be saved. Please try again in a moment." },
      { status: 503 },
    );
  }
  void notifyRequests().catch((err) => log.warn("data request notice failed", { error: (err as Error).message }));
  return NextResponse.json({ ok: true });
}
