import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { DemoButton } from "./components/DemoButton";
import { LiveBenchmark } from "./components/LiveBenchmark";
import { GlobeBackdrop } from "./components/GlobeBackdrop";
import { DashboardCarousel } from "./components/DashboardCarousel";
import { NewsletterForm } from "./components/NewsletterForm";
import { TickerBar } from "./components/TickerBar";
import { ScreenBox } from "./brief/ScreenBox";
import { peekBrief } from "@/lib/brief";
import { screenExamples } from "@/lib/screen";
import { getFeaturedNetwork } from "@/lib/featured-network";
import { Network } from "./brief/Network";
import { Beacons } from "./components/Beacons";

// Problem-oriented title — captures intent searches ("tanker ETA prediction",
// "port congestion"), not just the brand name. Layout appends "· Port Flow".
export const metadata: Metadata = {
  title: "Vessel sanctions screening, ship-to-ship contacts & tanker ETA",
  description:
    "Screen any vessel or your whole fleet against OFAC, UK, UN and EU lists — and see which ships met a listed vessel at sea, from our own AIS receivers. Plus predicted ETAs and live congestion across 51 ports.",
  alternates: { canonical: "https://portflow.uk" },
};

const PERSONAS = [
  {
    tag: "P&I & compliance",
    pain: "A clean list check says nothing about who the ship met last week.",
    gain: "List screening (UKSL · OFAC · UN-SC · EU) plus contacts at sea, AIS gaps and identity mismatches — with the evidence, printable.",
  },
  {
    tag: "Charterers & brokers",
    pain: "You fix a ship in minutes; the due diligence shouldn't take a day or a five-figure seat.",
    gain: "Paste or import the fleet, get a verdict per ship, download the CSV, watch it for new contacts.",
  },
  {
    tag: "Commodity traders",
    pain: "Cargo timing drives your P&L, but crew-declared ETAs drift by hours.",
    gain: "Predicted ETAs and live congestion across 51 ports, with the crew's own ETA alongside.",
  },
];

const FEATURES: Array<[stat: string, tone: string, title: string, body: string]> = [
  ["ETA", "text-emerald-300", "Predicted ETA", "Our own arrival estimate next to the crew's, refreshed as the ship moves."],
  ["51 · 13","text-sky-500", "Ports & chokepoints, live", "Real-time AIS coverage across the world's tanker hubs and the straits that matter."],
  ["×4", "text-sky-500", "Multi-regime sanctions screening", "UKSL, OFAC, UN-SC and EU in one pass, with an audit trail."],
  ["⌖", "text-amber-300", "Chokepoint transit alerts", "Hormuz, Suez, Bosphorus, Malacca — transit counts, dwell time and deviations."],
  ["⬤", "text-rose-300", "Dark-event / AIS-gap detection", "In-house detection of vessels going dark in contested waters — behavioural, not speculative."],
  ["{ }", "text-sky-500", "Watchlist, alerts & API", "Slack · Telegram · Email · Webhook alerts, plus a JSON API and CSV export."],
];

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Logged-in users and active demo sessions skip the marketing page and go
  // straight to the product — UNLESS they explicitly ask to view the landing
  // (?home, used by the "Home" link inside the dashboard). The local dev
  // fallback (id "dev", Clerk disabled) is never redirected.
  const sp = await searchParams;
  const wantsHome = sp.home !== undefined;
  const user = await getCurrentUser();
  if (user && user.id !== "dev" && !wantsHome) {
    redirect("/app");
  }
  const cached = peekBrief("30d");
  const examples = cached ? screenExamples(cached.events.filter((e) => e.kind === "sts")) : [];
  const featured = getFeaturedNetwork();

  return (
    <main className="flex-1 bg-slate-950 text-slate-100">
      <Beacons view="land.view" />
      {/* Nav */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 py-3">
          {/* « intelligence » en toutes lettres, sur deux lignes — « intel »
              évoquait la marque Intel (retour user 14/07). */}
          <Link href="/" className="flex items-center gap-2.5">
            <span className="text-[17px] font-bold tracking-[-0.02em] text-slate-100">
              PORT FLOW
            </span>
            <span className="hidden flex-col font-mono text-[8px] font-medium uppercase leading-[1.35] tracking-[0.14em] text-sky-500 sm:flex">
              <span>tanker</span>
              <span>intelligence</span>
            </span>
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            <Link href="/methodology" className="hidden rounded px-3 py-1.5 text-slate-300 hover:text-white lg:inline">
              Methodology
            </Link>
            <Link href="/precision" className="hidden rounded px-3 py-1.5 text-slate-300 hover:text-white sm:inline">
              Benchmark
            </Link>
            <Link href="/about" className="hidden rounded px-3 py-1.5 text-slate-300 hover:text-white lg:inline">
              Who&nbsp;we&nbsp;are
            </Link>
            <Link href="/ports" className="hidden rounded px-3 py-1.5 text-slate-300 hover:text-white sm:inline">
              Ports
            </Link>
            <Link href="/news" className="hidden rounded px-3 py-1.5 text-slate-300 hover:text-white sm:inline">
              News
            </Link>
            <Link href="/guide" className="hidden rounded px-3 py-1.5 text-slate-300 hover:text-white lg:inline">
              Guide
            </Link>
            <Link href="/pricing" className="rounded px-3 py-1.5 text-slate-300 hover:text-white">
              Pricing
            </Link>
            <Link
              href="/app"
              className="rounded bg-sky-500 px-4 py-2 text-sm font-semibold text-[#06121d] hover:bg-sky-400"
            >
              Open dashboard
            </Link>
          </nav>
        </div>
      </header>

      {/* Live ticker — real counts, not decoration */}
      <TickerBar />

      {/* Hero split — pitch + live benchmark card, sur fond globe atténué */}
      <div className="relative overflow-hidden">
        {/* Globe décoratif : positionné à droite, atténué, non interactif.
            Deux voiles en dégradé le font disparaître côté texte (lisibilité)
            et sous le hero suivant. */}
        <GlobeBackdrop className="absolute inset-0 z-0 opacity-[0.6]" />
        <div className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-r from-slate-950 via-slate-950/70 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-32 bg-gradient-to-t from-slate-950 to-transparent" />
        <section className="relative z-[1] mx-auto grid max-w-6xl items-center gap-12 px-6 pb-16 pt-16 lg:grid-cols-[1fr_420px] sm:pt-20">
        <div>
          <div className="mb-5 inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-sky-500">
            <span className="h-1.5 w-1.5 animate-[pf-pulse_2s_infinite] rounded-full bg-emerald-300" />
            OFAC · UK · UN · EU lists, refreshed daily · our own AIS receivers
          </div>
          <h1 className="max-w-2xl text-4xl font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[52px]">
            Is your fleet <span className="text-rose-300">exposed</span>?
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-400">
            Sanctions lists tell you who is listed. We also show{" "}
            <span className="text-slate-200">who met a listed ship at sea</span>, who went dark, and who
            broadcasts a different name than the one on the list — with the evidence.
          </p>
          <div className="mt-7 max-w-2xl rounded-lg border border-slate-700/80 bg-slate-950/80 p-4 backdrop-blur">
            <div data-ev="land.screen" data-ev-on="submit" className="contents">
              <ScreenBox examples={examples} />
            </div>
          </div>
          <p className="mt-4 font-mono text-[11.5px] text-slate-600">
            <Link href="/brief" data-ev="land.brief" className="text-sky-500 hover:text-sky-300">
              today&apos;s compliance briefing →
            </Link>{" "}
            ·{" "}
            <Link href="/methodology" className="hover:text-slate-400">
              open methodology
            </Link>{" "}
            ·{" "}
            <Link href="/about" className="hover:text-slate-400">
              documented limits
            </Link>{" "}
            · no account needed
          </p>
        </div>
        <aside className="rounded-lg border border-slate-800 bg-slate-950/80 p-5 text-sm backdrop-blur">
          <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-sky-500">
            What each check returns
          </div>
          <ul className="mt-3 space-y-2.5 text-slate-300">
            <li><span className="text-rose-300">●</span> Listing on OFAC, UK, UN or EU lists, by IMO then MMSI</li>
            <li><span className="text-amber-300">●</span> Contacts at sea with listed ships — probable transfers apart from routine</li>
            <li><span className="text-amber-300">●</span> AIS gaps underway, loitering, strait transits</li>
            <li><span className="text-amber-300">●</span> Identity checks: name, flag and transponder mismatches</li>
            <li><span className="text-sky-400">●</span> Evidence page, printable report, CSV export</li>
          </ul>
          <div className="mt-5 border-t border-slate-800 pt-4 font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">
            Where we see best
          </div>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
            Baltic &amp; Gulf of Finland (Russian oil terminals), North Sea &amp; ARA, and 13 chokepoints from
            Hormuz to Malacca. Outside these areas we say so — the absence of a signal is not a clean bill.
          </p>
        </aside>
        </section>
      </div>

      {/* Aperçu cliquable d'une vraie toile de relations (la plus fournie des
          90 derniers jours). Landing indexée : navires non listés anonymisés
          (type · pavillon), seuls les listés sont nommés. */}
      {featured ? (
        <section className="border-t border-slate-800" data-ev-view="land.web_view" data-ev-m={featured.centerMmsi}>
          <div className="mx-auto max-w-6xl px-6 py-16">
            <div className="mb-3 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-sky-500">
              Live from our AIS · last {featured.days} days
            </div>
            <div className="mb-8 grid gap-6 lg:grid-cols-[1fr_340px] lg:items-end">
              <h2 className="max-w-3xl text-2xl font-semibold tracking-[-0.02em] sm:text-[32px] sm:leading-[1.15]">
                {featured.centerListed ? (
                  <>
                    <span className="text-rose-300">{featured.centerLabel}</span>, a listed ship:{" "}
                  </>
                ) : (
                  "One ship, "
                )}
                {featured.shipsMet} ships met at sea.
                <span className="block text-slate-400">
                  {featured.secondRing > 0
                    ? `And ${featured.secondRing} more one step further.`
                    : "Each one with its evidence."}
                </span>
              </h2>
              <p className="text-[13.5px] leading-relaxed text-slate-400">
                A list check stops at the first name. Exposure travels through ships that sat
                alongside each other, then met others.
                {featured.transfers > 0
                  ? ` ${featured.transfers} of these links look like cargo transfers.`
                  : ""}{" "}
                Ships not on a sanctions list are shown by type and flag only.
              </p>
            </div>
            <Link
              href={`/brief/vessel/${featured.centerMmsi}?src=lw#connections`}
              data-ev="land.web_click"
              data-ev-m={featured.centerMmsi}
              className="group relative block rounded-md outline-offset-4 transition-[box-shadow] hover:shadow-[0_0_0_1px_rgba(56,189,248,0.45),0_20px_60px_-20px_rgba(56,189,248,0.35)]"
              aria-label="Open the full record and its relationship web"
            >
              <Network net={featured.net} preview />
              <span className="pointer-events-none absolute right-4 top-4 rounded-md border border-sky-500/50 bg-slate-950/85 px-3 py-1.5 text-[12.5px] font-semibold text-sky-200 opacity-90 backdrop-blur transition-opacity group-hover:opacity-100 group-hover:border-sky-400">
                Open the full record →
              </span>
            </Link>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href="/sanctions-check"
                data-ev="land.web_cta"
                className="rounded bg-sky-500 px-5 py-2.5 text-center text-sm font-semibold text-[#06121d] hover:bg-sky-400"
              >
                Map your own ships
              </Link>
              <span className="font-mono text-[11px] text-slate-600 sm:ml-auto">
                Real data, refreshed every 30 minutes · named only when listed
              </span>
            </div>
          </div>
        </section>
      ) : null}

      {/* ETA : la deuxième promesse, avec sa preuve mesurée */}
      <section className="border-t border-slate-800">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 lg:grid-cols-[1fr_420px]">
        <div>
          <div className="mb-5 inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-sky-500">
            Real-time AIS · 51 ports · 13 chokepoints
          </div>
          <h2 className="max-w-2xl text-3xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[40px]">
            Crew-declared ETAs drift by{" "}
            <span className="text-rose-300">hours</span>.
            <span className="block">
              We compute <span className="text-emerald-300">our own</span>.
            </span>
          </h2>
          <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-400">
            Predicted ETAs, live congestion and chokepoint alerts, on one desk.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div data-ev="land.demo" className="[&>button]:!bg-sky-500 [&>button]:!text-[#06121d] [&>button]:px-6 [&>button]:py-3 [&>button]:text-base [&>button]:font-semibold hover:[&>button]:!bg-sky-400">
              <DemoButton />
            </div>
            <Link
              href="/demurrage-calculator"
              className="rounded border border-slate-700 px-6 py-3 text-center text-base font-medium text-slate-100 hover:border-sky-500"
            >
              Demurrage calculator — free
            </Link>
          </div>
        </div>
        <LiveBenchmark />
        </div>
      </section>

      {/* Audiences */}
      <section className="border-t border-slate-800">
        <div className="mx-auto grid max-w-6xl md:grid-cols-3">
          {PERSONAS.map((p, i) => (
            <div
              key={p.tag}
              className={`flex flex-col px-8 py-8 ${i < 2 ? "md:border-r md:border-slate-800" : ""} ${i > 0 ? "border-t border-slate-800 md:border-t-0" : ""}`}
            >
              <div className="mb-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-sky-500">
                {p.tag}
              </div>
              <p className="mb-2 text-[15px] font-medium text-slate-100">{p.pain}</p>
              <p className="mt-auto text-[13px] leading-relaxed text-slate-400">{p.gain}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Dashboard en action — carrousel de captures (lien vers /app) */}
      <section className="border-t border-slate-800 bg-slate-900/40">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <div className="mb-3 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-sky-500">
            The command deck, live
          </div>
          <h2 className="mb-8 text-2xl font-semibold text-slate-100 sm:text-3xl">
            One screen from globe to berth
          </h2>
          <DashboardCarousel />
        </div>
      </section>

      {/* Features */}
      <section className="border-t border-slate-800">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <div className="mb-3 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-sky-500">
            One screen, the whole tanker view
          </div>
          <h2 className="mb-9 text-2xl font-semibold tracking-[-0.02em] sm:text-[32px]">
            Six building blocks
          </h2>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([stat, tone, title, body]) => (
              <div
                key={title}
                className="rounded-md border border-slate-800 bg-slate-900 px-6 py-5"
              >
                <div className={`mb-2.5 font-mono text-[26px] font-semibold ${tone}`}>
                  {stat}
                </div>
                <h3 className="mb-1.5 text-sm font-semibold text-slate-100">{title}</h3>
                <p className="text-[12.5px] leading-relaxed text-slate-400">{body}</p>
              </div>
            ))}
          </div>
          <p className="mt-8 text-center text-sm text-slate-500">
            Transparent by design —{" "}
            <Link href="/methodology" className="text-sky-400 hover:text-sky-300">
              read the methodology
            </Link>{" "}
            and{" "}
            <Link href="/sources" className="text-sky-400 hover:text-sky-300">
              the data sources
            </Link>
            , limits included.
          </p>
        </div>
      </section>

      {/* Pricing teaser */}
      <section className="border-t border-slate-800 bg-slate-900/40">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="mb-2 text-2xl font-semibold tracking-[-0.02em] sm:text-[32px]">
            Pricing that undercuts the incumbents
          </h2>
          <p className="mb-8 max-w-2xl text-sm text-slate-400">
            A full Kpler or Lloyd&apos;s List seat runs into tens of thousands a
            year. Port Flow starts free, scales with you, and cancels anytime.
          </p>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Free", "€0", "", "Read-only across all 51 ports & 13 chokepoints."],
              ["Starter", "€97", "/mo", "Watchlist, alerts and a single seat for one desk."],
              ["Professional", "€149", "/mo", "Sanctions screening, 60-day history, CSV export, API."],
              ["Pro+", "€374", "/mo", "Dark-fleet detection, delay attribution, priority support."],
            ].map(([name, price, suffix, body]) => {
              const popular = name === "Professional";
              return (
                <div
                  key={name}
                  className={`relative flex flex-col rounded-md border p-6 ${
                    popular
                      ? "border-sky-500 bg-sky-500/5"
                      : "border-slate-800"
                  }`}
                >
                  {popular ? (
                    <div className="absolute -top-2.5 left-5 rounded bg-sky-500 px-2 py-0.5 font-mono text-[9.5px] font-semibold tracking-[0.08em] text-[#06121d]">
                      POPULAR
                    </div>
                  ) : null}
                  <div className={`text-[13px] font-semibold ${popular ? "text-sky-500" : "text-slate-300"}`}>
                    {name}
                  </div>
                  <div className="mt-2 font-mono text-3xl font-semibold text-slate-100">
                    {price}
                    {suffix ? (
                      <span className="text-[13px] text-slate-500">{suffix}</span>
                    ) : null}
                  </div>
                  <p className="mt-3 text-[12.5px] leading-relaxed text-slate-400">{body}</p>
                </div>
              );
            })}
          </div>
          <div className="mt-8">
            <Link
              href="/pricing"
              className="inline-block rounded bg-sky-500 px-6 py-3 text-base font-semibold text-[#06121d] hover:bg-sky-400"
            >
              See full pricing &amp; features →
            </Link>
            <p className="mt-3 font-mono text-[11px] text-slate-600">
              annual billing shown · monthly available · VAT not applicable (art. 293 B CGI)
            </p>
          </div>
        </div>
      </section>

      {/* Weekly brief + final CTA — split panel */}
      <section className="border-t border-slate-800">
        <div className="mx-auto grid max-w-6xl lg:grid-cols-2">
          <div className="px-6 py-11 lg:border-r lg:border-slate-800 lg:px-10">
            <h2 className="mb-1.5 text-lg font-semibold text-slate-100">
              The weekly data brief
            </h2>
            <p className="mb-4 max-w-md text-[13px] leading-relaxed text-slate-400">
              Congestion anomalies, chokepoint moves, precision updates — one
              email a week, numbers first. The same briefs published on{" "}
              <Link href="/news" className="underline hover:text-slate-200">
                /news
              </Link>
              .
            </p>
            <div className="max-w-md">
              <NewsletterForm source="landing" />
            </div>
          </div>
          <div className="flex flex-col justify-center border-t border-slate-800 px-6 py-11 lg:border-t-0 lg:px-10">
            <h2 className="mb-1.5 text-[22px] font-semibold text-slate-100">
              A live tanker desk, one click away
            </h2>
            <p className="mb-5 text-[13px] text-slate-400">
              No signup, no card. A 15-minute Professional-tier session,
              instantly.
            </p>
            <div data-ev="land.demo" className="[&>button]:!bg-sky-500 [&>button]:!text-[#06121d] [&>button]:px-6 [&>button]:py-3 [&>button]:text-base [&>button]:font-semibold hover:[&>button]:!bg-sky-400 self-start">
              <DemoButton />
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800 bg-slate-950">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-10 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="font-semibold text-slate-300">Port Flow</span> — a product of
            OCTOPODUS · Laurent Guglielmetti EI · SIREN 491 489 654 · VAT not
            applicable (art. 293 B CGI)
          </div>
          <nav className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/app" className="hover:text-slate-200">Dashboard</Link>
            <Link href="/about" className="hover:text-slate-200">About</Link>
            <Link href="/news" className="hover:text-slate-200">News</Link>
            <Link href="/methodology" className="hover:text-slate-200">Methodology</Link>
            <Link href="/precision" className="hover:text-slate-200">Benchmark</Link>
            <Link href="/precision#receipts" className="hover:text-slate-200">Receipts</Link>
            <Link href="/sanctions-check" className="hover:text-slate-200">Sanctions check</Link>
            <Link href="/sanctions-changes" className="hover:text-slate-200">List changes</Link>
            <Link href="/ports" className="hover:text-slate-200">Ports</Link>
            <Link href="/chokepoints" className="hover:text-slate-200">Chokepoints</Link>
            <Link href="/demurrage-calculator" className="hover:text-slate-200">Demurrage calc</Link>
            <Link href="/security" className="hover:text-slate-200">Security</Link>
            <Link href="/guide" className="hover:text-slate-200">Guide</Link>
            <Link href="/sources" className="hover:text-slate-200">Sources</Link>
            <Link href="/pricing" className="hover:text-slate-200">Pricing</Link>
            <Link href="/legal" className="hover:text-slate-200">Legal</Link>
          </nav>
        </div>
      </footer>
    </main>
  );
}
