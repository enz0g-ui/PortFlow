import { randomBytes } from "node:crypto";
import { contactTier, placeFor, sanctionedIndex, staticFor, TIER_LABEL, vesselRole } from "./brief";
import { db } from "./db";
import { log } from "./log";
import { mailReady, probeMail, sendMail } from "./mailer";
import { listLabel } from "./sanctions-changes";
import type { ScreenRow } from "./screen";
import { screenCsv } from "./screen-csv";

/**
 * Surveillance gratuite de 30 jours d'une flotte vérifiée.
 *
 * Le visiteur laisse un e-mail sur la page de résultats : il reçoit le CSV,
 * puis confirme (bouton sur une page, pas un simple lien : les antivirus de
 * messagerie ouvrent les liens tout seuls). Pendant 30 jours il est prévenu
 * si un de ses navires entre ou sort d'une liste de sanctions, ou rencontre
 * un navire listé en mer. Une seule période gratuite par adresse.
 */

export const WATCH_DAYS = 30;
const DAY = 86_400_000;
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://portflow.uk";
const LOOKBACK_MS = 48 * 3_600_000;
const REUSE_MS = 180 * DAY;
const UNCONFIRMED_KEEP_MS = 30 * DAY;
const ENDED_KEEP_MS = 365 * DAY;
const MAX_PER_EMAIL_DAY = 3;
const MAX_PER_DAY = 100;

export interface FleetWatch {
  id: number;
  token: string;
  email: string;
  no_contact: number;
  created_at: number;
  confirmed_at: number | null;
  expires_at: number | null;
  ended_at: number | null;
  end_reason: string | null;
  alerts_sent: number;
}

export interface WatchShip {
  mmsi: number | null;
  imo: number | null;
  name: string | null;
}

const EMAIL_RE = /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

export function cleanEmail(v: unknown): string | null {
  const e = typeof v === "string" ? v.trim().toLowerCase() : "";
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null;
}

export function isActive(w: FleetWatch, now = Date.now()): boolean {
  return w.confirmed_at != null && w.ended_at == null && (w.expires_at ?? 0) > now;
}

export function getWatch(token: string): FleetWatch | null {
  if (!/^[a-f0-9]{32}$/.test(token)) return null;
  return (
    (db().raw.prepare(`SELECT * FROM fleet_watches WHERE token = ?`).get(token) as unknown as
      | FleetWatch
      | undefined) ?? null
  );
}

export function watchShips(id: number): WatchShip[] {
  return db()
    .raw.prepare(`SELECT mmsi, imo, name FROM fleet_watch_ships WHERE watch_id = ? ORDER BY name`)
    .all(id) as unknown as WatchShip[];
}

/** Surveillance en cours de cette adresse, ou période gratuite déjà utilisée. */
export function emailState(email: string, now = Date.now()): { state: "new" | "active" | "used"; watch: FleetWatch | null } {
  const rows = db()
    .raw.prepare(
      `SELECT * FROM fleet_watches WHERE email = ? AND confirmed_at IS NOT NULL ORDER BY confirmed_at DESC`,
    )
    .all(email) as unknown as FleetWatch[];
  const active = rows.find((w) => isActive(w, now));
  if (active) return { state: "active", watch: active };
  const recent = rows.find((w) => (w.confirmed_at ?? 0) > now - REUSE_MS);
  return recent ? { state: "used", watch: recent } : { state: "new", watch: null };
}

export type CreateResult = { ok: true; token: string } | { ok: false; error: "limit" | "empty" | "mail" };

/** Enregistre la demande et envoie le CSV avec le bouton de confirmation. */
export async function createWatch(input: {
  email: string;
  noContact: boolean;
  rows: ScreenRow[];
  at: number;
}): Promise<CreateResult> {
  const raw = db().raw;
  const now = Date.now();
  const known = input.rows.filter((r) => r.mmsi != null || r.imo != null);
  if (known.length === 0) return { ok: false, error: "empty" };
  const count = (sql: string, ...p: Array<string | number>) => (raw.prepare(sql).get(...p) as { n: number }).n;
  if (
    count(`SELECT COUNT(*) n FROM fleet_watches WHERE email = ? AND created_at > ?`, input.email, now - DAY) >= MAX_PER_EMAIL_DAY ||
    count(`SELECT COUNT(*) n FROM fleet_watches WHERE created_at > ?`, now - DAY) >= MAX_PER_DAY
  ) {
    return { ok: false, error: "limit" };
  }

  const prior = emailState(input.email, now).state;
  const token = randomBytes(16).toString("hex");
  const id = Number(
    raw
      .prepare(`INSERT INTO fleet_watches (token, email, no_contact, created_at) VALUES (?, ?, ?, ?)`)
      .run(token, input.email, input.noContact ? 1 : 0, now).lastInsertRowid,
  );
  const ins = raw.prepare(`INSERT INTO fleet_watch_ships (watch_id, mmsi, imo, name) VALUES (?, ?, ?, ?)`);
  for (const r of known) ins.run(id, r.mmsi, r.imo, r.name);

  const csv = screenCsv(input.rows, input.at);
  const tally = tallyText(input.rows);
  const n = known.length;
  const ships = n === 1 ? "this ship" : `these ${n} ships`;
  const names = known.slice(0, 8).map((r) => r.name ?? (r.imo ? `IMO ${r.imo}` : `MMSI ${r.mmsi}`));
  const attached = `Your fleet check is attached: ${tally}. ${
    n < input.rows.length ? `We recognised ${n} of your ${input.rows.length} entries` : n === 1 ? "Ship checked" : "Ships checked"
  }: ${names.join(", ")}${n > names.length ? ` and ${n - names.length} more` : ""}.`;
  const body =
    prior === "used"
      ? {
          lead: attached,
          after: `This address has already had its free ${WATCH_DAYS} days of monitoring. To have ${ships} watched all year, see the plans, or simply reply to this email.`,
          cta: { label: "See plans", url: `${SITE}/pricing` },
        }
      : {
          lead: attached,
          after:
            prior === "active"
              ? `We already watch a fleet for this address. Confirm to watch ${ships} instead, until the same end date.`
              : `Want us to keep an eye on ${ships}? For ${WATCH_DAYS} days we email you if ${n === 1 ? "it" : "one of them"} is added to or removed from a sanctions list, or meets a listed ship at sea in the areas we monitor. It is free, needs no card, and stops by itself.`,
          cta: { label: "Start the monitoring", url: `${SITE}/fleet-watch/${token}` },
        };
  const sent = await sendMail({
    to: input.email,
    subject: `Your fleet check: ${tally}`,
    ...render({ ...body, items: [], foot: "You asked for this file on portflow.uk. If it was not you, ignore this email: nothing starts without your confirmation." }),
    attachments: [{ filename: csv.filename, content: csv.body }],
  });
  if (!sent) {
    removeWatch(id);
    return { ok: false, error: "mail" };
  }
  void notifyOwner(`Demande de CSV : ${input.email}`, [
    `${input.email} a demandé son CSV (${tally}).`,
    prior === "new" ? "Surveillance pas encore confirmée." : prior === "active" ? "A déjà une surveillance en cours." : "A déjà utilisé ses 30 jours.",
    input.noContact ? "NE PAS RECONTACTER : case cochée." : "Peut être recontacté(e) au sujet de cette vérification.",
  ]);
  return { ok: true, token };
}

function tallyText(rows: ScreenRow[]): string {
  const n = (v: ScreenRow["verdict"]) => rows.filter((r) => r.verdict === v).length;
  const parts = [`${rows.length} ship${rows.length > 1 ? "s" : ""} checked`, `${n("sanctioned")} listed`, `${n("exposed")} exposed`];
  return parts.join(", ");
}

async function notifyOwner(subject: string, lines: string[]): Promise<void> {
  const to = process.env.LEADS_EMAIL ?? "contact@portflow.uk";
  await sendMail({
    to,
    subject: `[Port Flow] ${subject}`,
    text: lines.join("\n"),
    html: lines.map((l) => `<p>${esc(l)}</p>`).join(""),
  });
}

/** Démarre la surveillance (bouton de la page de confirmation). */
export function confirmWatch(token: string, now = Date.now()): "started" | "already" | "used" | "gone" {
  const w = getWatch(token);
  if (!w || w.ended_at != null) return "gone";
  if (w.confirmed_at != null) return "already";
  const prior = emailState(w.email, now);
  if (prior.state === "used") return "used";
  const raw = db().raw;
  let expires = now + WATCH_DAYS * DAY;
  if (prior.state === "active" && prior.watch) {
    // Nouvelle flotte pour la même adresse : même date de fin.
    expires = prior.watch.expires_at ?? expires;
    raw.prepare(`UPDATE fleet_watches SET ended_at = ?, end_reason = 'replaced' WHERE id = ?`).run(now, prior.watch.id);
  }
  raw.prepare(`UPDATE fleet_watches SET confirmed_at = ?, expires_at = ? WHERE id = ?`).run(now, expires, w.id);
  void notifyOwner(`Surveillance confirmée : ${w.email}`, [
    `${w.email} a lancé la surveillance de ${watchShips(w.id).length} navire(s), jusqu'au ${new Date(expires).toISOString().slice(0, 10)}.`,
    w.no_contact ? "NE PAS RECONTACTER : case cochée." : "Peut être recontacté(e).",
  ]);
  return "started";
}

export function stopWatch(token: string, now = Date.now()): boolean {
  const w = getWatch(token);
  if (!w) return false;
  if (w.ended_at == null) {
    db().raw.prepare(`UPDATE fleet_watches SET ended_at = ?, end_reason = 'stopped' WHERE id = ?`).run(now, w.id);
  }
  return true;
}

/** Efface l'adresse et la liste de navires. */
export function deleteWatch(token: string): boolean {
  const w = getWatch(token);
  if (!w) return false;
  removeWatch(w.id);
  return true;
}

function removeWatch(id: number): void {
  const raw = db().raw;
  raw.prepare(`DELETE FROM fleet_watch_sent WHERE watch_id = ?`).run(id);
  raw.prepare(`DELETE FROM fleet_watch_ships WHERE watch_id = ?`).run(id);
  raw.prepare(`DELETE FROM fleet_watches WHERE id = ?`).run(id);
}

// ─── Passage régulier ───────────────────────────────────────────────────

interface Item {
  ref: string;
  text: string;
  url: string;
}

const attempts = new Map<string, number>();

export async function scanFleetWatches(now = Date.now()): Promise<{ mails: number; ended: number }> {
  const raw = db().raw;
  const all = raw
    .prepare(`SELECT * FROM fleet_watches WHERE confirmed_at IS NOT NULL AND ended_at IS NULL`)
    .all() as unknown as FleetWatch[];
  const live = all.filter((w) => isActive(w, now));
  let mails = 0;

  if (live.length > 0) {
    const events = recentEvents(now);
    for (const w of live) {
      const items = itemsFor(w, events);
      if (items.length === 0) continue;
      const key = `${w.id}:${items[items.length - 1].ref}`;
      if ((attempts.get(key) ?? 0) >= 5) continue;
      const n = items.length;
      const ok = await sendMail({
        to: w.email,
        subject: n === 1 ? items[0].text : `${n} updates on the ships you watch`,
        ...render({
          lead: n === 1 ? "One update on the ships you watch:" : `${n} updates on the ships you watch:`,
          items: items.slice(0, 40),
          after:
            "A contact at sea can have an innocent explanation (bunkering, lightering, waiting at anchor). For a decision, check the evidence and the official list.",
          cta: { label: "See the ships you watch", url: `${SITE}/fleet-watch/${w.token}` },
          foot: footFor(w),
        }),
        unsubscribeUrl: `${SITE}/api/fleet-watch/${w.token}?a=stop`,
      });
      if (!ok) {
        attempts.set(key, (attempts.get(key) ?? 0) + 1);
        continue;
      }
      attempts.delete(key);
      const mark = raw.prepare(`INSERT OR IGNORE INTO fleet_watch_sent (watch_id, ref, at) VALUES (?, ?, ?)`);
      for (const it of items) mark.run(w.id, it.ref, now);
      raw.prepare(`UPDATE fleet_watches SET alerts_sent = alerts_sent + ? WHERE id = ?`).run(n, w.id);
      mails++;
    }
  }

  let ended = 0;
  for (const w of all) {
    if (isActive(w, now)) continue;
    raw.prepare(`UPDATE fleet_watches SET ended_at = ?, end_reason = 'expired' WHERE id = ?`).run(now, w.id);
    ended++;
    const n = watchShips(w.id).length;
    const ships = n === 1 ? "your ship" : `your ${n} ships`;
    await sendMail({
      to: w.email,
      subject: `Your ${WATCH_DAYS} days of monitoring are over`,
      ...render({
        lead: `We watched ${ships} for ${WATCH_DAYS} days and sent you ${w.alerts_sent === 0 ? "no update: nothing to report in the areas we monitor" : `${w.alerts_sent} update${w.alerts_sent > 1 ? "s" : ""}`}.`,
        items: [],
        after: `The monitoring has now stopped. To keep it running, see the plans, or reply to this email and tell us what you need.`,
        cta: { label: "See plans", url: `${SITE}/pricing` },
        foot: `This is the last email of this free monitoring. You can erase your address and your list of ships here: ${SITE}/fleet-watch/${w.token}`,
      }),
    });
  }

  // Conservation : 30 jours sans confirmation, 12 mois après la fin.
  const old = raw
    .prepare(
      `SELECT id FROM fleet_watches
       WHERE (confirmed_at IS NULL AND created_at < ?) OR (ended_at IS NOT NULL AND ended_at < ?)`,
    )
    .all(now - UNCONFIRMED_KEEP_MS, now - ENDED_KEEP_MS) as unknown as Array<{ id: number }>;
  for (const o of old) removeWatch(o.id);
  return { mails, ended };
}

interface ListEvent {
  ref: string;
  at: number;
  imo: number | null;
  mmsi: number | null;
  name: string | null;
  text: string;
}
interface ContactEvent {
  ref: string;
  at: number;
  mmsi: number;
  name: string | null;
  text: string;
  url: string;
}

function recentEvents(now: number): { lists: ListEvent[]; contacts: ContactEvent[] } {
  const raw = db().raw;
  const since = now - LOOKBACK_MS;
  const changes = raw
    .prepare(
      `SELECT id, source, kind, at, ship_name, imo, mmsi FROM sanctions_changes
       WHERE backfilled = 0 AND kind <> 'changed' AND at >= ? ORDER BY id`,
    )
    .all(since) as unknown as Array<{
    id: number;
    source: string;
    kind: string;
    at: number;
    ship_name: string | null;
    imo: number | null;
    mmsi: number | null;
  }>;
  const lists = changes.map((c) => ({
    ref: `list-${c.id}`,
    at: c.at,
    imo: c.imo,
    mmsi: c.mmsi,
    name: c.ship_name,
    text: `${c.kind === "removed" ? "removed from" : c.kind === "relisted" ? "back on" : "added to"}: ${listLabel(c.source)}`,
  }));

  const enc = raw
    .prepare(
      `SELECT id, mmsi_a, mmsi_b, start_ts, duration_h, median_distance_m, start_lat, start_lon, detected_at
       FROM encounters WHERE detected_at >= ? ORDER BY detected_at`,
    )
    .all(since) as unknown as Array<{
    id: number;
    mmsi_a: number;
    mmsi_b: number;
    start_ts: number;
    duration_h: number | null;
    median_distance_m: number | null;
    start_lat: number;
    start_lon: number;
    detected_at: number;
  }>;
  const sanc = sanctionedIndex();
  const hits = enc.filter((e) => sanc.has(e.mmsi_a) || sanc.has(e.mmsi_b));
  const stat = staticFor(hits.flatMap((e) => [e.mmsi_a, e.mmsi_b]));
  const contacts: ContactEvent[] = [];
  for (const e of hits) {
    // Mêmes règles que la fiche navire : ni contact à quai, ni remorqueur.
    const tier = contactTier(e.start_lat, e.start_lon, e.median_distance_m ?? 9_999, e.duration_h ?? 0);
    if (tier === "port") continue;
    if ([e.mmsi_a, e.mmsi_b].some((m) => vesselRole(stat.get(m) ?? null) === "service")) continue;
    const day = new Date(e.start_ts).toISOString().slice(0, 10);
    for (const [self, other] of [
      [e.mmsi_a, e.mmsi_b],
      [e.mmsi_b, e.mmsi_a],
    ]) {
      const o = sanc.get(other);
      if (!o) continue;
      contacts.push({
        ref: `enc-${e.id}`,
        at: e.detected_at,
        mmsi: self,
        name: stat.get(self)?.name?.trim() || null,
        text: `${TIER_LABEL[tier].toLowerCase()} with ${stat.get(other)?.name?.trim() || o.name || `MMSI ${other}`} (${o.lists.join("/")} list), ${placeFor(e.start_lat, e.start_lon).label}, ${day}`,
        url: `${SITE}/brief/contact/${self}/${other}?e=${e.id}`,
      });
    }
  }
  return { lists, contacts };
}

function itemsFor(w: FleetWatch, ev: { lists: ListEvent[]; contacts: ContactEvent[] }): Item[] {
  const raw = db().raw;
  const ships = watchShips(w.id);
  const mmsis = new Map<number, WatchShip>();
  const imos = new Map<number, WatchShip>();
  const byImo = raw.prepare(`SELECT mmsi FROM static_ships WHERE imo = ?`);
  for (const s of ships) {
    if (s.mmsi) mmsis.set(s.mmsi, s);
    if (!s.imo) continue;
    imos.set(s.imo, s);
    for (const r of byImo.all(s.imo) as unknown as Array<{ mmsi: number }>) if (!mmsis.has(r.mmsi)) mmsis.set(r.mmsi, s);
  }
  const done = new Set(
    (raw.prepare(`SELECT ref FROM fleet_watch_sent WHERE watch_id = ?`).all(w.id) as unknown as Array<{ ref: string }>).map(
      (r) => r.ref,
    ),
  );
  const start = w.confirmed_at ?? Infinity;
  const out: Item[] = [];
  for (const c of ev.lists) {
    const s = (c.imo && imos.get(c.imo)) || (c.mmsi && mmsis.get(c.mmsi)) || null;
    if (!s || c.at < start || done.has(c.ref)) continue;
    const name = s.name ?? c.name ?? (s.imo ? `IMO ${s.imo}` : `MMSI ${s.mmsi}`);
    out.push({ ref: c.ref, text: `${name} ${c.text}`, url: s.mmsi ? `${SITE}/brief/vessel/${s.mmsi}` : `${SITE}/sanctions-changes` });
  }
  for (const c of ev.contacts) {
    const s = mmsis.get(c.mmsi);
    if (!s || c.at < start || done.has(c.ref)) continue;
    out.push({ ref: c.ref, text: `${s.name ?? c.name ?? `MMSI ${c.mmsi}`}: ${c.text}`, url: c.url });
  }
  return out;
}

// ─── Mise en page des e-mails ───────────────────────────────────────────

function footFor(w: FleetWatch): string {
  const end = new Date(w.expires_at ?? 0).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return `You asked for this monitoring on portflow.uk. It stops by itself on ${end}. Stop it now or erase your data: ${SITE}/fleet-watch/${w.token}`;
}

function esc(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const linkify = (v: string) =>
  esc(v).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:#0369a1">${u.replace(/^https?:\/\//, "").replace(/[a-f0-9]{24,}$/, "…")}</a>`);

function render(m: { lead: string; items: Item[]; after: string; cta: { label: string; url: string }; foot: string }): {
  html: string;
  text: string;
} {
  const p = `margin:0 0 14px;font-size:15px;line-height:1.55;color:#1e293b`;
  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;padding:24px;font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:24px">
<p style="margin:0 0 18px;font-size:14px;font-weight:700;letter-spacing:.02em;color:#0f172a">PORT FLOW</p>
<p style="${p}">${esc(m.lead)}</p>
${m.items.length ? `<ul style="margin:0 0 16px;padding-left:18px">${m.items.map((i) => `<li style="margin:0 0 8px;font-size:15px;line-height:1.5;color:#1e293b">${esc(i.text)}<br><a href="${i.url}" style="color:#0369a1">Open the evidence</a></li>`).join("")}</ul>` : ""}
<p style="${p}">${esc(m.after)}</p>
<p style="margin:0 0 22px"><a href="${m.cta.url}" style="display:inline-block;background:#0284c7;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:10px 18px;border-radius:6px">${esc(m.cta.label)}</a></p>
<p style="margin:0;border-top:1px solid #e2e8f0;padding-top:14px;font-size:12px;line-height:1.5;color:#64748b">${linkify(m.foot)}<br>Port Flow, a product of OCTOPODUS, Laurent Guglielmetti EI, SIREN 491 489 654. Privacy: <a href="${SITE}/legal" style="color:#64748b">portflow.uk/legal</a></p>
</div></body></html>`;
  const text = [
    m.lead,
    ...m.items.map((i) => `- ${i.text}\n  ${i.url}`),
    m.after,
    `${m.cta.label}: ${m.cta.url}`,
    "--",
    m.foot,
    `Port Flow, a product of OCTOPODUS, Laurent Guglielmetti EI, SIREN 491 489 654. Privacy: ${SITE}/legal`,
  ].join("\n\n");
  return { html, text };
}

let started = false;

export function startFleetWatch(intervalMs = 10 * 60_000): void {
  if (started) return;
  started = true;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await probeMail();
      if (!mailReady()) return; // rien n'est marqué envoyé : on reprendra plus tard
      const r = await scanFleetWatches();
      if (r.mails || r.ended) log.info("fleet-watch", r);
    } catch (err) {
      log.warn("fleet-watch scan failed", { error: (err as Error).message });
    } finally {
      running = false;
    }
  };
  void probeMail();
  setTimeout(() => {
    void tick();
    setInterval(() => void tick(), intervalMs).unref?.();
  }, 7 * 60_000).unref?.();
}
