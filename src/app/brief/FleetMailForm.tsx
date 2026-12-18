"use client";

import Link from "next/link";
import { useState } from "react";
import { track } from "./track";

// Sans compte : le CSV part par e-mail, avec 30 jours de surveillance
// gratuite à confirmer depuis le message.
export function FleetMailForm({ q, ships }: { q: string; ships: number }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  const what = ships === 1 ? "this ship" : `these ${ships} ships`;
  const which = ships === 1 ? "it" : "one of them";

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState("busy");
    setError("");
    try {
      const r = await fetch("/api/fleet-watch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          q,
          email: f.get("email"),
          website: f.get("website"),
          noContact: f.get("nocontact") === "on",
        }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(j.error ?? "Something went wrong. Please try again.");
      track("land.scr_mail");
      setState("done");
    } catch (err) {
      setError((err as Error).message);
      setState("idle");
    }
  };

  return (
    <section id="by-email" className="mt-6 scroll-mt-6 rounded-md border border-sky-800/60 bg-sky-950/40 p-5">
      {state === "done" ? (
        <div role="status">
          <h2 className="text-lg font-semibold text-slate-50">Sent. Check your inbox.</h2>
          <p className="mt-1 text-sm text-slate-300">
            The CSV is attached. To have {what} watched, press the button in that email.
          </p>
        </div>
      ) : (
        <>
          <h2 className="text-lg font-semibold text-slate-50">
            Get this check as a CSV, and have {what} watched for 30 days
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-300">
            We email you if {which} is added to or removed from a sanctions list, or meets a listed ship at sea in the
            areas we monitor. Free, no card. It starts only when you confirm, and stops by itself.
          </p>
          <form onSubmit={submit} className="mt-4 max-w-xl">
            <label htmlFor="fw-email" className="block text-sm text-slate-200">
              Work email
            </label>
            <div className="mt-1 flex flex-col gap-2 sm:flex-row">
              <input
                id="fw-email"
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
                aria-describedby={error ? "fw-error" : undefined}
                className="min-w-0 flex-1 rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
              <button
                type="submit"
                disabled={state === "busy"}
                className="rounded-md bg-sky-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
              >
                {state === "busy" ? "Sending…" : "Email me the CSV"}
              </button>
            </div>
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
              <label>
                Website <input name="website" type="text" tabIndex={-1} autoComplete="off" />
              </label>
            </div>
            {error ? (
              <p id="fw-error" role="alert" className="mt-2 text-sm text-rose-300">
                {error}
              </p>
            ) : null}
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              Laurent, who runs Port Flow, may write to you about this check.{" "}
              <Link href="/legal" className="underline hover:text-slate-200">
                Privacy
              </Link>
            </p>
            <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" name="nocontact" className="h-4 w-4 accent-sky-500" />
              Only send the CSV and the alerts, nothing else
            </label>
          </form>
        </>
      )}
    </section>
  );
}
