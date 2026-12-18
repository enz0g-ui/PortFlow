import type { Metadata } from "next";
import Link from "next/link";
import { Attributions } from "../components/Attributions";
import { Beacons } from "../components/Beacons";
import { AskForm } from "../components/AskForm";
import {
  changeText,
  getChanges,
  getSourceSummaries,
  listLabel,
  type ChangeView,
  type SanctionsChange,
} from "@/lib/sanctions-changes";

export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;
const VIEWS: Array<{ view: ChangeView; label: string }> = [
  { view: "added", label: "Added" },
  { view: "removed", label: "Removed" },
  { view: "changed", label: "Details changed" },
];

function readView(v: string | string[] | undefined): ChangeView {
  return v === "removed" || v === "changed" ? v : "added";
}

// Seule la vue des ajouts est indexable : elle ne nomme que des navires
// listés. Un navire retiré ne doit pas rester attaché à une page
// « sanctions » dans les moteurs.
export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const view = readView((await searchParams).view);
  return {
    title: "Sanctions list changes — vessels added and removed",
    description:
      "Vessels added to the OFAC, EU, UK and UN sanctions lists, with the date we saw each change and the other lists that name the ship. Removals too.",
    alternates: { canonical: "https://portflow.uk/sanctions-changes" },
    robots: view === "added" ? { index: true, follow: true } : { index: false, follow: true },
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

function ChangeRow({ c }: { c: SanctionsChange }) {
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.5fr)]">
      <div>
        <span className="font-medium text-slate-100">{c.shipName ?? "Name not given"}</span>
        <div className="text-xs text-slate-500">
          {c.imo ? (
            <Link
              href={`/brief/screen?q=${c.imo}`}
              prefetch={false}
              rel="nofollow"
              data-ev="land.sc_imo"
              className="text-sky-400 hover:text-sky-300"
            >
              IMO {c.imo}
            </Link>
          ) : (
            "no IMO in the list"
          )}
          {c.flag ? ` · ${c.flag}` : ""}
        </div>
      </div>
      <div className="text-slate-300">
        {c.kind === "changed" ? changeText(c) : listLabel(c.source)}
        {c.kind === "relisted" ? <span className="text-xs text-slate-500"> · back on the list</span> : null}
        {c.alsoOn.length > 0 ? (
          <div className="text-xs text-slate-500">also on: {c.alsoOn.map(listLabel).join(", ")}</div>
        ) : null}
      </div>
      <div className="text-xs text-slate-400">
        <span className="line-clamp-2">{c.regime ?? ""}</span>
        {c.kind === "added" && c.listedOn ? (
          <div className="text-slate-500">list date {day(c.listedOn)}</div>
        ) : null}
      </div>
    </div>
  );
}

export default async function SanctionsChangesPage({ searchParams }: { searchParams: Search }) {
  const view = readView((await searchParams).view);
  const sources = getSourceSummaries();
  const groups: Array<{ day: string; items: SanctionsChange[] }> = [];
  for (const c of getChanges(view)) {
    const d = day(c.at);
    const last = groups[groups.length - 1];
    if (last?.day === d) last.items.push(c);
    else groups.push({ day: d, items: [c] });
  }
  return (
    <main className="mx-auto flex w-full max-w-[1000px] flex-1 flex-col gap-8 p-6">
      <Beacons view="land.sc_view" li="land.sc_from_li" />
      <header className="flex items-center justify-between text-xs">
        <Link href="/" className="text-slate-400 hover:text-slate-200">
          ← Port Flow
        </Link>
        <Link href="/sanctions-check" className="text-slate-400 hover:text-slate-200">
          Check a ship
        </Link>
      </header>

      <section className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight">Sanctions list changes</h1>
        <p className="max-w-2xl text-base text-slate-300">
          Vessels added to and removed from the four lists we follow, dated by
          the day we saw the change.
        </p>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {sources.map((s) => (
          <div key={s.source} className="rounded-lg border border-slate-800 bg-slate-900/60 p-4">
            <div className="text-sm font-medium text-slate-100">{s.label}</div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
              {s.active.toLocaleString("en-GB")}
            </div>
            <div className="text-xs text-slate-400">vessels listed today</div>
            <div className="mt-2 text-xs text-slate-400">
              last 30 days: {s.added30d} added, {s.removed30d} removed
            </div>
            <div className="text-xs text-slate-500">
              {s.since ? `followed since ${day(s.since)}` : "not followed yet"}
            </div>
            <div className="text-xs text-slate-500">{s.lastFetch ? `last read ${day(s.lastFetch)}` : ""}</div>
          </div>
        ))}
      </section>

      <section>
        <nav className="flex flex-wrap gap-2 text-sm" aria-label="Type of change">
          {VIEWS.map((t) => (
            <Link
              key={t.view}
              href={t.view === "added" ? "/sanctions-changes" : `/sanctions-changes?view=${t.view}`}
              prefetch={false}
              aria-current={t.view === view ? "page" : undefined}
              className={`rounded border px-3 py-1.5 ${
                t.view === view
                  ? "border-sky-500 bg-sky-500/10 text-sky-200"
                  : "border-slate-800 text-slate-300 hover:border-sky-600"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        {groups.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">
            {view === "changed"
              ? "No change of name, flag or IMO number recorded yet. We started recording them in December 2026."
              : "No change recorded in the last 180 days."}
          </p>
        ) : (
          <div className="mt-4 space-y-5">
            {groups.map((g) => (
              <div key={g.day}>
                <h2 className="mb-2 text-sm font-semibold text-slate-200">
                  {g.day}
                  <span className="font-normal text-slate-500">
                    {" "}
                    · {g.items.length} {g.items.length > 1 ? "entries" : "entry"}
                  </span>
                </h2>
                <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-slate-900/60">
                  {g.items.map((c) => (
                    <ChangeRow key={c.id} c={c} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-sky-700/40 bg-sky-500/[0.06] p-5">
        <div>
          <h2 className="font-semibold text-slate-100">Know when a ship you follow is listed</h2>
          <p className="mt-1 max-w-xl text-sm text-slate-400">
            An alert by email, Slack or webhook when a ship on your watchlist is
            added to a list, removed, or renamed on it. From the Starter plan.
          </p>
        </div>
        <Link
          href="/pricing"
          data-ev="land.sc_plans"
          className="rounded bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
        >
          See plans →
        </Link>
      </section>

      <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">Tell us what you follow</h2>
        <p className="mb-3 mt-1 max-w-xl text-sm text-slate-400">
          A ship, a fleet, a sanctions list: we send you what we have on it, or
          tell you if we have nothing.
        </p>
        <div data-ev="land.sc_news" data-ev-on="submit" className="contents">
          <AskForm source="sanctions-changes" example="Tankers removed from the OFAC list" />
        </div>
      </section>

      <p className="max-w-3xl text-xs leading-relaxed text-slate-500">
        Built from the files each authority publishes. A date is the day we saw
        the change in our copy, which can be later than the decision; the list
        date is the authority&apos;s own, when it gives one. A ship that only
        changes its entry number is not counted. A removal means the entry left
        the list: we do not know why. For a decision, always check the official
        list. Not legal advice.
      </p>

      <footer className="border-t border-slate-800 pt-3">
        <Attributions compact />
      </footer>
    </main>
  );
}
