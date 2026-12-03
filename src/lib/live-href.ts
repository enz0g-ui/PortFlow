/** Lien vers la carte Live centrée sur un navire, son panneau ouvert. */
export function liveHref(mmsi: number, at?: { lat?: number | null; lon?: number | null; portId?: string | null } | null): string {
  const q = new URLSearchParams({ mmsi: String(mmsi), open: "1" });
  if (at?.lat != null && at?.lon != null) {
    q.set("lat", at.lat.toFixed(4));
    q.set("lon", at.lon.toFixed(4));
  }
  // Le navire n'est dessiné que si son port est affiché.
  if (at?.portId) q.set("port", at.portId);
  return `/app?${q}`;
}
