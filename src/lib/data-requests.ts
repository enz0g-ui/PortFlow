import { db } from "./db";
import { notifyOwner } from "./mailer";

/**
 * Demandes « Tell us what you follow » : un visiteur laisse son e-mail et ce
 * qu'il suit, le propriétaire répond lui-même. Aucun envoi automatique au
 * visiteur, aucune liste de diffusion.
 */

const DAY = 86_400_000;
const KEEP_MS = 365 * DAY;
const MAX_PER_DAY = 200;

export interface DataRequest {
  id: number;
  email: string;
  topic: string | null;
  source: string;
  created_at: number;
  notified_at: number | null;
}

/** Texte libre : caractères de contrôle retirés, 300 caractères au plus. */
export function cleanTopic(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  return t || null;
}

export function cleanSource(v: unknown): string {
  return typeof v === "string" && /^[a-z0-9-]{1,64}$/.test(v) ? v : "unknown";
}

/** Enregistre la demande. Une même demande répétée dans la journée compte une fois. */
export function saveRequest(
  r: { email: string; topic: string | null; source: string },
  now = Date.now(),
): "saved" | "duplicate" | "limit" {
  const raw = db().raw;
  const same = raw
    .prepare(`SELECT 1 FROM data_requests WHERE email = ? AND source = ? AND topic IS ? AND created_at > ?`)
    .get(r.email, r.source, r.topic, now - DAY);
  if (same) return "duplicate";
  const today = raw.prepare(`SELECT COUNT(*) n FROM data_requests WHERE created_at > ?`).get(now - DAY) as { n: number };
  if (today.n >= MAX_PER_DAY) return "limit";
  raw
    .prepare(`INSERT INTO data_requests (email, topic, source, created_at) VALUES (?, ?, ?, ?)`)
    .run(r.email, r.topic, r.source, now);
  return "saved";
}

/** Prévient le propriétaire des demandes pas encore signalées. */
export async function notifyRequests(now = Date.now()): Promise<number> {
  const raw = db().raw;
  const rows = raw
    .prepare(`SELECT * FROM data_requests WHERE notified_at IS NULL ORDER BY id LIMIT 20`)
    .all() as unknown as DataRequest[];
  let sent = 0;
  for (const r of rows) {
    // Réservée avant l'envoi : le formulaire et le passage régulier peuvent se croiser.
    const mine = raw.prepare(`UPDATE data_requests SET notified_at = ? WHERE id = ? AND notified_at IS NULL`).run(now, r.id);
    if (Number(mine.changes) === 0) continue;
    const ok = await notifyOwner(
      `Demande de chiffres : ${r.email}`,
      [
        r.topic ? `${r.email} suit : « ${r.topic} »` : `${r.email} n'a pas précisé ce qui l'intéresse.`,
        `Formulaire : ${r.source}. Reçue le ${new Date(r.created_at).toISOString().slice(0, 16).replace("T", " à ")} UTC.`,
        "Réponds directement à ce message : ta réponse part vers cette adresse.",
      ],
      r.email,
    );
    if (!ok) {
      raw.prepare(`UPDATE data_requests SET notified_at = NULL WHERE id = ?`).run(r.id);
      break; // envoi en panne : on reprendra au prochain passage
    }
    sent++;
  }
  return sent;
}

/** Conservation : 12 mois. */
export function purgeRequests(now = Date.now()): number {
  return Number(db().raw.prepare(`DELETE FROM data_requests WHERE created_at < ?`).run(now - KEEP_MS).changes);
}
