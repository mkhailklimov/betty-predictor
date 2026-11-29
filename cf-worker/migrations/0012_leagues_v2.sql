-- Release 2.3: Leagues v2 (owner's design, 29 Nov). Players apply to a league, the
-- league admin approves or declines. The admin's own link still joins directly.
--
-- ADDITIVE ONLY. Release 2.2 ignores the new column and table.

ALTER TABLE leagues ADD COLUMN admin_user_id TEXT;   -- users.id of the league admin

CREATE TABLE IF NOT EXISTS league_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  league_id   TEXT NOT NULL REFERENCES leagues(id),
  user_id     TEXT NOT NULL,                    -- users.id of the player who applies
  status      TEXT NOT NULL DEFAULT 'pending',  -- pending / approved / declined / cancelled
  created_at  TEXT DEFAULT (datetime('now')),
  decided_at  TEXT,
  decided_by  TEXT                              -- users.id of the admin who decided
);
CREATE INDEX IF NOT EXISTS idx_league_requests_league ON league_requests (league_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_league_requests_one_pending
  ON league_requests (league_id, user_id) WHERE status = 'pending';

-- Master League admin: Arvin (Th7Arvin)
UPDATE leagues SET admin_user_id = (
  SELECT id FROM users WHERE username = 'Th7Arvin' AND merged_into IS NULL LIMIT 1
) WHERE id = 'master' AND admin_user_id IS NULL;
