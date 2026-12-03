import { getVesselPreview } from "@/lib/preview";

export const dynamic = "force-dynamic";

// Aperçu d'un navire pour les cartes au survol (src/app/components/VesselHover).
export async function GET(_request: Request, { params }: { params: Promise<{ mmsi: string }> }) {
  const { mmsi: raw } = await params;
  const mmsi = Number(raw);
  if (!Number.isInteger(mmsi) || mmsi < 100_000_000 || mmsi > 999_999_999) {
    return Response.json({ error: "invalid mmsi" }, { status: 400 });
  }
  const preview = getVesselPreview(mmsi);
  if (!preview) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(preview, { headers: { "cache-control": "private, max-age=120" } });
}
