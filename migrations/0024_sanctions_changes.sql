-- Journal des changements de listes de sanctions (ajout, retrait, retour,
-- changement de nom / pavillon / IMO). En ajout seul.
CREATE TABLE IF NOT EXISTS sanctions_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  source_id TEXT NOT NULL,
  kind TEXT NOT NULL,              -- 'added' | 'removed' | 'relisted' | 'changed'
  field TEXT,                      -- kind = 'changed' : ship_name | flag | imo
  before TEXT,
  after TEXT,
  at INTEGER NOT NULL,             -- date de NOTRE relevé, pas de la décision
  version_id INTEGER,
  ship_name TEXT,
  imo INTEGER,
  mmsi INTEGER,
  flag TEXT,
  regime TEXT,
  listed_on INTEGER,
  backfilled INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sanctions_changes_at ON sanctions_changes(at);
CREATE INDEX IF NOT EXISTS idx_sanctions_changes_imo ON sanctions_changes(imo);

-- Reprise de l'existant. Le premier relevé de chaque liste est une base, pas
-- des ajouts. Un navire qui change de numéro de dossier dans la même liste
-- n'est ni un ajout ni un retrait.
INSERT INTO sanctions_changes
  (source, source_id, kind, at, ship_name, imo, mmsi, flag, regime, listed_on, backfilled)
SELECT s.source, s.source_id, 'added', s.first_seen_at, s.ship_name, s.imo, s.mmsi, s.flag, s.regime, s.listed_on, 1
FROM sanctioned_vessels s
WHERE s.source IN ('uksl', 'ofac', 'un_sc', 'eu_vessels')
  AND s.first_seen_at > (SELECT MIN(v.fetched_at) + 86400000 FROM sanctions_list_versions v WHERE v.source = s.source AND v.ok = 1)
  AND NOT EXISTS (
    SELECT 1 FROM sanctioned_vessels o
    WHERE o.source = s.source AND o.imo = s.imo AND o.id <> s.id
      AND o.first_seen_at < s.first_seen_at
      AND (o.delisted_at IS NULL OR o.delisted_at >= s.first_seen_at - 86400000));

INSERT INTO sanctions_changes
  (source, source_id, kind, at, ship_name, imo, mmsi, flag, regime, listed_on, backfilled)
SELECT s.source, s.source_id, 'removed', s.delisted_at, s.ship_name, s.imo, s.mmsi, s.flag, s.regime, s.listed_on, 1
FROM sanctioned_vessels s
WHERE s.source IN ('uksl', 'ofac', 'un_sc', 'eu_vessels')
  AND s.delisted_at > (SELECT MIN(v.fetched_at) + 86400000 FROM sanctions_list_versions v WHERE v.source = s.source AND v.ok = 1)
  AND NOT EXISTS (
    SELECT 1 FROM sanctioned_vessels o
    WHERE o.source = s.source AND o.imo = s.imo AND o.id <> s.id
      AND o.first_seen_at <= s.delisted_at + 86400000
      AND (o.delisted_at IS NULL OR o.delisted_at > s.delisted_at));
