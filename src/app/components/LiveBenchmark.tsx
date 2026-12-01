import Link from "next/link";
import { getBenchProgress } from "@/lib/eta-bench";

/**
 * Carte de la page d'accueil. Les chiffres comparatifs sont suspendus
 * (benchmark en reconstruction, 12/2026) : on montre l'avancement de la
 * collecte et la règle de mesure, rien d'autre. Composant serveur.
 */
export function LiveBenchmark() {
  const { arrivals } = getBenchProgress();
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900 p-6">
      <div className="mb-4 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
        ETA benchmark · being rebuilt
      </div>
      <p className="text-sm leading-relaxed text-slate-300">
        We withdrew our earlier accuracy figures: the comparison with the
        crew&apos;s ETA was not fair enough. The new one freezes both ETAs at the
        same moment, on sea-going ships only.
      </p>
      {arrivals > 0 ? (
        <p className="mt-4 text-sm text-slate-400">
          <span className="font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {arrivals.toLocaleString("en-GB")}
          </span>{" "}
          arrivals collected so far
        </p>
      ) : null}
      <Link
        href="/precision"
        className="mt-5 block rounded border border-slate-700 px-3.5 py-3 text-[13px] text-slate-300 hover:border-sky-500 hover:text-white"
      >
        What was wrong, and how we measure now →
      </Link>
    </div>
  );
}
