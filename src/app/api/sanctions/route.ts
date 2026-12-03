import {
  checkSanctions,
  refreshSanctions,
  sanctionsStatus,
} from "@/lib/sanctions";
import type { NextRequest } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";

function isAdmin(token: string | null): boolean {
  const want = process.env.ADMIN_EXEC_TOKEN;
  if (!want || !token) return false;
  const h = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(h(token), h(want));
}

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const mmsiStr = request.nextUrl.searchParams.get("mmsi");
  const imoStr = request.nextUrl.searchParams.get("imo");
  // Relancer le téléchargement des listes coûte cher : réservé à l'admin
  // (en-tête x-admin-token = ADMIN_EXEC_TOKEN). Sinon le paramètre est ignoré.
  const refresh =
    request.nextUrl.searchParams.get("refresh") === "1" && isAdmin(request.headers.get("x-admin-token"));

  if (refresh) {
    await refreshSanctions(true);
  }

  const mmsi = mmsiStr ? Number(mmsiStr) : undefined;
  const imo = imoStr ? Number(imoStr) : undefined;

  if (mmsi || imo) {
    const matches = checkSanctions({ mmsi, imo });
    return Response.json({
      mmsi,
      imo,
      flagged: matches.length > 0,
      matches,
      status: sanctionsStatus(),
    });
  }

  return Response.json({ status: sanctionsStatus() });
}
