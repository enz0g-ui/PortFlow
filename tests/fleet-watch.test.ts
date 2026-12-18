/**
 * Surveillance gratuite d'une flotte : demande, confirmation, alertes, fin.
 * Base temporaire (PORT_DB_PATH) et faux service d'e-mail : rien ne sort.
 */
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.PORT_DB_PATH = join(mkdtempSync(join(tmpdir(), "pf-fw-")), "port.db");
process.env.RESEND_API_KEY = "test";
process.env.LEADS_EMAIL = "owner@example.test";

interface Sent {
  to: string[];
  subject: string;
  html: string;
  text: string;
  attachments?: Array<{ content: string }>;
  headers?: Record<string, string>;
}
let sent: Sent[] = [];
let mailOk = true;
globalThis.fetch = (async (url: string, init: RequestInit) => {
  assert.equal(String(url), "https://api.resend.com/emails");
  if (mailOk) sent.push(JSON.parse(String(init.body)));
  return new Response("{}", { status: mailOk ? 200 : 500 });
}) as typeof fetch;
const toVisitor = () => sent.filter((m) => m.to[0] !== "owner@example.test");

const DAY = 86_400_000;
const A = 273000001; // suivi
const B = 273000002; // listé
const C = 273000003; // remorqueur suivi
const IMO_A = 9074729;

/* eslint-disable @typescript-eslint/no-explicit-any */
let fw: any, raw: any, screen: any;

before(async () => {
  const { db } = await import("../src/lib/db");
  const { runMigrations } = await import("../src/lib/migrations");
  runMigrations();
  raw = db().raw;
  const st = raw.prepare(
    "INSERT INTO static_ships (mmsi, name, imo, cargo_class, ship_type, length_m, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  st.run(A, "ALPHA <b>", IMO_A, "product", 80, 180, Date.now());
  st.run(B, "BRAVO", 9176187, "crude", 80, 240, Date.now());
  st.run(C, "CHARLIE", null, "tug", 52, 30, Date.now());
  raw
    .prepare("INSERT INTO sanctioned_vessels (source, source_id, ship_name, imo, mmsi, ingested_at) VALUES ('ofac','1','BRAVO',9176187,?,?)")
    .run(B, Date.now());
  fw = await import("../src/lib/fleet-watch");
  screen = await import("../src/lib/screen");
});

async function ask(email: string, q: string[], noContact = false) {
  const { rows, at } = screen.screenVessels(q);
  return fw.createWatch({ email, noContact, rows, at });
}
function meet(a: number, b: number, at: number, lat = 59.9, lon = 25.5) {
  raw
    .prepare(
      `INSERT INTO encounters (mmsi_a, mmsi_b, start_ts, end_ts, duration_h, median_distance_m, start_lat, start_lon,
       was_sanctioned_a, was_sanctioned_b, detected_at, updated_at) VALUES (?, ?, ?, ?, 4, 100, ?, ?, 0, 1, ?, ?)`,
    )
    .run(a, b, at - 4 * 3_600_000, at, lat, lon, at, at);
}

describe("fleet watch", () => {
  let token = "";

  it("rejette les adresses invalides", () => {
    assert.equal(fw.cleanEmail("a@b"), null);
    assert.equal(fw.cleanEmail("a b@c.com"), null);
    assert.equal(fw.cleanEmail("x@y.com\nBcc: z@y.com"), null);
    assert.equal(fw.cleanEmail(" Ops@Example.CO.uk "), "ops@example.co.uk");
  });

  it("envoie le CSV et ne surveille rien avant confirmation", async () => {
    const r = await ask("ops@example.com", [String(IMO_A), String(C), "INCONNU ZZZ"], true);
    assert.equal(r.ok, true);
    token = r.token;
    const [m] = toVisitor();
    assert.deepEqual(m.to, ["ops@example.com"]);
    const csv = Buffer.from(m.attachments![0].content, "base64").toString("utf-8");
    assert.match(csv, /ALPHA/);
    assert.match(m.html, new RegExp(`/fleet-watch/${token}`));
    assert.match(sent.find((x) => x.to[0] === "owner@example.test")!.text, /NE PAS RECONTACTER/);
    assert.equal(fw.watchShips(fw.getWatch(token).id).length, 2);
    sent = [];
    meet(A, B, Date.now());
    await fw.scanFleetWatches();
    assert.equal(sent.length, 0);
  });

  it("prévient une seule fois d'une rencontre et d'une inscription", async () => {
    const t0 = Date.now() + 1_000;
    assert.equal(fw.confirmWatch(token, t0), "started");
    assert.equal(fw.confirmWatch(token, t0), "already");
    sent = [];
    const t1 = t0 + 3_600_000;
    meet(A, B, t1);
    meet(C, B, t1); // remorqueur : routine
    meet(A, B, t1 + 60_000, 51.95, 4.1); // à quai à Rotterdam
    raw
      .prepare("INSERT INTO sanctions_changes (source, source_id, kind, at, ship_name, imo) VALUES ('uksl','9','added',?,'ALPHA',?)")
      .run(t1, IMO_A);
    mailOk = false;
    await fw.scanFleetWatches(t1);
    assert.equal(sent.length, 0);
    mailOk = true;
    await fw.scanFleetWatches(t1 + 1);
    assert.equal(sent.length, 1);
    assert.match(sent[0].subject, /^2 updates/);
    assert.match(sent[0].text, /added to: UK/);
    assert.match(sent[0].text, /with BRAVO \(OFAC list\)/);
    assert.doesNotMatch(sent[0].html, /ALPHA <b>/);
    assert.match(sent[0].headers!["List-Unsubscribe"], /a=stop/);
    await fw.scanFleetWatches(t1 + 2);
    assert.equal(sent.length, 1);
  });

  it("une nouvelle flotte remplace l'ancienne sans prolonger la période", async () => {
    const end = fw.getWatch(token).expires_at;
    const r = await ask("ops@example.com", [String(B)]);
    assert.equal(fw.confirmWatch(r.token), "started");
    assert.equal(fw.getWatch(r.token).expires_at, end);
    assert.equal(fw.getWatch(token).end_reason, "replaced");
    token = r.token;
  });

  it("s'arrête seule, prévient, et n'offre pas une deuxième période", async () => {
    sent = [];
    const later = Date.now() + 31 * DAY;
    const r = await fw.scanFleetWatches(later);
    assert.equal(r.ended, 1);
    assert.match(sent[0].subject, /over/);
    await fw.scanFleetWatches(later + 1);
    assert.equal(sent.length, 1);
    const again = await ask("ops@example.com", [String(A)]);
    assert.equal(again.ok, true); // le CSV part quand même
    assert.equal(fw.confirmWatch(again.token), "used");
    assert.deepEqual(await ask("ops@example.com", [String(A)]), { ok: false, error: "limit" });
  });

  it("efface tout à la demande et n'enregistre rien si l'e-mail échoue", async () => {
    assert.equal(fw.deleteWatch(token), true);
    assert.equal(fw.getWatch(token), null);
    const n = () => raw.prepare("SELECT COUNT(*) n FROM fleet_watches").get().n;
    const avant = n();
    mailOk = false;
    assert.deepEqual(await ask("other@example.com", [String(A)]), { ok: false, error: "mail" });
    mailOk = true;
    assert.equal(n(), avant);
  });

  it("signale l'envoi en panne, puis son retour", async () => {
    const { mailReady, sendMail } = await import("../src/lib/mailer");
    const m = { to: "x@example.com", subject: "s", html: "h", text: "t" };
    mailOk = false;
    await sendMail(m);
    assert.equal(mailReady(), false);
    mailOk = true;
    await sendMail(m);
    assert.equal(mailReady(), true);
  });
});
