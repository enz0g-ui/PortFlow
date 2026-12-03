import Link from "next/link";
import { recentClosedVoyagesAllPorts } from "@/lib/db";
import { PORTS_BY_ID } from "@/lib/ports";
import { VesselHover } from "../components/VesselHover";

// Reçus de prédiction (ancienne page /receipts, fusionnée ici le 03/12/2026) :
// chaque ligne est une prédiction enregistrée AVANT l'arrivée du navire
// (predicted_at < arrived_ts, imposé en SQL), puis comparée à l'arrivée réelle.

const WINDOW_DAYS = 30;
const LIMIT = 100;

function fmtH(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined) return "—";
  return `${v.toFixed(digits)} h`;
}

function fmtTs(ts?: number | null): string {
  if (!ts) return "—";
  return (
    new Date(ts).toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }) + " UTC"
  );
}

function errTone(err: number | null | undefined): string {
  if (err === null || err === undefined) return "text-slate-500";
  const a = Math.abs(err);
  if (a < 1) return "text-emerald-300";
  if (a < 3) return "text-amber-300";
  return "text-rose-300";
}

function windowStart(): number {
  return Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000;
}

export function Receipts() {
  const since = windowStart();
  const rows = recentClosedVoyagesAllPorts(since, LIMIT);

  const leads = rows
    .map((v) => ((v.arrived_ts ?? 0) - (v.predicted_at ?? 0)) / 3_600_000)
    .sort((a, b) => a - b);
  const medLeadH = leads.length > 0 ? leads[leads.length >> 1] : null;

  return (
    <>
      <section className="space-y-4">
        <h2 id="receipts" className="scroll-mt-6 text-2xl font-bold tracking-tight">
          Prediction receipts
        </h2>
        <p className="max-w-2xl text-base text-slate-300">
          Every ETA we publish is timestamped <em>before</em> the vessel
          arrives, then scored against the actual arrival; a receipt only
          enters this log if its timestamp precedes the arrival, enforced in
          the query. The{" "}
          {LIMIT} most recent arrivals, hits and misses alike. Most of these
          predictions were refreshed until shortly before arrival: they show
          the log, not how accurate we are a day ahead.
        </p>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-5 py-4">
          <div className="text-xs uppercase tracking-wider text-slate-500">
            Receipts settled
          </div>
          <div className="text-3xl font-semibold tabular-nums text-slate-100">
            {rows.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            closed voyages with a pre-arrival prediction
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-5 py-4">
          <div className="text-xs uppercase tracking-wider text-slate-500">
            Median lead time
          </div>
          <div className="text-3xl font-semibold tabular-nums text-slate-100">
            {fmtH(medLeadH, 1)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            between the last locked prediction and arrival
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            The ledger
          </h2>
          <span className="text-xs text-slate-500">
            error = ETA minus actual arrival (hours)
          </span>
        </div>
        {rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-500">
                <tr className="text-left">
                  <th className="py-1 pr-3 font-normal">Port</th>
                  <th className="py-1 pr-3 font-normal">MMSI</th>
                  <th className="py-1 pr-3 font-normal">Prediction locked</th>
                  <th className="py-1 pr-3 font-normal">Arrived</th>
                  <th className="py-1 pr-3 text-right font-normal">Our error</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((v) => {
                  const port = PORTS_BY_ID[v.port];
                  const ourErr =
                    ((v.predicted_eta ?? 0) - (v.arrived_ts ?? 0)) / 3_600_000;
                  return (
                    <tr key={v.voyage_id} className="border-t border-slate-800">
                      <td className="py-1.5 pr-3 text-slate-300">
                        <Link
                          href={`/ports/${v.port}`}
                          className="hover:text-sky-300"
                        >
                          {port?.flag ? `${port.flag} ` : ""}
                          {port?.name ?? v.port}
                        </Link>
                      </td>
                      <td className="py-1.5 pr-3 tabular-nums text-slate-400">
                        <VesselHover mmsi={v.mmsi} className="hover:text-sky-300 hover:underline">
                          {v.mmsi}
                        </VesselHover>
                      </td>
                      <td className="py-1.5 pr-3 tabular-nums text-slate-400">
                        {fmtTs(v.predicted_at)}
                      </td>
                      <td className="py-1.5 pr-3 tabular-nums text-slate-400">
                        {fmtTs(v.arrived_ts)}
                      </td>
                      <td
                        className={`py-1.5 pr-3 text-right tabular-nums ${errTone(ourErr)}`}
                      >
                        {fmtH(ourErr)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            No settled receipts in this window yet — the ledger fills as
            voyages close.
          </p>
        )}
      </section>

    </>
  );
}
