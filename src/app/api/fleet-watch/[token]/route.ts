import { NextResponse, type NextRequest } from "next/server";
import { confirmWatch, deleteWatch, stopWatch } from "@/lib/fleet-watch";

export const dynamic = "force-dynamic";

// Démarrer, arrêter ou effacer une surveillance. POST uniquement : les
// antivirus de messagerie ouvrent les liens (GET) sans que personne ne clique.
// `?a=stop` sert aussi au désabonnement en un clic des messageries.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const a = req.nextUrl.searchParams.get("a");
  const to = (s: string) =>
    new NextResponse(null, { status: 303, headers: { location: `/fleet-watch/${encodeURIComponent(token)}?s=${s}` } });
  if (a === "start") return to(confirmWatch(token));
  if (a === "stop") return to(stopWatch(token) ? "stopped" : "gone");
  if (a === "delete") return to(deleteWatch(token) ? "deleted" : "gone");
  return new NextResponse(null, { status: 400 });
}
