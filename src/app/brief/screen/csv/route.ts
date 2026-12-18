import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { mailReady } from "@/lib/mailer";
import { parseQuery, screenVessels } from "@/lib/screen";
import { screenCsv } from "@/lib/screen-csv";

export const dynamic = "force-dynamic";

// Export CSV du criblage de flotte : mêmes paramètres que /brief/screen.
// Téléchargement direct avec un compte ; sans compte, le fichier part par
// e-mail (formulaire de la page de résultats), sauf si l'envoi est en panne.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? "";
  const user = await getCurrentUser();
  if ((!user || user.isDemo) && mailReady()) {
    return new NextResponse(null, {
      status: 303,
      headers: { location: `/brief/screen?q=${encodeURIComponent(q)}#by-email` },
    });
  }
  const { rows, at } = screenVessels(parseQuery(q));
  const { filename, body } = screenCsv(rows, at);
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}
