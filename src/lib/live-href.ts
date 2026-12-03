/** Lien vers la carte Live centrée sur un navire, son panneau ouvert. */
export function liveHref(mmsi: number, at?: { lat?: number | null; lon?: number | null } | null): string {
  const q = new URLSearchParams({ mmsi: String(mmsi), open: "1" });
  if (at?.lat != null && at?.lon != null) {
    q.set("lat", at.lat.toFixed(4));
    q.set("lon", at.lon.toFixed(4));
  }
  return `/app?${q}`;
}
