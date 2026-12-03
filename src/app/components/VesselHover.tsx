"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { VesselPreview } from "@/lib/preview";

/**
 * Nom de navire « vivant » : lien vers sa fiche et, au survol (ou au focus
 * clavier), une carte d'aperçu avec deux actions — ouvrir la fiche, voir le
 * navire en direct sur la carte. Au toucher, le premier appui ouvre la carte
 * en bas d'écran au lieu de naviguer.
 *
 * Un seul appel par navire et par visite (cache module), rien n'est chargé
 * tant qu'on ne survole pas.
 */

const OPEN_DELAY = 350;
const CLOSE_DELAY = 180;
const CARD_W = 300;
const memo = new Map<number, Promise<VesselPreview | null>>();

function load(mmsi: number): Promise<VesselPreview | null> {
  let p = memo.get(mmsi);
  if (!p) {
    p = fetch(`/api/preview/vessel/${mmsi}`)
      .then((r) => (r.ok ? (r.json() as Promise<VesselPreview>) : null))
      .catch(() => null);
    memo.set(mmsi, p);
    void p.then((v) => {
      if (!v) memo.delete(mmsi);
    });
  }
  return p;
}

const VERDICT: Record<VesselPreview["exposure"], { label: string; cls: string; edge: string }> = {
  listed: { label: "Sanctioned", cls: "bg-red-500/15 text-red-200 ring-red-500/40", edge: "border-t-red-500/70" },
  exposed: { label: "Exposed", cls: "bg-amber-400/15 text-amber-100 ring-amber-400/40", edge: "border-t-amber-400/70" },
  clear: { label: "No alert", cls: "bg-emerald-500/10 text-emerald-200 ring-emerald-600/40", edge: "border-t-emerald-500/50" },
  service: { label: "Service craft", cls: "bg-slate-700/50 text-slate-200 ring-slate-600", edge: "border-t-slate-600" },
  unassessed: { label: "Not assessed", cls: "bg-slate-700/50 text-slate-200 ring-slate-600", edge: "border-t-slate-600" },
};

const LIST: Record<string, string> = { ofac: "OFAC", uksl: "UK", un_sc: "UN", eu_vessels: "EU", eu: "EU" };

function ago(ts: number): string {
  const m = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function liveHref(mmsi: number, at?: { lat?: number | null; lon?: number | null } | null): string {
  const q = new URLSearchParams({ mmsi: String(mmsi), open: "1" });
  if (at?.lat != null && at?.lon != null) {
    q.set("lat", at.lat.toFixed(4));
    q.set("lon", at.lon.toFixed(4));
  }
  return `/app?${q}`;
}

function Card({
  mmsi,
  data,
  failed,
  showLive,
  onLive,
}: {
  mmsi: number;
  data: VesselPreview | null;
  failed: boolean;
  showLive: boolean;
  onLive?: () => void;
}) {
  const v = data ? VERDICT[data.exposure] : null;
  const btn =
    "flex-1 rounded-md px-2.5 py-1.5 text-center text-xs font-medium transition-colors";
  return (
    <div
      className={`overflow-hidden rounded-lg border border-slate-700/90 border-t-2 bg-slate-950/95 text-left shadow-2xl shadow-black/60 backdrop-blur ${v?.edge ?? "border-t-slate-700"}`}
    >
      <div className="space-y-2.5 p-3">
        {data ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-slate-50">
                  {data.name ?? "Unidentified vessel"}
                </div>
                <div className="truncate font-mono text-[10.5px] text-slate-500">
                  {data.imo ? `IMO ${data.imo} · ` : ""}MMSI {data.mmsi}
                  {data.flag ? ` · ${data.flag}` : ""}
                </div>
              </div>
              <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-medium ring-1 ring-inset ${v!.cls}`}>
                {v!.label}
                {data.lists.length ? ` · ${data.lists.map((l) => LIST[l] ?? l.toUpperCase()).join("/")}` : ""}
              </span>
            </div>
            {data.exposure === "exposed" ? (
              <p className="text-[11.5px] leading-snug text-amber-100/90">
                Met {data.listedContacts} listed ship{data.listedContacts > 1 ? "s" : ""} at sea.
              </p>
            ) : null}
            <dl className="grid grid-cols-3 gap-2 border-t border-slate-800 pt-2.5 text-[11px]">
              <div className="col-span-3 flex items-baseline justify-between gap-2">
                <dt className="text-slate-500">Last seen</dt>
                <dd className="truncate text-right text-slate-200">
                  {data.lastSeen ? `${data.lastSeen.place} · ${ago(data.lastSeen.ts)}` : "not recently"}
                </dd>
              </div>
              {(
                [
                  ["Contacts", data.last30.contacts],
                  ["Transfers", data.last30.transfers],
                  ["AIS gaps", data.last30.dark],
                ] as const
              ).map(([k, n]) => (
                <div key={k} className="rounded bg-slate-900/80 px-2 py-1.5">
                  <dd className={`font-mono text-base tabular-nums ${n ? "text-slate-50" : "text-slate-500"}`}>{n}</dd>
                  <dt className="text-[10px] text-slate-500">{k}</dt>
                </div>
              ))}
              <div className="col-span-3 -mt-1 text-[10px] text-slate-600">last 30 days</div>
            </dl>
          </>
        ) : (
          <div className="py-3 text-center text-xs text-slate-500">
            {failed ? `No record yet for MMSI ${mmsi}.` : "Loading…"}
          </div>
        )}
        <div className="flex gap-2">
          <Link href={`/brief/vessel/${mmsi}`} className={`${btn} bg-sky-500 text-slate-950 hover:bg-sky-400`}>
            Open record →
          </Link>
          {showLive && data?.lastSeen?.lat != null ? (
            <Link
              href={liveHref(mmsi, data.lastSeen)}
              onClick={onLive}
              className={`${btn} border border-slate-700 text-slate-200 hover:border-sky-600 hover:text-sky-200`}
            >
              See live
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function VesselHover({
  mmsi,
  children,
  className,
  showLive = true,
  onLive,
}: {
  mmsi: number;
  children: React.ReactNode;
  className?: string;
  /** Faux sur la carte Live elle-même. */
  showLive?: boolean;
  /** Sur la carte Live : centrer sur place au lieu de recharger. */
  onLive?: () => void;
}) {
  const id = useId();
  const anchor = useRef<HTMLAnchorElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState<null | "float" | "sheet">(null);
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null);
  const [data, setData] = useState<VesselPreview | null>(null);
  const [failed, setFailed] = useState(false);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const fetchData = useCallback(() => {
    void load(mmsi).then((v) => {
      setData(v);
      setFailed(!v);
    });
  }, [mmsi]);

  const place = useCallback(() => {
    const r = anchor.current?.getBoundingClientRect();
    if (!r) return;
    const vw = window.innerWidth;
    const left = Math.min(Math.max(8, r.left), vw - CARD_W - 8);
    const above = r.bottom + 230 > window.innerHeight && r.top > 240;
    setPos({ left, top: above ? r.top - 8 : r.bottom + 8, above });
  }, []);

  const show = (mode: "float" | "sheet", delay: number) => {
    clear();
    timer.current = setTimeout(() => {
      if (mode === "float") place();
      fetchData();
      setOpen(mode);
    }, delay);
  };
  const hide = () => {
    clear();
    timer.current = setTimeout(() => setOpen(null), CLOSE_DELAY);
  };

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    if (open === "float") window.addEventListener("scroll", close, { capture: true, passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, { capture: true });
    };
  }, [open]);

  useEffect(() => () => clear(), []);

  const hoverable = typeof window !== "undefined" && window.matchMedia?.("(hover: hover)").matches;

  return (
    <>
      <Link
        ref={anchor}
        href={`/brief/vessel/${mmsi}`}
        prefetch={false}
        aria-describedby={open ? id : undefined}
        className={
          className ??
          "font-medium text-slate-100 decoration-sky-500/50 decoration-dotted underline-offset-2 hover:text-sky-300 hover:underline"
        }
        onPointerEnter={(e) => e.pointerType === "mouse" && show("float", OPEN_DELAY)}
        onPointerLeave={(e) => e.pointerType === "mouse" && hide()}
        onFocus={() => hoverable && show("float", 0)}
        onBlur={hide}
        onClick={(e) => {
          e.stopPropagation();
          if (!hoverable && open !== "sheet") {
            e.preventDefault();
            show("sheet", 0);
          }
        }}
      >
        {children}
      </Link>
      {open && typeof document !== "undefined"
        ? createPortal(
            open === "sheet" ? (
              <div
                className="fixed inset-0 z-[2300] flex items-end bg-slate-950/60 p-3 backdrop-blur-[2px]"
                onClick={() => setOpen(null)}
              >
                <div id={id} role="dialog" className="w-full" onClick={(e) => e.stopPropagation()}>
                  <Card mmsi={mmsi} data={data} failed={failed} showLive={showLive} onLive={onLive} />
                </div>
              </div>
            ) : pos ? (
              <div
                id={id}
                role="tooltip"
                className="fixed z-[2300] animate-[pf-pop_120ms_ease-out]"
                style={{
                  left: pos.left,
                  top: pos.top,
                  width: CARD_W,
                  transform: pos.above ? "translateY(-100%)" : undefined,
                }}
                onPointerEnter={clear}
                onPointerLeave={hide}
              >
                <Card
                  mmsi={mmsi}
                  data={data}
                  failed={failed}
                  showLive={showLive}
                  onLive={() => {
                    setOpen(null);
                    onLive?.();
                  }}
                />
              </div>
            ) : null,
            document.body,
          )
        : null}
    </>
  );
}
