import type { Metadata } from "next";
import Link from "next/link";
import { Attributions } from "../components/Attributions";
import { DemoButton } from "../components/DemoButton";
import { Receipts } from "./Receipts";
import { BENCH_LEADS, getBenchProgress } from "@/lib/eta-bench";

// Benchmark en reconstruction (12/2026) : les anciens chiffres comparaient une
// prédiction faite juste avant l'arrivée à une ETA d'équipage plus ancienne.
// On affiche l'avancement de la nouvelle collecte, aucun chiffre d'erreur.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ETA accuracy benchmark — being rebuilt",
  description:
    "We withdrew our ETA accuracy figures and are rebuilding the benchmark: predicted and crew-declared ETAs frozen at the same moment, sea-going ships only. Why, and how it will be measured.",
  alternates: { canonical: "https://portflow.uk/precision" },
  robots: { index: true, follow: true },
};

function fmtDay(ts: number): string {
  return new Date(ts).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function PrecisionPage() {
  const p = getBenchProgress();
  return (
    <main className="mx-auto flex w-full max-w-[1000px] flex-1 flex-col gap-8 p-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/app" className="text-xs text-slate-400 hover:text-slate-200">
          ← Dashboard
        </Link>
        <span className="[&>button]:!px-3 [&>button]:!py-1">
          <DemoButton />
        </span>
      </header>

      <section className="space-y-4">
        <h1 className="text-3xl font-bold tracking-tight">
          ETA accuracy benchmark{" "}
          <span className="text-amber-300">· being rebuilt</span>
        </h1>
        <p className="max-w-2xl text-base text-slate-300">
          We have withdrawn the accuracy figures previously shown here. Checking
          our own work in December 2026, we found the comparison was not fair
          enough to stand behind. Here is what was wrong, and what replaces it.
        </p>
      </section>

      <section className="rounded-lg border border-amber-700/40 bg-amber-500/[0.05] p-5 text-sm text-slate-300">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-amber-200">
          What was wrong
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Our figure used the last prediction before arrival, often made only
            minutes before. The crew&apos;s ETA it was compared with could be much
            older.
          </li>
          <li>
            At the busiest ports the sample covered far less than the 30 days
            stated, so the number moved a lot from one day to the next.
          </li>
          <li>
            Inland barges and harbour movements counted as arrivals.
          </li>
        </ul>
      </section>

      <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 text-sm text-slate-300">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-slate-200">
          How it is measured now
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Our prediction and the crew&apos;s ETA are frozen at the same moment, and
            scored at {BENCH_LEADS.join(", ")} hours before the actual arrival.
          </li>
          <li>Sea-going ships only (valid IMO number), one arrival per call.</li>
          <li>
            Arrivals for which we had no prediction are counted too: coverage
            will be published next to the error.
          </li>
          <li>
            Whether an ETA is kept never depends on how close it turned out to be.
          </li>
        </ul>
      </section>

      <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
          Collection so far
        </h2>
        {p.since ? (
          <>
            <p className="mt-1 text-sm text-slate-400">
              {p.arrivals.toLocaleString("en-GB")} eligible arrivals since{" "}
              {fmtDay(p.since)}, all ports.
            </p>
            <table className="mt-3 w-full max-w-xl text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1 pr-4 font-normal">Before arrival</th>
                  <th className="py-1 pr-4 text-right font-normal">With our prediction</th>
                  <th className="py-1 text-right font-normal">And a crew ETA</th>
                </tr>
              </thead>
              <tbody>
                {p.leads.map((l) => (
                  <tr key={l.leadH} className="border-t border-slate-800">
                    <td className="py-1.5 pr-4 text-slate-300">{l.leadH} h</td>
                    <td className="py-1.5 pr-4 text-right tabular-nums text-slate-100">
                      {l.predicted.toLocaleString("en-GB")}
                    </td>
                    <td className="py-1.5 text-right tabular-nums text-slate-100">
                      {l.withCrew.toLocaleString("en-GB")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p className="mt-1 text-sm text-slate-400">
            Collection has just started: the first arrivals will be counted here.
          </p>
        )}
        <p className="mt-3 text-sm text-slate-400">
          Results will be published, good or bad, once the sample covers a full
          30 days.
        </p>
      </section>

      <Receipts />

      <footer className="border-t border-slate-800 pt-3">
        <Attributions compact />
      </footer>
    </main>
  );
}
