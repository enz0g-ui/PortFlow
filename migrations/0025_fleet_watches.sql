-- Surveillance gratuite de 30 jours d'une flotte vérifiée sur /brief/screen.
-- L'e-mail est saisi par le visiteur ; rien ne démarre avant sa confirmation.
CREATE TABLE IF NOT EXISTS fleet_watches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  no_contact INTEGER NOT NULL DEFAULT 0,  -- 1 = ne veut pas être recontacté
  created_at INTEGER NOT NULL,
  confirmed_at INTEGER,
  expires_at INTEGER,
  ended_at INTEGER,
  end_reason TEXT,                        -- 'expired' | 'stopped' | 'replaced'
  alerts_sent INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_fleet_watches_email ON fleet_watches(email);

CREATE TABLE IF NOT EXISTS fleet_watch_ships (
  watch_id INTEGER NOT NULL,
  mmsi INTEGER,
  imo INTEGER,
  name TEXT
);
CREATE INDEX IF NOT EXISTS idx_fleet_watch_ships ON fleet_watch_ships(watch_id);

-- Événements déjà signalés (changement de liste, rencontre).
CREATE TABLE IF NOT EXISTS fleet_watch_sent (
  watch_id INTEGER NOT NULL,
  ref TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (watch_id, ref)
);
