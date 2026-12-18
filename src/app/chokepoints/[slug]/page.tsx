import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Attributions } from "../../components/Attributions";
import { DemoButton } from "../../components/DemoButton";
import { AskForm } from "../../components/AskForm";
import { ListBadges, VesselLink } from "../../brief/ui";
import { CHOKEPOINT_PAGES, chokepointPage, chokepointStats, fmtAvg } from "@/lib/chokepoint-pages";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const c = chokepointPage(slug);
  if (!c) return {};
  const title = c.thin
    ? `${c.name} — daily transits`
    : `${c.name} — ${c.imf ? "daily transits" : "ship traffic"} and listed ships`;
  const parts = [
    c.imf ? "daily transits estimated by the IMF" : null,
    c.thin ? null : "ships seen by AIS receivers over the last 7 days, including ships on OFAC, UK, UN and EU lists",
  ].filter(Boolean);
  return {
    title,
    description: `${c.name} (${c.between}): ${parts.join(", and ")}.`,
    alternates: { canonical: `https://portflow.uk/chokepoints/${c.slug}` },
    robots: { index: true, follow: true },
  };
}

function day(ts: number): string {
  return new Date(ts).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-5 py-4">
      <div className="text-xs uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`text-3xl font-semibold tabular-nums ${tone ?? "text-slate-100"}`}>{value}</div>
      <div className="mt-1 text-xs text-slate-500">{hint}</div>
    </div>
  );
}

export default async function ChokepointDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = chokepointPage(slug);
  if (!c) notFound();
  const s = chokepointStats(c);
  const imf = s.imf;
  const peak = imf ? Math.max(1, ...imf.series.map((x) => x.n)) : 1;
  const showOurs = !c.thin && s.ships7d != null && s.ships7d > 0;

  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-8 p-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/chokepoints" className="text-xs text-slate-400 hover:text-slate-200">
          ← All chokepoints
        </Link>
        <span className="[&>button]:!px-3 [&>button]:!py-1">
          <DemoButton />
        </span>
      </header>

      <section className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight">
          {c.name} <span className="text-slate-400">· {c.between}</span>
        </h1>
        <p className="max-w-2xl text-base text-slate-300">{c.blurb}</p>
        {c.thin ? (
          <p className="max-w-2xl rounded border border-amber-700/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            Our receivers see too little here for our own count to mean anything,
            so we do not publish one. The figures below are the IMF&apos;s. Ships
            that switch off their transponder are missing from any AIS count.
          </p>
        ) : null}
      </section>

      <section className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${imf && showOurs ? "lg:grid-cols-4" : ""}`}>
        {imf ? (
          <>
            <Stat
              label="Transits a day (IMF)"
              value={fmtAvg(imf.avg7)}
              hint={`7-day average to ${day(imf.latest)}${imf.tanker7 != null ? `, of which tankers ${fmtAvg(imf.tanker7)}` : ""}`}
            />
            <Stat
              label={`Average, ${imf.prevDays} days before`}
              value={fmtAvg(imf.avgPrev)}
              hint="transits a day, same source"
            />
          </>
        ) : null}
        {showOurs ? (
          <>
            <Stat
              label="Ships we saw, 7 days"
              value={s.ships7d!.toLocaleString("en-GB")}
              hint="distinct ships in the zone, our AIS feeds"
            />
            <Stat
              label="On a sanctions list"
              value={String(s.listed7d ?? 0)}
              hint="OFAC, UK, UN or EU, among those ships"
              tone={s.listed7d ? "text-amber-300" : undefined}
            />
          </>
        ) : null}
      </section>

      {showOurs && s.listedShips.length > 0 ? (
        <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              Listed ships through here, last 7 days
            </h2>
            <Link href="/brief" className="text-xs text-sky-400 hover:text-sky-300">
              All signals in the briefing →
            </Link>
          </div>
          <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            {s.listedShips.slice(0, 20).map((v) => (
              <li key={v.mmsi} className="flex items-baseline justify-between gap-3 border-b border-slate-800/70 py-1.5">
                <span className="min-w-0 truncate">
                  <VesselLink mmsi={v.mmsi} name={v.name} sanctioned />
                </span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500">
                  <ListBadges lists={v.lists} />
                  {day(v.lastAt)}
                </span>
              </li>
            ))}
          </ul>
          {s.listedShips.length > 20 ? (
            <p className="mt-2 text-xs text-slate-500">and {s.listedShips.length - 20} more in the briefing.</p>
          ) : null}
        </section>
      ) : null}

      {imf ? (
        <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Daily transits, last {imf.series.length} days of data
          </h2>
          <svg
            viewBox={`0 0 ${imf.series.length * 10} 120`}
            preserveAspectRatio="none"
            className="mt-4 h-32 w-full"
            role="img"
            aria-label={`Daily transits from ${day(imf.series[0].date)} to ${day(imf.latest)}, peak ${peak}`}
          >
            {imf.series.map((x, i) => {
              const h = (x.n / peak) * 116;
              return (
                <rect key={x.date} x={i * 10 + 1} y={120 - h} width={8} height={h} className="fill-sky-500/70">
                  <title>{`${day(x.date)}: ${x.n}`}</title>
                </rect>
              );
            })}
          </svg>
          <div className="mt-1 flex justify-between text-xs text-slate-500">
            <span>{day(imf.series[0].date)}</span>
            <span>peak: {peak} in a day</span>
            <span>{day(imf.latest)}</span>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Source:{" "}
            <a
              href="https://portwatch.imf.org"
              target="_blank"
              rel="noopener"
              className="underline hover:text-slate-300"
            >
              IMF PortWatch
            </a>
            , AIS-based estimates published with a delay.
          </p>
        </section>
      ) : null}

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-sky-700/40 bg-sky-500/[0.06] p-5">
        <div>
          <h2 className="font-semibold text-slate-100">Has a ship met a listed vessel?</h2>
          <p className="mt-1 max-w-xl text-sm text-slate-400">
            Check a name, IMO or MMSI against the four lists and its contacts at
            sea. Free, no account.
          </p>
        </div>
        <Link
          href="/sanctions-check"
          className="rounded bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
        >
          Check a ship →
        </Link>
      </section>

      <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">Tell us what you follow</h2>
        <p className="mb-3 mt-1 max-w-xl text-sm text-slate-400">
          Transits, tankers, listed ships: say what matters to you at {c.name}.
          We send you the figures we have, or tell you if we have none.
        </p>
        <AskForm source={`chokepoint-${c.slug}`} example={`Tanker transits at ${c.name}`} />
      </section>

      <nav className="flex flex-wrap gap-2" aria-label="Other chokepoints">
        {CHOKEPOINT_PAGES.filter((x) => x.slug !== c.slug).map((x) => (
          <Link
            key={x.slug}
            href={`/chokepoints/${x.slug}`}
            className="rounded border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs text-slate-300 hover:border-sky-600"
          >
            {x.name}
          </Link>
        ))}
      </nav>

      <p className="max-w-3xl text-xs leading-relaxed text-slate-500">
        Our counts are ships seen in the zone by terrestrial AIS, local traffic
        included. Coverage varies, so we do not compare one week with another. We
        describe what was observed, not why.
      </p>

      <footer className="border-t border-slate-800 pt-3">
        <Attributions compact />
      </footer>
    </main>
  );
}
