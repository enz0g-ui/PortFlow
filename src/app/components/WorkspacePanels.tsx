"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/context";
import type { VesselPreview } from "@/lib/preview";
import { loadVesselPreview } from "./VesselHover";

/**
 * Workspace « tout sur un écran » (maquette Claude Design v2, 14/07/2026) :
 * composants compacts du shell — rail de navigation, panneau contexte
 * (navire sélectionné + feed risque) accolé à la carte, mix flotte accolé
 * à la table. Les panneaux détaillés historiques restent sous la ligne de
 * flottaison : ces composants condensent, ils ne remplacent pas.
 */

/* ------------------------------------------------------------------ */
/* Rail                                                                */
/* ------------------------------------------------------------------ */

export function WorkspaceRail({ portId }: { portId: string }) {
  const { t } = useI18n();
  // Glyphes = formes géométriques CSS (handoff §1), pas d'icônes.
  const items: Array<{
    glyph: string; // suffixe de classe .pf-rail__glyph--*
    label: string;
    tip: string;
    href: string;
    active?: boolean;
  }> = [
    { glyph: "live", label: "LIVE", tip: t("ws.rail.live"), href: "#top", active: true },
    { glyph: "eta", label: "ETA", tip: t("ws.rail.eta"), href: `/precision?port=${portId}` },
    { glyph: "risk", label: "RISK", tip: t("ws.rail.risk"), href: "#risk" },
    { glyph: "ports", label: "PORTS", tip: t("ws.rail.ports"), href: "/ports" },
    { glyph: "list", label: "LIST", tip: t("ws.rail.list"), href: "#voyages" },
  ];
  return (
    <div className="pf-rail hidden h-full w-[60px] flex-none flex-col items-center gap-0.5 py-3.5 lg:flex">
      <div className="pf-rail__logo" aria-hidden />
      {items.map((it) => (
        <Link
          key={it.label}
          href={it.href}
          title={it.tip}
          className={`pf-rail__item${it.active ? " is-active" : ""}`}
        >
          <span className={`pf-rail__glyph pf-rail__glyph--${it.glyph}`} aria-hidden />
          <span className="pf-rail__label">{it.label}</span>
        </Link>
      ))}
      <Link href="/api-docs" title={t("ws.rail.api")} className="pf-rail__item mt-auto">
        <span className="pf-rail__glyph pf-rail__glyph--api" aria-hidden />
        <span className="pf-rail__label">API</span>
      </Link>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Context panel — selected vessel + risk feed                         */
/* ------------------------------------------------------------------ */

export interface ContextVessel {
  mmsi: number;
  name?: string;
  destination?: string;
  cargoClass?: string;
  sog: number;
  state: string;
  zone?: string;
  sanctioned?: boolean;
}

export interface ContextVoyage {
  predictedEta?: number | null;
  broadcastEta?: number | null;
  currentDistanceNm?: number;
  startDistanceNm?: number;
  currentSog: number;
  voyageState?: "inbound" | "waiting";
}

export interface RiskFeedItem {
  id: string;
  name: string;
  meta: string;
  value: string;
  mmsi?: number;
}

function fmtEta(ts?: number | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/* Verdict conformité + comptes 30 jours, chacun ouvrant la section de la
   fiche Brief correspondante. Monté avec key=mmsi : l'état repart de zéro à
   chaque navire. */
const VERDICT_CLS: Record<VesselPreview["exposure"], string> = {
  listed: "border-rose-400/40 bg-rose-400/10 text-rose-200",
  exposed: "border-amber-400/40 bg-amber-400/10 text-amber-100",
  clear: "border-emerald-400/30 bg-emerald-400/5 text-emerald-200",
  service: "border-slate-700 bg-slate-800/60 text-slate-300",
  unassessed: "border-slate-700 bg-slate-800/60 text-slate-300",
};

function VesselIntel({ mmsi }: { mmsi: number }) {
  const { t } = useI18n();
  const [data, setData] = useState<VesselPreview | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void loadVesselPreview(mmsi).then((v) => live && setData(v));
    return () => {
      live = false;
    };
  }, [mmsi]);
  const base = `/brief/vessel/${mmsi}`;
  if (data === undefined)
    return <div className="mt-3 h-[62px] animate-pulse rounded-md bg-slate-800/40" />;
  if (data === null) return null;
  const cells: Array<[string, number, string]> = [
    [t("ws.intel.contacts"), data.last30.contacts, "#connections"],
    [t("ws.intel.transfers"), data.last30.transfers, "#connections"],
    [t("ws.intel.gaps"), data.last30.dark, "#timeline"],
  ];
  return (
    <div className="mt-3 space-y-2">
      <Link
        href={base}
        className={`flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-[11.5px] transition-colors hover:brightness-125 ${VERDICT_CLS[data.exposure]}`}
      >
        <span className="font-semibold">
          {t(`ws.intel.v.${data.exposure}`)}
          {data.exposure === "exposed" && data.listedContacts
            ? ` · ${t("ws.intel.metListed", { n: data.listedContacts })}`
            : ""}
        </span>
        <span className="font-mono text-[10px] opacity-80">
          {data.lists.length ? data.lists.map((l) => l.toUpperCase()).join(" · ") : t("ws.intel.check")} →
        </span>
      </Link>
      <div className="grid grid-cols-3 gap-1.5">
        {cells.map(([label, n, hash]) => (
          <Link
            key={label}
            href={`${base}${hash}`}
            className="rounded-md border border-slate-800 bg-slate-950/40 px-2 py-1.5 transition-colors hover:border-sky-700 hover:bg-sky-500/5"
          >
            <div className={`font-mono text-[14px] font-semibold tabular-nums ${n ? "text-slate-100" : "text-slate-600"}`}>
              {n}
            </div>
            <div className="truncate text-[9.5px] text-slate-500">{label}</div>
          </Link>
        ))}
      </div>
      <div className="text-right font-mono text-[9px] text-slate-600">{t("ws.intel.window")}</div>
    </div>
  );
}

export function ContextPanel({
  vessel,
  voyage,
  portName,
  portBlurb,
  darkCount,
  stsCount,
  loiterCount,
  riskItems,
  onSelectMmsi,
  onOpenDetail,
  onClear,
  onFocus,
  bookmarked,
  onToggleBookmark,
}: {
  vessel: ContextVessel | null;
  voyage: ContextVoyage | null;
  portName: string;
  portBlurb?: string;
  darkCount: number;
  stsCount: number;
  loiterCount: number;
  riskItems: RiskFeedItem[];
  onSelectMmsi: (mmsi: number) => void;
  onOpenDetail: () => void;
  onClear: () => void;
  /** Zoomer de nouveau sur le navire (après avoir déplacé la carte). */
  onFocus?: () => void;
  /** Ma flotte : absent si le compte n'y a pas accès. */
  bookmarked?: boolean;
  onToggleBookmark?: () => void;
}) {
  const { t } = useI18n();
  const deltaH =
    voyage?.predictedEta != null && voyage?.broadcastEta != null
      ? (voyage.broadcastEta - voyage.predictedEta) / 3_600_000
      : null;
  const anomalous = deltaH != null && Math.abs(deltaH) > 48;
  const progress =
    voyage?.currentDistanceNm != null &&
    voyage?.startDistanceNm != null &&
    voyage.startDistanceNm > 0
      ? Math.max(
          4,
          Math.min(
            100,
            Math.round(
              (1 - voyage.currentDistanceNm / voyage.startDistanceNm) * 100,
            ),
          ),
        )
      : null;

  return (
    <div className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-slate-800 bg-slate-900/60">
      <div className="flex flex-none items-center gap-2 border-b border-slate-800 px-4 py-2.5">
        <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-sky-500">
          ◈ {t("ws.selectedVessel")}
        </span>
        <span className="ml-auto font-mono text-[9.5px] text-slate-600">
          {t("ws.sync")}
        </span>
      </div>

      {vessel ? (
        <div className="flex-none border-b border-slate-800 p-4">
          <div className="flex items-baseline gap-2.5">
            <button
              type="button"
              onClick={onFocus}
              disabled={!onFocus}
              title={t("ws.zoomTo")}
              className="group flex min-w-0 items-baseline gap-1.5 text-left"
            >
              <span className="truncate text-[17px] font-bold tracking-tight text-slate-100 group-hover:text-sky-300">
                {vessel.name ?? `MMSI ${vessel.mmsi}`}
              </span>
              <span aria-hidden className="flex-none text-[13px] text-sky-500/70 group-hover:text-sky-300">
                ⌖
              </span>
            </button>
            <span
              className={`flex-none rounded border px-2 py-0.5 font-mono text-[9px] font-semibold ${
                vessel.sanctioned
                  ? "border-rose-400/40 bg-rose-400/10 text-rose-300"
                  : anomalous
                    ? "border-rose-400/35 bg-rose-400/10 text-rose-300"
                    : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
              }`}
            >
              {vessel.sanctioned
                ? t("ws.state.sanctioned")
                : anomalous
                  ? t("ws.state.anomalous")
                  : voyage?.voyageState === "waiting"
                    ? t("ws.state.waiting")
                    : t("ws.state.approaching")}
            </span>
            <button
              onClick={onClear}
              className="ml-auto flex-none text-slate-600 hover:text-slate-300"
              aria-label={t("ws.clearSelection")}
            >
              ✕
            </button>
          </div>
          <div className="mt-0.5 font-mono text-[10.5px] text-slate-500">
            MMSI {vessel.mmsi} · {vessel.cargoClass ?? "—"} · {vessel.state}
            {vessel.zone ? ` · ${vessel.zone}` : ""}
            {vessel.destination ? ` · → ${vessel.destination}` : ""}
          </div>

          <VesselIntel key={vessel.mmsi} mmsi={vessel.mmsi} />

          {progress != null ? (
            <div className="mt-3.5">
              <div className="mb-1 flex justify-between font-mono text-[9.5px] uppercase text-slate-500">
                <span>{t("ws.approach")}</span>
                <span className="text-slate-200">
                  {voyage?.currentDistanceNm?.toFixed(1)} nm
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded bg-slate-800">
                <div
                  className="h-full rounded bg-gradient-to-r from-sky-500/50 to-sky-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          ) : null}

          {voyage ? (
            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <div className="rounded-md border border-emerald-400/20 bg-emerald-400/5 px-3 py-2.5">
                <div className="mb-0.5 font-mono text-[8.5px] font-medium uppercase tracking-[0.1em] text-emerald-300">
                  {t("ws.portFlowEta")}
                </div>
                <div className="font-mono text-[15px] font-semibold text-emerald-300">
                  {fmtEta(voyage.predictedEta)}
                </div>
              </div>
              <div className="rounded-md border border-rose-400/15 bg-rose-400/5 px-3 py-2.5">
                <div className="mb-0.5 font-mono text-[8.5px] font-medium uppercase tracking-[0.1em] text-rose-300/80">
                  {t("ws.broadcastEta")}
                </div>
                <div
                  className={`font-mono text-[15px] font-semibold ${
                    anomalous ? "text-rose-300" : "text-slate-300"
                  }`}
                >
                  {fmtEta(voyage.broadcastEta)}
                </div>
              </div>
            </div>
          ) : null}

          <div className="mt-3 flex items-center gap-4 font-mono text-[10.5px] text-slate-400">
            <span>
              SOG <b className="text-slate-100">{vessel.sog.toFixed(1)} kn</b>
            </span>
            {deltaH != null ? (
              <span>
                Δ broadcast{" "}
                <b className={anomalous ? "text-rose-300" : deltaH > 0 ? "text-emerald-300" : "text-slate-300"}>
                  {deltaH > 0 ? "+" : ""}
                  {deltaH.toFixed(1)} h
                </b>
              </span>
            ) : null}
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <Link
              href={`/brief/vessel/${vessel.mmsi}`}
              className="flex-1 rounded-md bg-sky-500 px-2.5 py-1.5 text-center text-[11.5px] font-semibold text-slate-950 hover:bg-sky-400"
            >
              {t("bridge.openRecord")} →
            </Link>
            <button
              type="button"
              onClick={onOpenDetail}
              className="rounded-md border border-slate-700 px-2.5 py-1.5 text-[11.5px] font-medium text-slate-200 hover:border-sky-600 hover:text-sky-200"
            >
              {t("ws.aisDetails")}
            </button>
            {onToggleBookmark ? (
              <button
                type="button"
                onClick={onToggleBookmark}
                aria-pressed={!!bookmarked}
                className={`rounded-md border px-2.5 py-1.5 text-[11.5px] font-medium ${
                  bookmarked
                    ? "border-amber-400/50 bg-amber-400/10 text-amber-200"
                    : "border-slate-700 text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
                }`}
              >
                {bookmarked ? `★ ${t("ws.inFleet")}` : `☆ ${t("ws.addFleet")}`}
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="flex-none border-b border-slate-800 p-4">
          <div className="text-[15px] font-semibold text-slate-100">
            {portName}
          </div>
          {portBlurb ? (
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              {portBlurb}
            </p>
          ) : null}
          <p className="mt-2 font-mono text-[10px] text-slate-600">
            {t("ws.clickHint")}
          </p>
        </div>
      )}

      {/* risk feed */}
      <div className="flex flex-none items-center gap-1.5 px-4 pb-1.5 pt-2.5">
        <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-rose-300">
          ⚠ {t("ws.riskHeader")}
        </span>
        <span className="ml-auto flex gap-1 font-mono text-[9.5px]">
          <span className="rounded border border-rose-400/30 bg-rose-400/10 px-2 py-0.5 font-semibold text-rose-300">
            Dark {darkCount}
          </span>
          <span className="px-1.5 py-0.5 text-slate-500">STS {stsCount}</span>
          <span className="px-1.5 py-0.5 text-slate-500">Loiter {loiterCount}</span>
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {riskItems.length > 0 ? (
            riskItems.map((e) => (
              <button
                key={e.id}
                onClick={() => (e.mmsi != null ? onSelectMmsi(e.mmsi) : undefined)}
                className="flex w-full items-center justify-between border-t border-slate-800/60 px-4 py-2 text-left hover:bg-rose-400/5"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[11.5px] font-semibold text-slate-100">
                    {e.name}
                  </span>
                  <span className="block truncate font-mono text-[9.5px] text-slate-500">
                    {e.meta}
                  </span>
                </span>
                <span className="ml-3 flex-none font-mono text-[11.5px] font-semibold text-rose-300">
                  {e.value}
                </span>
              </button>
            ))
          ) : (
            <div className="px-4 py-4 font-mono text-[10px] text-slate-600">
              {t("ws.noDetections")}
            </div>
          )}
        </div>
        <a
          href="#risk"
          className="flex flex-none items-center justify-between border-t border-slate-800 px-4 py-2"
        >
          <span className="font-mono text-[10px] text-slate-500">
            {t("ws.eventsDetected", { n: darkCount + stsCount + loiterCount })}
          </span>
          <span className="text-[11px] font-semibold text-sky-400">
            {t("ws.seeAll")}
          </span>
        </a>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Mix panel — fleet + cargo bars                                      */
/* ------------------------------------------------------------------ */

export function MixPanel({
  fleet,
  cargo,
  avgSpeed,
}: {
  fleet: Array<{ label: string; n: number }>;
  cargo: Array<{ label: string; n: number }>;
  avgSpeed: number | null;
}) {
  const { t } = useI18n();
  const fleetMax = Math.max(1, ...fleet.map((m) => m.n));
  const cargoMax = Math.max(1, ...cargo.map((m) => m.n));
  return (
    <div className="flex min-h-0 flex-col border-t border-slate-800 bg-slate-900/40 lg:border-l lg:border-t-0">
      <div className="flex-none border-b border-slate-800 px-4 py-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
        {t("ws.mixTitle")}
      </div>
      <div className="grid flex-none content-start gap-2 px-4 py-3">
        {fleet.map((m) => (
          <div
            key={m.label}
            className="grid grid-cols-[76px_1fr_36px] items-center gap-2.5 font-mono text-[10.5px] text-slate-400"
          >
            <span>{m.label}</span>
            <div className="h-[5px] overflow-hidden rounded bg-slate-800">
              <div
                className="h-full rounded bg-sky-500"
                style={{ width: `${Math.round((m.n / fleetMax) * 100)}%` }}
              />
            </div>
            <span className="text-right text-slate-100">{m.n}</span>
          </div>
        ))}
      </div>
      <div className="grid flex-none content-start gap-2 border-t border-slate-800/60 px-4 py-3">
        {cargo.map((m) => (
          <div
            key={m.label}
            className="grid grid-cols-[76px_1fr_36px] items-center gap-2.5 font-mono text-[10.5px] text-slate-400"
          >
            <span>{m.label}</span>
            <div className="h-[5px] overflow-hidden rounded bg-slate-800">
              <div
                className="h-full rounded bg-amber-400"
                style={{ width: `${Math.round((m.n / cargoMax) * 100)}%` }}
              />
            </div>
            <span className="text-right text-slate-100">{m.n}</span>
          </div>
        ))}
      </div>
      <div className="mt-auto flex-none border-t border-slate-800/60 px-4 py-2 font-mono text-[10px] text-slate-600">
        {avgSpeed != null ? t("ws.avgSpeed", { v: avgSpeed.toFixed(1) }) : ""}
      </div>
    </div>
  );
}
