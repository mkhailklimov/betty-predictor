-- Two more leagues for Betty's own audiences (owner, 11 Dec 2026):
--   Betty Facebook  (players who come from the Facebook page / ref=facebook)
--   Betty YouTube   (players who come from the YouTube channel / ref=youtube)
-- Season starts with week 2026_53 = Mon 28 Dec 2026 (2026 has 53 ISO weeks).
--
-- DATA ONLY, uses the 0009 tables. NOT APPLIED YET: dev and live share the D1
-- database betty-db, so these rows appear in the live Leagues tab (empty) the
-- moment they are inserted. Apply when the owner says go, e.g. a few days before
-- 28 Dec so the join links can go into the video descriptions:
--   npx wrangler d1 execute betty-db --remote --file migrations/0013_leagues_facebook_youtube.sql
--
-- Join links (one league per player):
--   t.me/bettyscores_bot/app?startapp=league_facebook
--   t.me/bettyscores_bot/app?startapp=league_youtube
-- Crests: frontend/public/leagues/facebook.png and youtube.png (the tab hides a missing crest).

INSERT OR IGNORE INTO leagues (id, name, season_start_week) VALUES ('facebook', 'Betty Facebook', '2026_53');
INSERT OR IGNORE INTO leagues (id, name, season_start_week) VALUES ('youtube',  'Betty YouTube',  '2026_53');
