/**
 * Data briefs — short, dated, sourced posts that cross a real Port Flow signal
 * with the maritime news. Figures here are FROZEN at authoring time (a brief is
 * a point-in-time snapshot, like a press clipping) — never auto-updated. The
 * live, current figures for composing the NEXT post live on /news/signals.
 *
 * Integrity rules (see audit §4.6):
 *  - Only publish what the data genuinely supports. One solid brief beats five
 *    shaky ones.
 *  - Describe the observable, never the intent ("AIS off 14h off X", not
 *    "vessel X is evading sanctions"). Add a disclaimer where relevant.
 *  - Date and keep everything — the archive is the long-term asset.
 */

export interface BriefStat {
  label: string;
  value: string;
  sub?: string;
}

export interface Brief {
  slug: string;
  title: string;
  dek: string;
  /** ISO date, e.g. "2026-06-12". */
  publishedAt: string;
  tags: string[];
  /** "The news" — 1-3 short paragraphs of context. */
  event?: string[];
  eventSource?: { label: string; url: string };
  /** Lead-in to the data section. */
  dataIntro?: string;
  /** Frozen figures captured from the live signals at authoring time. */
  stats?: BriefStat[];
  /** "What it implies" — 1-2 short paragraphs for a trader / charterer. */
  implication?: string[];
  /** Copy-paste-ready LinkedIn line. */
  punchline: string;
  disclaimer?: string;
  /** Correction datée, affichée en tête du brief ; la ligne à copier disparaît. */
  correction?: string;
}

export const BRIEFS: Brief[] = [
  {
    slug: "singapore-anchor-share-july-2026",
    title: "At Singapore, half the ships we track are sitting at anchor: 69 of 142",
    dek: "A live snapshot of Port Flow's Singapore port view: 69 of the 142 vessels we're currently tracking there are at anchor — 49%. At the world's busiest transshipment and bunkering hub, that's a lot of steel waiting rather than working.",
    publishedAt: "2026-07-30",
    tags: ["congestion", "singapore"],
    event: [
      "Singapore is the pivot of Asian shipping — the top bunkering port and a transshipment giant. When ships pile up at anchor there, schedules slip across the region.",
      "Right now, Port Flow's live view of the Singapore port area shows nearly half the vessels we track at anchor rather than alongside a berth.",
    ],
    dataIntro: "Live snapshot — Port Flow's Singapore port view:",
    stats: [
      { label: "At anchor", value: "69 vessels", sub: "not at berth" },
      { label: "Total tracked in port", value: "142 vessels", sub: "Singapore port view" },
      { label: "Share at anchor", value: "49%", sub: "live · 30 Jul 2026" },
    ],
    implication: [
      "For a charterer or trader, anchor time is the tell: berth delays, demurrage exposure, cargo timing slipping. A ~50% anchor share is worth a second look before you commit a laycan.",
      "It's a live number — check it yourself on the desk.",
    ],
    punchline:
      "Right now at Singapore: 69 of the 142 vessels we're tracking in the port are at anchor — 49% waiting, not at berth. Live congestion, on the desk. portflow.uk",
    disclaimer:
      'Snapshot figures, dated 30 July 2026, for the vessels Port Flow tracks within its Singapore port area (public AIS). "At anchor" is the vessel\'s anchored navigation state — a proxy for waiting, distinct from berthed. It is not a count of the entire Singapore anchorage.',
  },
  {
    slug: "predicted-vs-broadcast-eta-june-2026",
    title: "Withdrawn: our June 2026 ETA accuracy figures",
    dek: "This brief compared our predicted ETA with the crew's own at Rotterdam. We no longer stand behind the comparison; the original text is kept below for the record.",
    publishedAt: "2026-06-12",
    tags: ["eta", "benchmark"],
    correction:
      "Correction, 1 December 2026: these figures are withdrawn. Our number used the last prediction before arrival, often made minutes before, against a crew ETA that could be much older, on a sample that included inland traffic and covered less than the 30 days stated. Please do not quote them. The benchmark is being rebuilt: portflow.uk/precision",
    event: [
      "Every tanker broadcasts an ETA in its AIS message — typed in by the crew. Desks lean on it for berth planning, demurrage and cargo timing, even though everyone knows it drifts.",
      "We measured how far. For every voyage that actually closed at Rotterdam in the last 30 days, we compared two ETAs against the real arrival: ours, and the ship's own broadcast.",
    ],
    eventSource: { label: "the live benchmark", url: "https://portflow.uk/precision" },
    dataIntro: "Mean absolute error, same 371 closed voyages, last 30 days:",
    stats: [
      { label: "Port Flow predicted ETA", value: "2.8 h", sub: "mean absolute error" },
      { label: "Broadcast (crew) ETA", value: "32.8 h", sub: "same voyages" },
      { label: "Sample", value: "371 voyages", sub: "Rotterdam · 30 days" },
    ],
    implication: [
      "On a single voyage that's the difference between holding a berth slot and missing it — and between budgeting demurrage and eating it.",
      "We're not asking you to take our word for it: the number is published and updates as voyages close. Check it yourself.",
    ],
    punchline:
      "We checked our predicted ETA against the ship's own broadcast ETA over 371 closed voyages at Rotterdam: 2.8 h average error vs 32.8 h. We publish the number, updated as voyages close. portflow.uk/precision",
    disclaimer:
      "Both figures are mean absolute error on the same voyage set; broadcast ETAs more than 7 days off (AIS sentinel/placeholder values) are excluded from both. Public AIS, Rotterdam, 30-day window — snapshot dated 12 June 2026.",
  },
  {
    slug: "introducing-data-briefs",
    title: "Port Flow data briefs: the numbers behind the maritime news",
    dek: "Each brief crosses a real Port Flow signal with the story you're already reading — port congestion, chokepoint transits, AIS gaps, ETA accuracy. Observed, dated, sourced.",
    publishedAt: "2026-06-12",
    tags: ["about"],
    event: [
      "The maritime headlines tell you something happened. They rarely tell you what the data underneath is doing — how many vessels are actually waiting, how many transits a strait saw this week, how far off the declared ETAs really are.",
      "That's the gap these briefs fill. Port Flow already computes those signals live across 51 ports and 13 chokepoints. Each brief takes one of them, ties it to the news, and states the number — nothing inflated, nothing inferred.",
    ],
    dataIntro: "What you'll find in every brief:",
    stats: [
      { label: "The signal", value: "One real figure", sub: "congestion, transits, AIS gaps, ETA error" },
      { label: "The context", value: "Tied to the news", sub: "with a link to the source" },
      { label: "The method", value: "Open & dated", sub: "observable only — never intent" },
    ],
    implication: [
      "If you trade, charter, insure or screen tankers, the point is simple: you can check the number yourself, on a live desk, in one click — no signup.",
    ],
    punchline:
      "We're publishing data briefs — the real numbers behind maritime headlines: port congestion, chokepoint transits, AIS gaps, ETA accuracy. Observed, dated, sourced. portflow.uk/news",
    disclaimer:
      "Coverage is public AIS; where it's thin (parts of the Med and the Gulf), we say so rather than overstate. We describe what the data shows, not why.",
  },
];

export function listBriefs(): Brief[] {
  return [...BRIEFS].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export function getBrief(slug: string): Brief | undefined {
  return BRIEFS.find((b) => b.slug === slug);
}
