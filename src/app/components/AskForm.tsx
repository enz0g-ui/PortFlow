"use client";

import Link from "next/link";
import { useId, useState } from "react";

/**
 * « Tell us what you follow » : le visiteur dit ce qu'il suit et laisse son
 * e-mail, une personne lui répond. `source` indique la page d'origine.
 */
export function AskForm({ source, example }: { source: string; example: string }) {
  const id = useId();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") ?? "").trim();
    setState("busy");
    setError("");
    try {
      const r = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ source, email, topic: f.get("topic"), website: f.get("website") }),
      });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!r.ok || !j.ok) throw new Error(j.error ?? "Something went wrong. Please try again.");
      setSentTo(email);
      setState("done");
    } catch (err) {
      setError((err as Error).message);
      setState("idle");
    }
  };

  if (state === "done") {
    return (
      <p role="status" className="text-sm leading-relaxed text-emerald-300">
        Received. We will write to you at <span className="break-all">{sentTo}</span>.
      </p>
    );
  }

  const field =
    "w-full min-w-0 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500";
  return (
    <form onSubmit={submit} className="max-w-xl">
      <label htmlFor={`${id}-topic`} className="block text-sm text-slate-300">
        What do you follow?
      </label>
      <input
        id={`${id}-topic`}
        name="topic"
        type="text"
        maxLength={300}
        placeholder={example}
        autoComplete="off"
        className={`mt-1 ${field}`}
      />
      <label htmlFor={`${id}-email`} className="mt-3 block text-sm text-slate-300">
        Work email
      </label>
      <div className="mt-1 flex flex-col gap-2 sm:flex-row">
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          aria-describedby={error ? `${id}-error` : undefined}
          className={`flex-1 ${field}`}
        />
        <button
          type="submit"
          disabled={state === "busy"}
          className="shrink-0 rounded bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
        >
          {state === "busy" ? "Sending…" : "Ask for the figures"}
        </button>
      </div>
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-rose-300">
          {error}
        </p>
      ) : null}
      <p className="mt-2 text-xs leading-relaxed text-slate-400">
        Laurent, who runs Port Flow, answers by email. Your address is used only for that.{" "}
        <Link href="/legal" className="underline hover:text-slate-200">
          Privacy
        </Link>
      </p>
    </form>
  );
}
