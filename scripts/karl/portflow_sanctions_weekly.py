#!/usr/bin/env python3
"""Post LinkedIn hebdomadaire « listes de sanctions » de Port Flow (mission M6 de Karl).

Mercredi 18h00 --preview : lit /sanctions-changes (7 derniers jours), fait
                           l'image et le texte, les range dans sanctions/<jeudi>/
                           et envoie l'aperçu à Laurent (e-mail avec l'image + ntfy).
Jeudi 08h30    --publish : publie ce qui a été préparé la veille, SAUF si Laurent
                           s'est envoyé entre-temps un e-mail dont l'objet
                           commence par « STOP PF ».

Texte = gabarit fixe, faits lus sur la page publique : aucune génération libre
sur le sujet sanctions. Les navires ajoutés sont nommés (ils sont listés) ; les
retirés sont seulement comptés, jamais nommés.
Essai sans rien envoyer : --preview --dry-run
"""

import argparse
import json
import subprocess
import sys
import time
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from portflow_visual_weekly import REPO, STOP_TAG, SELF_PREFIX, mail, push, stopped_since  # noqa: E402

ENABLED = False  # passe à True après validation de Laurent (premier post)
OUT = HERE / "sanctions"
LINK = "https://portflow.uk/sanctions-changes?src=li"
HASHTAGS = "#Sanctions #OFAC #Shipping #MaritimeCompliance #Tankers"
MAX_NAMED = 6

SHORT = {
    "OFAC": "OFAC",
    "EU vessel list": "EU",
    "UK Sanctions List": "UK",
    "UN Security Council": "UN",
}


def plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def and_join(items: list[str]) -> str:
    if len(items) <= 1:
        return "".join(items)
    return ", ".join(items[:-1]) + " and " + items[-1]


def by_list(d: dict) -> str:
    return ", ".join(f"{SHORT.get(k, k)} {v}" for k, v in d.items())


def build_text(s: dict) -> str:
    added, removed = s["added"], s["removed"]
    lines = [
        f"Sanctions lists, {s['period']}: "
        f"{plural(len(added), 'vessel', 'vessels')} added, {removed} removed."
    ]
    if added:
        lines.append("")
        lines.append("Added:")
        for a in added[:MAX_NAMED]:
            bits = [a["name"] or "name not given"]
            bits.append(f"IMO {a['imo']}" if a["imo"] else "no IMO in the list")
            bits.append(SHORT.get(a["list"], a["list"]) + (" (back on the list)" if a["relisted"] else ""))
            also = [SHORT.get(x, x) for x in a["alsoOn"]]
            row = "→ " + " · ".join(bits)
            if also:
                row += f", already on the {and_join(also)} list{'s' if len(also) > 1 else ''}"
            lines.append(row)
        if len(added) > MAX_NAMED:
            lines.append(f"→ and {len(added) - MAX_NAMED} more")
        n, k = len(added), s["alreadyElsewhere"]
        lines.append("")
        if k == 0:
            lines.append(
                "None of them was on another list we follow: one list named them first."
                if n > 1
                else "It was not on any other list we follow: one list named it first."
            )
        elif k == n:
            lines.append(
                "All of them were already on another list we follow."
                if n > 1
                else "It was already on another list we follow."
            )
        else:
            lines.append(
                f"{k} of the {n} {'was' if k == 1 else 'were'} already on another list we follow; "
                f"{'the other is' if n - k == 1 else 'the others are'} on none of them. "
                "Screening against one list only can miss a ship that the other lists do not name."
            )
    else:
        lines.append("")
        lines.append("No vessel was added to the OFAC, EU, UK or UN lists this week.")
    if removed:
        lines.append("")
        lines.append(
            f"{plural(removed, 'entry', 'entries')} left a list ({by_list(s['removedByList'])}). "
            "A removal means the entry left the list: we do not know why, and we do not name those ships."
        )
    lines.append("")
    lines.append(f"Every change, dated by the day we saw it, with the other lists that name each ship: {LINK}")
    lines.append("")
    lines.append(HASHTAGS)
    return "\n".join(lines)


def folder_for(publish_day: date) -> Path:
    return OUT / publish_day.isoformat()


def preview(dry: bool, publish_day: date) -> int:
    d = folder_for(publish_day)
    d.mkdir(parents=True, exist_ok=True)
    png = d / "card.png"
    r = subprocess.run(
        ["node", "scripts/render-sanctions-card.mjs", str(png), "--days", "7"],
        cwd=REPO, capture_output=True, text=True, timeout=120,
    )
    if r.returncode != 0:
        err = (r.stderr or r.stdout)[-600:]
        print("rendu impossible:", err)
        if not dry:
            mail(f"{SELF_PREFIX} Post sanctions PF : pas d'image cette semaine", err)
        return 1
    stats = json.loads(r.stdout.strip().splitlines()[-1])
    if not stats["added"] and not stats["removed"]:
        msg = "Aucun changement sur les quatre listes cette semaine : pas de post demain."
        print(msg)
        if not dry:
            mail(f"{SELF_PREFIX} Post sanctions PF : rien demain", msg)
        return 0
    text = build_text(stats)
    (d / "post.txt").write_text(text, encoding="utf-8")
    (d / "stats.json").write_text(json.dumps({**stats, "previewed_at": time.time()}), encoding="utf-8")
    print(text)
    if dry:
        print(f"\n[dry-run] image : {png}")
        return 0
    mail(
        f"{SELF_PREFIX} Post sanctions PF du {publish_day:%d/%m} 08h30",
        f"{text}\n\n----\nPublication le {publish_day:%d/%m} à 08h30.\n"
        f"Pour l'annuler : s'envoyer un e-mail avec l'objet « {STOP_TAG} ».",
        png,
    )
    push("Post sanctions PF demain 08h30", f"{len(stats['added'])} ajoutés · STOP PF pour annuler")
    return 0


def publish(dry: bool) -> int:
    d = folder_for(date.today())
    png, txt, st = d / "card.png", d / "post.txt", d / "stats.json"
    if not (png.exists() and txt.exists() and st.exists()):
        print("rien de préparé pour aujourd'hui")
        return 0
    if (d / "published.json").exists():
        print("déjà publié")
        return 0
    stats = json.loads(st.read_text(encoding="utf-8"))
    if stopped_since(stats["previewed_at"]):
        print("STOP PF reçu : pas de publication")
        if not dry:
            push("Post sanctions PF annulé", "STOP PF reçu")
        return 0
    text = txt.read_text(encoding="utf-8")
    if dry:
        print("[dry-run] publierait :\n", text)
        return 0
    from linkedin_video import crosspost_image

    alt = (
        f"Sanctions list changes, {stats['period']}: {len(stats['added'])} vessels added, "
        f"{stats['removed']} removed, with the names and IMO numbers of the vessels added "
        "and a chart of vessels added per week over the last 12 weeks."
    )
    ok, res = crosspost_image("portflow", text, str(png), image_alt=alt)
    (d / "published.json").write_text(json.dumps({"ok": ok, "res": res}), encoding="utf-8")
    print("publié" if ok else "échec", res)
    push("Post sanctions PF " + ("publié" if ok else "ÉCHEC"), str(res)[:180])
    if not ok:
        mail(f"{SELF_PREFIX} Post sanctions PF : échec de publication", str(res))
    return 0 if ok else 1


def main() -> int:
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--preview", action="store_true")
    g.add_argument("--publish", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true", help="ignorer ENABLED (essai manuel)")
    ap.add_argument("--today", action="store_true", help="aperçu pour une publication aujourd'hui")
    a = ap.parse_args()
    if not ENABLED and not (a.dry_run or a.force):
        print("désactivé (ENABLED = False)")
        return 0
    if a.preview:
        day = date.today() + timedelta(days=0 if a.today else 1)
        return preview(a.dry_run, day)
    return publish(a.dry_run)


if __name__ == "__main__":
    sys.exit(main())
