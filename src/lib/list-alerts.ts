import { db } from "./db";
import { deliverAlert, type UserAlert, type VesselEventPayload } from "./alerts";
import { log } from "./log";
import { listLabel } from "./sanctions-changes";

/**
 * Alertes « changement de liste de sanctions ».
 *
 * Relit le journal `sanctions_changes` et prévient :
 *  - alerte « ma flotte » : un message par changement touchant un navire suivi
 *    (par MMSI, par IMO suivi, ou par l'IMO que le navire diffuse) ;
 *  - alerte « tous navires » : un seul message groupé par passage — une
 *    nouvelle série de sanctions peut compter plus de cent navires.
 * Jamais pour un changement antérieur à la création de l'alerte, ni pour
 * l'historique repris. Un envoi en échec est retenté quelques fois.
 */

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://portflow.uk";
const LOOKBACK_MS = 48 * 3_600_000;
const MAX_ATTEMPTS = 5;
const FIELD: Record<string, string> = { ship_name: "name", flag: "flag", imo: "IMO number" };

interface ChangeRow {
  id: number;
  source: string;
  kind: "added" | "removed" | "relisted" | "changed";
  field: string | null;
  before: string | null;
  after: string | null;
  at: number;
  ship_name: string | null;
  imo: number | null;
  mmsi: number | null;
}

const attempts = new Map<string, number>();

function verb(c: ChangeRow): string {
  if (c.kind === "added") return "added to";
  if (c.kind === "relisted") return "back on";
  if (c.kind === "removed") return "removed from";
  return `${FIELD[c.field ?? ""] ?? c.field} ${c.before ?? "empty"} → ${c.after ?? "empty"} on`;
}

/** Réserve l'envoi, livre, et libère la réserve si la livraison échoue. */
async function sendOnce(alert: UserAlert, ref: string, payload: VesselEventPayload): Promise<boolean> {
  const key = `${alert.id}:${ref}`;
  if ((attempts.get(key) ?? 0) >= MAX_ATTEMPTS) return false;
  const raw = db().raw;
  const ins = raw
    .prepare(`INSERT OR IGNORE INTO alert_event_fired (alert_id, ref, fired_at) VALUES (?, ?, ?)`)
    .run(alert.id, ref, Date.now());
  if (ins.changes === 0) return false;
  const status = await deliverAlert(alert, payload);
  if (status >= 200 && status < 300) {
    attempts.delete(key);
    return true;
  }
  attempts.set(key, (attempts.get(key) ?? 0) + 1);
  raw.prepare(`DELETE FROM alert_event_fired WHERE alert_id = ? AND ref = ?`).run(alert.id, ref);
  log.warn("list-alert delivery failed", { alert: alert.id, status });
  return false;
}

export async function scanListAlerts(now = Date.now()): Promise<number> {
  const raw = db().raw;
  const alerts = raw
    .prepare(`SELECT * FROM user_alerts WHERE event = 'vessel.list_change' AND active = 1`)
    .all() as unknown as UserAlert[];
  if (alerts.length === 0) return 0;
  const changes = raw
    .prepare(
      `SELECT id, source, kind, field, before, after, at, ship_name, imo, mmsi
       FROM sanctions_changes WHERE backfilled = 0 AND at >= ? ORDER BY id`,
    )
    .all(now - LOOKBACK_MS) as unknown as ChangeRow[];
  if (changes.length === 0) return 0;

  const byImo = raw.prepare(`SELECT mmsi, name FROM static_ships WHERE imo = ?`);
  const ships = new Map<number, Array<{ mmsi: number; name: string | null }>>();
  for (const c of changes) {
    const list = c.imo ? (byImo.all(c.imo) as unknown as Array<{ mmsi: number; name: string | null }>) : [];
    if (c.mmsi && !list.some((s) => s.mmsi === c.mmsi)) list.push({ mmsi: c.mmsi, name: null });
    ships.set(c.id, list);
  }
  const watchRows = raw.prepare(`SELECT mmsi, imo FROM watchlist WHERE owner = ?`);

  let sent = 0;
  for (const alert of alerts) {
    const fresh = changes.filter((c) => c.at >= alert.created_at);
    if (fresh.length === 0) continue;

    if (alert.watchlist_only) {
      const watch = watchRows.all(alert.user_id) as unknown as Array<{ mmsi: number | null; imo: number | null }>;
      const mmsis = new Set(watch.map((w) => w.mmsi));
      const imos = new Set(watch.map((w) => w.imo).filter(Boolean));
      for (const c of fresh) {
        const list = ships.get(c.id) ?? [];
        const hit = list.find((s) => mmsis.has(s.mmsi));
        if (!hit && !(c.imo && imos.has(c.imo))) continue;
        const mmsi = hit?.mmsi ?? list[0]?.mmsi ?? 0;
        const ok = await sendOnce(alert, `list-${c.id}`, {
          mmsi,
          imo: c.imo,
          vesselName: hit?.name?.trim() || c.ship_name || (c.imo ? `IMO ${c.imo}` : `MMSI ${mmsi}`),
          port: "",
          portName: listLabel(c.source),
          ts: c.at,
          detail: verb(c),
          link: mmsi ? `${SITE}/brief/vessel/${mmsi}` : `${SITE}/sanctions-changes`,
        });
        if (ok) sent++;
      }
      continue;
    }

    // Tous navires : un message groupé, sans les simples corrections de fiche.
    const done = new Set(
      (
        raw
          .prepare(`SELECT ref FROM alert_event_fired WHERE alert_id = ? AND ref LIKE 'list-%'`)
          .all(alert.id) as unknown as Array<{ ref: string }>
      ).map((r) => r.ref),
    );
    const todo = fresh.filter((c) => c.kind !== "changed" && !done.has(`list-${c.id}`));
    if (todo.length === 0) continue;
    const parts: string[] = [];
    for (const source of [...new Set(todo.map((c) => c.source))]) {
      const of = todo.filter((c) => c.source === source);
      const add = of.filter((c) => c.kind !== "removed").length;
      const rem = of.length - add;
      const n = [add ? `${add} added` : "", rem ? `${rem} removed` : ""].filter(Boolean).join(", ");
      parts.push(`${listLabel(source)}: ${n}`);
    }
    const ok = await sendOnce(alert, `listscan-${todo[todo.length - 1].id}`, {
      mmsi: 0,
      vesselName: `${todo.length} sanctions list change${todo.length > 1 ? "s" : ""}`,
      port: "",
      portName: parts.join(" · "),
      ts: todo[todo.length - 1].at,
      detail: "",
      link: `${SITE}/sanctions-changes`,
    });
    if (ok) {
      const mark = raw.prepare(`INSERT OR IGNORE INTO alert_event_fired (alert_id, ref, fired_at) VALUES (?, ?, ?)`);
      for (const c of todo) mark.run(alert.id, `list-${c.id}`, now);
      sent++;
    }
  }
  return sent;
}

let started = false;

export function startListAlerts(intervalMs = 10 * 60_000): void {
  if (started) return;
  started = true;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const n = await scanListAlerts();
      if (n) log.info("list-alerts fired", { n });
    } catch (err) {
      log.warn("list-alerts scan failed", { error: (err as Error).message });
    } finally {
      running = false;
    }
  };
  setTimeout(() => {
    void tick();
    setInterval(() => void tick(), intervalMs).unref?.();
  }, 5 * 60_000).unref?.();
}
