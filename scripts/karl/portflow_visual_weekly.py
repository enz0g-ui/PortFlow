#!/usr/bin/env python3
"""Post LinkedIn visuel hebdomadaire Port Flow (mission M5 de Karl).

Lundi 18h00  --preview : génère l'image de la toile (lue sur la landing
                         publique, déjà anonymisée) + le texte, les range dans
                         visual/<date>/ et envoie l'aperçu à Laurent (e-mail
                         avec l'image + ntfy).
Mardi 08h30  --publish : publie ce qui a été préparé la veille, SAUF si Laurent
                         s'est envoyé entre-temps un e-mail dont l'objet
                         commence par « STOP PF ».

Textes = gabarits fixes, chiffres lus sur le site : aucune génération libre
sur le sujet sanctions (cf. claude-karl-missions.md, règles permanentes).
Essai sans rien envoyer : --preview --dry-run
"""

import argparse
import email
import email.utils
import imaplib
import json
import smtplib
import subprocess
import sys
import time
import urllib.request
from datetime import date, datetime, timedelta
from email.header import decode_header, make_header
from email.mime.image import MIMEImage
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

ENABLED = True  # validé par Laurent le 07/12/2026 (1er post le 08/12)
REPO = Path.home() / "portflow-staging"  # contient scripts/render-web-card.mjs
OUT = HERE / "visual"
CREDS = "/home/enz0g/.config/linkedin-bot/gmail_creds.json"
NTFY_TOPIC = "portflow-ais-lg-x7k3m9"
STOP_TAG = "STOP PF"
SELF_PREFIX = "[Karl]"
MIN_SHIPS_MET = 5  # en dessous, l'image ne dit rien : pas de post
LINK = "https://portflow.uk/?src=li"
HASHTAGS = "#Sanctions #Tankers #Shipping #MaritimeCompliance #AIS"

KIND = {
    "Crude": "crude tanker",
    "Product": "product tanker",
    "Chemical": "chemical tanker",
    "Lng": "LNG carrier",
    "Lpg": "LPG carrier",
}


def listed_sentence(n: int) -> str:
    if n == 0:
        return "None of them is on a sanctions list today."
    if n == 1:
        return "One of them is on a sanctions list today, named in red."
    return f"{n} of them are on a sanctions list today, named in red."


# Trois gabarits en rotation (semaine ISO). Chiffres et nature du navire
# viennent de la landing ; rien d'autre n'est affirmé sur ces navires.
TEMPLATES = [
    """A sanctions check looks at one ship. Exposure lives in the ships around it.

This is one {kind} over the last 90 days, from our AIS coverage:
→ {met} ships it met at sea
→ {second} more that those ships met afterwards

{listed} Many contacts at sea are routine: bunkering, lightering, waiting at anchor. You only know which ones aren't if you can see them all, and check each name against OFAC, UK, UN and EU lists.

Ships not on a list are shown by type and flag only.

Live version, refreshed every 30 minutes: {link}

{tags}""",
    """{met} ships met one {kind} at sea in the last 90 days. {second} more met those ships next.

A list check stops at the first name. A compliance team needs the web around it: who sat alongside whom, and how often.

{listed}

Ships not on a list are shown by type and flag only. The live web: {link}

{tags}""",
    """Picture of the week: one {kind}, its contacts at sea, and their contacts.

→ {met} direct · {second} one step further
{listed}

Every vessel record on Port Flow draws this web from our AIS coverage (Baltic, North Sea, 13 chokepoints) and checks each ship against OFAC, UK, UN and EU lists.

Ships not on a list are shown by type and flag only. See it live: {link}

{tags}""",
]


def build_text(stats: dict, day: date) -> str:
    kind_key = (stats.get("centerLabel") or "").split("·")[0].strip()
    kind = KIND.get(kind_key, "ship")
    # +1 : la semaine 50 (1er post validé, 08/12/2026) prend le gabarit 1.
    tpl = TEMPLATES[(day.isocalendar()[1] + 1) % len(TEMPLATES)]
    return tpl.format(
        kind=kind,
        met=stats["shipsMet"],
        second=stats["secondRing"],
        listed=listed_sentence(stats["listed"]),
        link=LINK,
        tags=HASHTAGS,
    )


def push(title: str, body: str) -> None:
    try:
        req = urllib.request.Request(
            "https://ntfy.sh/" + NTFY_TOPIC,
            data=body.encode("utf-8"),
            headers={"Title": title, "Tags": "frame_with_picture"},
        )
        urllib.request.urlopen(req, timeout=10)
    except Exception as e:  # noqa: BLE001
        print("[ntfy] echec:", e)


def mail(subject: str, body: str, image: Path | None = None) -> None:
    creds = json.load(open(CREDS))
    msg = MIMEMultipart()
    msg["Subject"] = subject
    msg["From"] = creds["email"]
    msg["To"] = creds["email"]
    msg.attach(MIMEText(body, "plain", "utf-8"))
    if image:
        part = MIMEImage(image.read_bytes(), name=image.name)
        msg.attach(part)
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=25) as s:
        s.login(creds["email"], creds["app_password"])
        s.sendmail(creds["email"], creds["email"], msg.as_string())


def stopped_since(ts: float) -> bool:
    """Laurent s'est-il envoyé « STOP PF » depuis l'aperçu ?"""
    creds = json.load(open(CREDS))
    M = imaplib.IMAP4_SSL("imap.gmail.com", 993)
    M.login(creds["email"], creds["app_password"])
    M.select("INBOX")
    since = (datetime.fromtimestamp(ts) - timedelta(days=1)).strftime("%d-%b-%Y")
    typ, data = M.search("UTF-8", f'(SUBJECT "{STOP_TAG}" SINCE {since})')
    for i in data[0].split():
        typ, d = M.fetch(i, "(BODY.PEEK[HEADER])")
        msg = email.message_from_bytes(d[0][1])
        subject = str(make_header(decode_header(msg.get("Subject", "")))).strip()
        if SELF_PREFIX in subject:
            continue
        head = subject
        for pre in ("re:", "fwd:", "fw:", "tr:"):
            while head.lower().startswith(pre):
                head = head[len(pre):].strip()
        if not head.upper().startswith(STOP_TAG):
            continue
        when = email.utils.parsedate_to_datetime(msg.get("Date"))
        if when.timestamp() >= ts:
            return True
    return False


def folder_for(publish_day: date) -> Path:
    return OUT / publish_day.isoformat()


def preview(dry: bool) -> int:
    publish_day = date.today() + timedelta(days=1)
    d = folder_for(publish_day)
    d.mkdir(parents=True, exist_ok=True)
    png = d / "card.png"
    r = subprocess.run(
        ["node", "scripts/render-web-card.mjs", str(png)],
        cwd=REPO, capture_output=True, text=True, timeout=120,
    )
    if r.returncode != 0:
        err = (r.stderr or r.stdout)[-600:]
        print("rendu impossible:", err)
        if not dry:
            mail(f"{SELF_PREFIX} Post visuel PF : pas d'image cette semaine", err)
        return 1
    stats = json.loads(r.stdout.strip().splitlines()[-1])
    if stats["shipsMet"] < MIN_SHIPS_MET:
        msg = f"Toile trop maigre ({stats['shipsMet']} navires) : pas de post demain."
        print(msg)
        if not dry:
            mail(f"{SELF_PREFIX} Post visuel PF : rien demain", msg)
        return 0
    text = build_text(stats, publish_day)
    (d / "post.txt").write_text(text, encoding="utf-8")
    (d / "stats.json").write_text(
        json.dumps({**stats, "previewed_at": time.time()}), encoding="utf-8"
    )
    print(text)
    if dry:
        print(f"\n[dry-run] image : {png}")
        return 0
    mail(
        f"{SELF_PREFIX} Post visuel PF de demain 08h30",
        f"{text}\n\n----\nPublication demain {publish_day:%d/%m} à 08h30.\n"
        f"Pour l'annuler : s'envoyer un e-mail avec l'objet « {STOP_TAG} ».",
        png,
    )
    push("Post visuel PF demain 08h30", f"{stats['shipsMet']} navires · STOP PF pour annuler")
    return 0


def publish(dry: bool) -> int:
    d = folder_for(date.today())
    png, txt, st = d / "card.png", d / "post.txt", d / "stats.json"
    if not (png.exists() and txt.exists() and st.exists()):
        print("rien de préparé pour aujourd'hui")
        return 0
    stats = json.loads(st.read_text(encoding="utf-8"))
    if (d / "published.json").exists():
        print("déjà publié")
        return 0
    if stopped_since(stats["previewed_at"]):
        print("STOP PF reçu : pas de publication")
        if not dry:
            push("Post visuel PF annulé", "STOP PF reçu")
        return 0
    text = txt.read_text(encoding="utf-8")
    if dry:
        print("[dry-run] publierait :\n", text)
        return 0
    from linkedin_video import crosspost_image

    alt = (
        f"Network diagram: one {KIND.get(stats['centerLabel'].split('·')[0].strip(), 'ship')} "
        f"at the centre, {stats['shipsMet']} ships met at sea around it, "
        f"{stats['secondRing']} more on an outer ring. Ships not on a sanctions list "
        "are labelled by type and flag only."
    )
    ok, res = crosspost_image("portflow", text, str(png), image_alt=alt)
    (d / "published.json").write_text(json.dumps({"ok": ok, "res": res}), encoding="utf-8")
    push("Post visuel PF " + ("publié" if ok else "ÉCHEC"), str(res)[:180])
    if not ok:
        mail(f"{SELF_PREFIX} Post visuel PF : échec de publication", str(res))
    return 0 if ok else 1


def main() -> int:
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--preview", action="store_true")
    g.add_argument("--publish", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true", help="ignorer ENABLED (essai manuel)")
    a = ap.parse_args()
    if not ENABLED and not (a.dry_run or a.force):
        print("désactivé (ENABLED = False)")
        return 0
    return preview(a.dry_run) if a.preview else publish(a.dry_run)


if __name__ == "__main__":
    sys.exit(main())
