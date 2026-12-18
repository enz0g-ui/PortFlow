/**
 * Formulaire « Tell us what you follow » : la demande est gardée même quand
 * l'e-mail est en panne, et l'avis repart plus tard.
 * Base temporaire (PORT_DB_PATH) et faux service d'e-mail : rien ne sort.
 */
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";

process.env.PORT_DB_PATH = join(mkdtempSync(join(tmpdir(), "pf-dr-")), "port.db");
process.env.RESEND_API_KEY = "test";
process.env.LEADS_EMAIL = "owner@example.test";

let sent: Array<{ to: string[]; subject: string; html: string; text: string; reply_to: string }> = [];
let mailOk = true;
globalThis.fetch = (async (url: string, init: RequestInit) => {
  assert.equal(String(url), "https://api.resend.com/emails");
  if (mailOk) sent.push(JSON.parse(String(init.body)));
  return new Response("{}", { status: mailOk ? 200 : 500 });
}) as typeof fetch;

/* eslint-disable @typescript-eslint/no-explicit-any */
let dr: any, raw: any, route: any;

before(async () => {
  const { db } = await import("../src/lib/db");
  const { runMigrations } = await import("../src/lib/migrations");
  runMigrations();
  raw = db().raw;
  dr = await import("../src/lib/data-requests");
  route = await import("../src/app/api/newsletter/route");
});

const n = () => raw.prepare("SELECT COUNT(*) n FROM data_requests").get().n as number;
const pending = () => raw.prepare("SELECT COUNT(*) n FROM data_requests WHERE notified_at IS NULL").get().n as number;
const settle = () => new Promise((r) => setTimeout(r, 30));
const post = async (body: unknown, ip = "1.1.1.1") => {
  const r: Response = await route.POST(
    new NextRequest("http://localhost/api/newsletter", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ip },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  await settle();
  return { status: r.status, body: (await r.json()) as { ok: boolean; error?: string } };
};

describe("demandes de chiffres", () => {
  it("enregistre, prévient le propriétaire et permet de répondre directement", async () => {
    const r = await post({ email: " Ana@Example.com ", topic: "Tankers <b>at</b>\nSuez", source: "port-suez" });
    assert.deepEqual(r, { status: 200, body: { ok: true } });
    const row = raw.prepare("SELECT * FROM data_requests").get();
    assert.equal(row.email, "ana@example.com");
    assert.equal(row.topic, "Tankers <b>at</b> Suez");
    assert.equal(row.source, "port-suez");
    assert.ok(row.notified_at);
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ["owner@example.test"]);
    assert.equal(sent[0].reply_to, "ana@example.com");
    assert.match(sent[0].html, /Tankers &lt;b&gt;at&lt;\/b&gt; Suez/);
  });

  it("ne compte pas deux fois la même demande", async () => {
    sent = [];
    const r = await post({ email: "ana@example.com", topic: "Tankers <b>at</b> Suez", source: "port-suez" }, "2.2.2.2");
    assert.equal(r.status, 200);
    assert.equal(n(), 1);
    assert.equal(sent.length, 0);
  });

  it("garde la demande quand l'e-mail est en panne, et prévient au retour", async () => {
    sent = [];
    mailOk = false;
    const r = await post({ email: "bob@example.com", source: "landing" }, "3.3.3.3");
    assert.deepEqual(r, { status: 200, body: { ok: true } });
    assert.equal(n(), 2);
    assert.equal(pending(), 1);
    mailOk = true;
    assert.equal(await dr.notifyRequests(), 1);
    assert.equal(pending(), 0);
    assert.match(sent[0].text, /n'a pas précisé/);
    assert.equal(await dr.notifyRequests(), 0);
    assert.equal(sent.length, 1);
  });

  it("accepte l'ancien format des pages encore en cache", async () => {
    const r = await post({ email: "old@example.com", source: "chokepoint-suez" }, "4.4.4.4");
    assert.equal(r.status, 200);
    assert.equal(raw.prepare("SELECT source FROM data_requests WHERE email = 'old@example.com'").get().source, "chokepoint-suez");
  });

  it("refuse les adresses fausses, ignore les robots, limite par IP", async () => {
    const avant = n();
    assert.equal((await post({ email: "pas-une-adresse" }, "5.5.5.5")).status, 400);
    assert.equal((await post("pas du json", "5.5.5.5")).status, 400);
    assert.equal((await post({ email: "bot@example.com", website: "x" }, "5.5.5.5")).status, 200);
    assert.equal(n(), avant);
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await post({ email: `u${i}@example.com`, source: "news" }, "6.6.6.6")).status);
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
    assert.equal(dr.cleanSource("<script>"), "unknown");
    assert.equal(dr.cleanTopic("x".repeat(900)).length, 300);
  });

  it("efface au bout de douze mois", () => {
    raw.prepare("UPDATE data_requests SET created_at = ? WHERE email = 'ana@example.com'").run(Date.now() - 366 * 86_400_000);
    assert.equal(dr.purgeRequests(), 1);
    assert.equal(raw.prepare("SELECT COUNT(*) n FROM data_requests WHERE email = 'ana@example.com'").get().n, 0);
  });
});
