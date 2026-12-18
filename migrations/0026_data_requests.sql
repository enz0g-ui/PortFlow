-- Demandes laissées sur les formulaires « Tell us what you follow ».
-- La demande est enregistrée avant tout envoi ; notified_at reste vide tant
-- que l'avis au propriétaire n'est pas parti, et l'envoi est retenté.
CREATE TABLE IF NOT EXISTS data_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  topic TEXT,
  source TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  notified_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_data_requests_created ON data_requests(created_at);
