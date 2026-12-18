import type { Metadata } from "next";
import Link from "next/link";
import { Attributions } from "../components/Attributions";
import { ScreenBox } from "../brief/ScreenBox";
import { db } from "@/lib/db";

// Porte d'entrée indexable du criblage. Les résultats (/brief/screen) et les
// fiches navire restent en noindex et fermés aux robots.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sanctioned vessel check — OFAC, UK, UN and EU lists, free",
  description:
    "Check a ship by name, IMO or MMSI against the OFAC, UK, UN and EU sanctions lists, and see whether it met a listed vessel at sea. Free, no account, up to 50 ships at once.",
  alternates: { canonical: "https://portflow.uk/sanctions-check" },
  robots: { index: true, follow: true },
};

const LISTS: Array<{ source: string; label: string; issuer: string }> = [
  { source: "ofac", label: "OFAC", issuer: "US Treasury" },
  { source: "eu_vessels", label: "EU vessel list", issuer: "European Union" },
  { source: "uksl", label: "UK Sanctions List", issuer: "UK government" },
  { source: "un_sc", label: "UN Security Council", issuer: "United Nations" },
];

interface ListState {
  n: number;
  at: number | null;
}
let cache: { at: number; data: Record<string, ListState> } | null = null;

function listStates(): Record<string, ListState> {
  if (cache && Date.now() - cache.at < 15 * 60_000) return cache.data;
  const out: Record<string, ListState> = {};
  try {
    const raw = db().raw;
    const counts = raw
      .prepare(`SELECT source s, COUNT(*) n FROM sanctioned_vessels WHERE delisted_at IS NULL GROUP BY source`)
      .all() as unknown as Array<{ s: string; n: number }>;
    for (const r of counts) out[r.s] = { n: r.n, at: null };
    const fetched = raw
      .prepare(`SELECT source s, MAX(fetched_at) t FROM sanctions_list_versions WHERE ok = 1 GROUP BY source`)
      .all() as unknown as Array<{ s: string; t: number }>;
    for (const r of fetched) if (out[r.s]) out[r.s].at = r.t;
    cache = { at: Date.now(), data: out };
  } catch {
    /* listes non affichées */
  }
  return out;
}

const FAQ: Array<{ q: string; a: string }> = [
  {
    q: "How do I check whether a vessel is sanctioned?",
    a: "Enter its IMO number, MMSI or name. The IMO number is the safest: it stays with the hull when the name or flag changes. We match it against the OFAC, UK, UN and EU lists and show which list names the ship.",
  },
  {
    q: "Is it free?",
    a: "Yes. Up to 50 ships per check, without an account. Leave an email to receive the CSV and have the same ships watched for 30 days, also free. Paid plans add longer vessel history, dated PDF reports and alerts.",
  },
  {
    q: "What does “Exposed” mean?",
    a: "The ship is not on a list, but our AIS detections show it close alongside a listed ship at sea. It is an observation to investigate, not an accusation: there can be an innocent explanation.",
  },
  {
    q: "Does “No alert” mean the ship is compliant?",
    a: "No. It means no match on the four lists and no contact we could see. AIS coverage has gaps, ships can switch off their transponder, and sanctions also apply to owners, cargo and trades. It supports your due diligence; it does not replace it, or legal advice.",
  },
];

function fmtDay(ts: number): string {
  return new Date(ts).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function SanctionsCheckPage() {
  const states = listStates();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
  return (
    <main className="mx-auto flex w-full max-w-[1000px] flex-1 flex-col gap-8 p-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <header className="flex items-center justify-between text-xs">
        <Link href="/" className="text-slate-400 hover:text-slate-200">
          ← Port Flow
        </Link>
        <Link href="/pricing" className="text-slate-400 hover:text-slate-200">
          Pricing
        </Link>
      </header>

      <section className="space-y-4">
        <h1 className="text-3xl font-bold tracking-tight">Sanctioned vessel check</h1>
        <p className="max-w-2xl text-base text-slate-300">
          Is the ship on the OFAC, UK, UN or EU list? And has it been alongside
          one that is? Enter a name, IMO or MMSI. Free, no account.
        </p>
        <div className="rounded-lg border border-slate-700/80 bg-gradient-to-br from-slate-900 to-[#0a1220] p-5">
          <ScreenBox />
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-300">Lists checked</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {LISTS.map((l) => {
            const st = states[l.source];
            return (
              <div key={l.source} className="rounded-lg border border-slate-800 bg-slate-900/60 p-4">
                <div className="text-sm font-medium text-slate-100">{l.label}</div>
                <div className="text-xs text-slate-500">{l.issuer}</div>
                {st ? (
                  <>
                    <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
                      {st.n.toLocaleString("en-GB")}
                    </div>
                    <div className="text-xs text-slate-500">
                      vessels{st.at ? `, fetched ${fmtDay(st.at)}` : ""}
                    </div>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">Questions</h2>
        {FAQ.map((f) => (
          <div key={f.q}>
            <h3 className="font-medium text-slate-100">{f.q}</h3>
            <p className="mt-1 max-w-3xl text-sm text-slate-400">{f.a}</p>
          </div>
        ))}
      </section>

      <p className="text-sm text-slate-400">
        See also:{" "}
        <Link href="/sanctions-changes" className="text-sky-400 hover:text-sky-300">
          ships added to and removed from the lists
        </Link>
        ,{" "}
        <Link href="/chokepoints" className="text-sky-400 hover:text-sky-300">
          listed ships seen at the main chokepoints
        </Link>{" "}
        and{" "}
        <Link href="/methodology" className="text-sky-400 hover:text-sky-300">
          how we work
        </Link>
        .
      </p>

      <footer className="border-t border-slate-800 pt-3">
        <Attributions compact />
      </footer>
    </main>
  );
}
