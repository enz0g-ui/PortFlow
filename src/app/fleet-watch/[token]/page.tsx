import type { Metadata } from "next";
import Link from "next/link";
import { emailState, getWatch, isActive, WATCH_DAYS, watchShips } from "@/lib/fleet-watch";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Fleet monitoring",
  robots: { index: false, follow: false },
  // Le jeton est dans l'adresse : ne pas le transmettre aux sites suivants.
  referrer: "no-referrer",
};

const day = (ts: number | null) =>
  ts
    ? new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    : "";

const BTN = "rounded-md bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400";
const BTN2 = "rounded-md border border-slate-600 px-4 py-2 text-sm font-medium text-slate-200 hover:border-slate-400";

function Act({ token, a, label, className }: { token: string; a: string; label: string; className: string }) {
  return (
    <form method="post" action={`/api/fleet-watch/${token}?a=${a}`}>
      <button type="submit" className={className}>
        {label}
      </button>
    </form>
  );
}

export default async function FleetWatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { token } = await params;
  const s = (await searchParams).s;
  const w = getWatch(token);
  const ships = w ? watchShips(w.id) : [];
  const n = ships.length;
  const shipsText = n === 1 ? "this ship" : `these ${n} ships`;
  const active = w ? isActive(w) : false;
  const used = w && w.confirmed_at == null ? emailState(w.email).state === "used" : false;

  let title: string;
  let body: string;
  if (!w) {
    title = s === "deleted" ? "Your data is erased" : "This link is no longer valid";
    body =
      s === "deleted"
        ? "We no longer hold your address or your list of ships. No more emails will be sent."
        : "The monitoring was erased, or the link was cut short by your email program.";
  } else if (active) {
    title = `Monitoring on until ${day(w.expires_at)}`;
    body = `We email you if ${n === 1 ? "this ship" : `one of ${shipsText}`} is added to or removed from a sanctions list, or meets a listed ship at sea in the areas we monitor. No news means we saw nothing, not that nothing happened: AIS coverage has gaps.`;
  } else if (w.confirmed_at != null) {
    title = "Monitoring stopped";
    body = `It ran from ${day(w.confirmed_at)} to ${day(w.ended_at ?? w.expires_at)}. No more emails will be sent.`;
  } else if (w.ended_at != null) {
    title = "Monitoring cancelled";
    body = "It never started, and no more emails will be sent.";
  } else if (used) {
    title = "Your free monitoring has already been used";
    body = `This address has already had its ${WATCH_DAYS} days. To keep watching ${shipsText}, see the plans or write to contact@portflow.uk.`;
  } else {
    title = `Watch ${shipsText} for ${WATCH_DAYS} days`;
    body =
      `We email you if ${n === 1 ? "it" : "one of them"} is added to or removed from a sanctions list, or meets a listed ship at sea in the areas we monitor. Free, no card. It stops by itself.`;
  }

  return (
    <main className="min-h-screen bg-[#070b12] px-4 pb-24 pt-10 text-slate-200 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="text-sm text-slate-400 hover:text-slate-200">
          ← Port Flow
        </Link>
        <h1 className="mt-6 text-2xl font-semibold text-slate-50">{title}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-slate-300">{body}</p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {w && !active && w.confirmed_at == null && w.ended_at == null && !used ? (
            <Act token={token} a="start" label="Start the monitoring" className={BTN} />
          ) : null}
          {!active && (used || w?.confirmed_at != null) ? (
            <Link href="/pricing" className={BTN}>
              See plans →
            </Link>
          ) : null}
          {!w ? (
            <Link href="/sanctions-check" className={BTN}>
              Check ships →
            </Link>
          ) : null}
          {active ? <Act token={token} a="stop" label="Stop the monitoring" className={BTN2} /> : null}
          {w ? <Act token={token} a="delete" label="Erase my address and this list" className={BTN2} /> : null}
        </div>

        {n > 0 ? (
          <ul className="mt-8 divide-y divide-slate-800 rounded-md border border-slate-800 text-sm">
            {ships.map((x, i) => (
              <li key={i} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
                {x.mmsi ? (
                  <Link href={`/brief/vessel/${x.mmsi}`} prefetch={false} className="text-sky-400 hover:text-sky-300">
                    {x.name ?? "Unidentified vessel"}
                  </Link>
                ) : (
                  <span>{x.name ?? "Name unknown"}</span>
                )}
                <span className="font-mono text-xs text-slate-400">{x.imo ? `IMO ${x.imo}` : `MMSI ${x.mmsi}`}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </main>
  );
}
