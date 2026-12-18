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
    return r.ok;
  } catch (err) {
    log.warn("mail failed", { error: (err as Error).message });
    return false;
  }
}
