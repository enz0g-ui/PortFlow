"use client";

import { useEffect } from "react";
import { track } from "../brief/track";

/**
 * Mesure légère d'une page (landing) via /api/ev, sans cookie ni IP :
 * - `view` une fois au chargement (la page est servie par le cache
 *   Cloudflare, le serveur ne voit pas les visites) ;
 * - [data-ev-view] : événement envoyé une fois quand l'élément est vu à 40 % ;
 * - [data-ev] : événement envoyé au clic, ou à l'envoi d'un formulaire
 *   contenu si data-ev-on="submit".
 * `data-ev-m` porte un MMSI facultatif.
 */
export function Beacons({ view, li = "land.from_li" }: { view?: string; li?: string }) {
  useEffect(() => {
    if (view) track(view);
    // Visite venue d'un post LinkedIn (liens ?src=li publiés par Karl).
    if (view && new URLSearchParams(window.location.search).get("src") === "li") track(li);
    const mm = (el: Element) => {
      const v = Number(el.getAttribute("data-ev-m"));
      return Number.isInteger(v) && v > 0 ? v : undefined;
    };
    const seen = new Set<Element>();
    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              for (const e of entries) {
                if (!e.isIntersecting || seen.has(e.target)) continue;
                seen.add(e.target);
                track(e.target.getAttribute("data-ev-view")!, mm(e.target));
                io?.unobserve(e.target);
              }
            },
            { threshold: 0.4 },
          )
        : null;
    document.querySelectorAll("[data-ev-view]").forEach((el) => io?.observe(el));
    const onAct = (ev: Event) => {
      const el = (ev.target as Element | null)?.closest?.("[data-ev]");
      if (!el) return;
      if (ev.type !== (el.getAttribute("data-ev-on") ?? "click")) return;
      track(el.getAttribute("data-ev")!, mm(el));
    };
    document.addEventListener("click", onAct, true);
    document.addEventListener("submit", onAct, true);
    return () => {
      io?.disconnect();
      document.removeEventListener("click", onAct, true);
      document.removeEventListener("submit", onAct, true);
    };
  }, [view, li]);
  return null;
}

/** Arrivée sur une fiche depuis la landing (?src=lw) : un seul envoi. */
export function ArriveBeacon({ ev, mmsi }: { ev: string; mmsi: number }) {
  useEffect(() => {
    track(ev, mmsi);
  }, [ev, mmsi]);
  return null;
}
