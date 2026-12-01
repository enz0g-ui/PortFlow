import type { Metadata } from "next";
import Link from "next/link";
import { Attributions } from "../components/Attributions";
import { DemoButton } from "../components/DemoButton";
import { CHOKEPOINT_PAGES, chokepointStats, fmtAvg } from "@/lib/chokepoint-pages";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Maritime chokepoints — transits and listed ships",
  description:
    "Hormuz, Suez, Bab el-Mandeb, Malacca, Bosphorus, Gibraltar and more: daily transits published by the IMF, and the ships our AIS receivers saw this week, including ships on sanctions lists.",
  alternates: { canonical: "https://portflow.uk/chokepoints" },
  robots: { index: true, follow: true },
};

export default function ChokepointsPage() {
  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-8 p-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/" className="text-xs text-slate-400 hover:text-slate-200">
          ← Port Flow
        </Link>
        <span className="[&>button]:!px-3 [&>button]:!py-1">
          <DemoButton />
        </span>
      </header>
      <section className="space-y-4">
        <h1 className="text-3xl font-bold tracking-tight">Maritime chokepoints</h1>
        <p className="max-w-2xl text-base text-slate-300">
          {CHOKEPOINT_PAGES.length} straits and canals: official daily transits
          from the IMF, and what our own receivers saw over the last 7 days.
        </p>
      </section>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CHOKEPOINT_PAGES.map((c) => {
          const s = chokepointStats(c);
          return (
            <Link
              key={c.slug}
              href={`/chokepoints/${c.slug}`}
              className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 hover:border-sky-600"
            >
              <div className="font-semibold text-slate-100">{c.name}</div>
              <p className="mt-1 text-xs text-slate-500">{c.blurb}</p>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                {s.imf ? (
                  <span>
                    <span className="font-mono text-sm text-slate-100">{fmtAvg(s.imf.avg7)}</span> transits a day (IMF)
                  </span>
                ) : null}
                {!c.thin && s.ships7d ? (
                  <span>
                    <span className="font-mono text-sm text-slate-100">{s.ships7d.toLocaleString("en-GB")}</span> ships
                    seen, 7 days
                  </span>
                ) : null}
                {!c.thin && s.listed7d ? (
                  <span className="text-amber-300">{s.listed7d} on a sanctions list</span>
                ) : null}
              </div>
            </Link>
          );
        })}
      </div>
      <footer className="border-t border-slate-800 pt-3">
        <Attributions compact />
      </footer>
    </main>
  );
}
