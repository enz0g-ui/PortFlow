import { log } from "./log";

// Envoi d'un e-mail par Resend. Sans clé (dev) : journalisé sans l'adresse,
// et considéré comme envoyé pour que le parcours reste testable.

export interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  attachments?: Array<{ filename: string; content: string }>;
  /** URL de désinscription en un clic (RFC 8058, requête POST). */
  unsubscribeUrl?: string;
}

// Partagé par globalThis : l'instrumentation et les routes n'ont pas les mêmes
// instances de module.
const state = globalThis as unknown as { __pfMailOk?: boolean };

/** L'envoi fonctionne-t-il ? En production, faux tant que la clé n'est pas vérifiée. */
export function mailReady(): boolean {
  if (process.env.NODE_ENV !== "production" && !process.env.RESEND_API_KEY) return true;
  return state.__pfMailOk === true;
}

/** Vérifie la clé sans rien envoyer (au démarrage puis à chaque passage). */
export async function probeMail(): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return;
  try {
    const r = await fetch("https://api.resend.com/domains", {
      headers: { authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    // Une clé limitée à l'envoi est refusée ici, mais elle est valable.
    const name = r.ok ? "" : ((await r.json().catch(() => ({}))) as { name?: string }).name;
    const ok = r.ok || name === "restricted_api_key";
    if (!ok && r.status >= 500) return;
    if (!ok && state.__pfMailOk !== false) log.warn("mail key refused", { status: r.status, name });
    state.__pfMailOk = ok;
  } catch {
    /* réseau : on garde le dernier état connu */
  }
}

export function esc(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Avis au propriétaire du site ; `replyTo` : l'adresse du visiteur, pour répondre directement. */
export function notifyOwner(subject: string, lines: string[], replyTo?: string): Promise<boolean> {
  return sendMail({
    to: process.env.LEADS_EMAIL ?? "contact@portflow.uk",
    subject: `[Port Flow] ${subject}`,
    text: lines.join("\n"),
    html: lines.map((l) => `<p>${esc(l)}</p>`).join(""),
    replyTo,
  });
}

export async function sendMail(m: Mail): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "production") {
      log.warn("mail not sent: no RESEND_API_KEY");
      return false;
    }
    console.log(`[mail dev] ${m.subject}\n${m.text}`);
    return true;
  }
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM ?? "Port Flow <noreply@portflow.uk>",
        to: [m.to],
        reply_to: m.replyTo ?? "contact@portflow.uk",
        subject: m.subject.slice(0, 200),
        html: m.html,
        text: m.text,
        attachments: m.attachments?.map((a) => ({
          filename: a.filename,
          content: Buffer.from(a.content, "utf-8").toString("base64"),
        })),
        headers: m.unsubscribeUrl
          ? {
              "List-Unsubscribe": `<${m.unsubscribeUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            }
          : undefined,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) log.warn("mail refused", { status: r.status });
    state.__pfMailOk = r.ok;
    return r.ok;
  } catch (err) {
    log.warn("mail failed", { error: (err as Error).message });
    return false;
  }
}
