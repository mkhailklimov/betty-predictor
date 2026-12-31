-- 0014 (31 Dec 2026): Facebook / Google login for browser players.
-- provider = 'facebook' | 'google' (column from 0007), provider_uid = that account's id.
-- The player stays a browser guest (tg_id 'guest:...'): Stars still need Telegram.
ALTER TABLE users ADD COLUMN provider_uid TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_provider_uid ON users(provider, provider_uid) WHERE provider_uid IS NOT NULL;
