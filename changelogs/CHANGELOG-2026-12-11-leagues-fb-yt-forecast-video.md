# 11 Dec 2026: Betty Facebook + Betty YouTube leagues (planned), weekly forecast video (built)

## 1. Two leagues, season from week 53 (Mon 28 Dec)

Owner, 11 Dec: two more leagues for our own audiences, named **Betty Facebook** and **Betty YouTube**, planned for the week of 28 Dec.

- `cf-worker/migrations/0013_leagues_facebook_youtube.sql`: two rows in `leagues` (ids `facebook`, `youtube`, season_start_week `2026_53`). Data only, uses the 0009 tables, no code change: the Leagues tab reads the name and start week from the row and shows "Season starts Mon 28 Dec" (checked: `weekStartLabel('2026_53')` = Mon 28 Dec; 2026 has 53 ISO weeks).
- **NOT APPLIED.** Dev and live share `betty-db`, so the rows show in the live Leagues tab (empty) the moment they are inserted. Read-only check today: `leagues` holds only `master` (78 members); migration 0012 (leagues v2) is not applied either.
- Apply on the owner's go, a few days before 28 Dec so the join links can go into the video descriptions:
  `cd cf-worker && npx wrangler d1 execute betty-db --remote --file migrations/0013_leagues_facebook_youtube.sql`
- Join links: `t.me/bettyscores_bot/app?startapp=league_facebook`, `t.me/bettyscores_bot/app?startapp=league_youtube`. Dev bot test: `t.me/betty_worldcup2026_bot/Betty?startapp=league_facebook`; afterwards delete the owner's test membership (as with the Master League).
- One league per player: a Master League member cannot also join these.
- Crests: prompts in `design/prompts/league-crests.md` (platform colours only, no platform logos). Save as `frontend/public/leagues/facebook.png` / `youtube.png`, bump CREST_VERSION, dev 3x check, deploy.
- Open: league admin (needs 0012 / release 2.3), so for now joining is by link only.

## 2. Weekly forecast video + shorts (from week 53)

Owner, 11 Dec: a 3-5 min video with forecasts for every match of the week, based on analytics, then 2-3 shorts on the top clubs. Look: all three mixed (broadcast analysis, tactics board, text-led). Sound: music + on-screen text, no voice. Start with the week of 28 Dec.

Built (`scripts/reels/`):
- `week_data.py`: ESPN only, no keys. Table, last five, home/away record, top scorer, last line-up + formation, three facts and one opening question per match. Forecast = Poisson model on this season's league goals (attack/defence at home and away, shrunk toward the league average). **Betty pick** = the score with the most expected Betty points (3 exact, 1 result), not just the most likely score. Bookmaker win/draw/win added automatically when ESPN carries odds (usually a few days before).
- `week_video.html` + `week_video.js`: scenes drawn frame by frame, Betty colours (#0d0d0d, #ECF39E, #90A955), Betty's own club crests, Bahnschrift. Per match: question (text-led, 3.6 s) -> analyst panel (8.5 s) -> tactics board with last XIs and top scorer runs (5.5 s) -> numbers + Betty pick (5 s). Long video adds intro, table, and the picks summary with the call to action. No cartoons, no bouncing, no confetti (23 Nov verdict).
- `make_week_video.py`: long 16:9 (1920x1080) + one 9:16 short (1080x1920, ~32 s) per match in `shorts`. `--stills <dir>` for check frames, `--music track.mp3` for a music bed (fade in/out), `--short <event id>` for one short.

Draft week 53 = the full Premier League round of 29-30 Dec (`scripts/reels/weeks/2026_53.json`, 10 matches; January fixtures are not ingested yet). Shorts: Fulham v Arsenal, Aston Villa v Liverpool, Everton v Man City. Pilot render: 4:10 long + 3 shorts, silent (in `reels/2026_53/`, not in git).

Before it goes out (week 53):
1. Owner confirms the week 53 matches (sheet) -> update `events` / `shorts` in the week file.
2. Owner picks a music track (licensed for YouTube/Facebook, e.g. YouTube Audio Library).
3. ~27 Dec: re-run `week_data.py` (table and form change after the 26-27 Dec round), check stills, render with `--music`.
4. Video descriptions carry the league join links (needs step 1 of the leagues part applied).

Commands:
```
python scripts/reels/week_data.py scripts/reels/weeks/2026_53.json
python scripts/reels/make_week_video.py scripts/reels/weeks/2026_53.data.json --stills <dir>
python scripts/reels/make_week_video.py scripts/reels/weeks/2026_53.data.json --music <track.mp3>
```

## 11 Dec evening: league crests done, DEV
- Owner's designs (Master League as reference): Betty Facebook = knight's visored helmet over an open book, navy/royal blue + white; Betty YouTube = white castle with a tall chimney tower on red, black banner.
- Originals kept in design/league/betty-{facebook,youtube}-original.png. Banner lettered in Old English Text (C:/Windows/Fonts/OLDENGL.TTF), white, centred between the fleurs; white background flood-cut; full size in design/league/*-crest.png, 512px in frontend/public/leagues/{facebook,youtube}.png. Leagues tab CREST_VERSION 2026-12-11a. Commit f3fef9b.
- Dev app deployed from a clean worktree. Checked at 3x with mocked leagues (the rows are not in the DB yet): list shows all three crests; Betty YouTube page shows the crest and "Season starts Mon 28 Dec".
- Note: in Old English Text the capital Y is ornate ("YouTube" can read oddly at small size). Owner to judge.
- LIVE: deploy the app together with migration 0013 (crests are unused until the rows exist).

## Owner decision, 11 Dec
- Crests approved as they are ("YouTube" lettering stays).
- Add the leagues in the week of 28 Dec: on Mon 28 Dec, in this order: (1) `bash scripts/betty-admin.sh migrate cf-worker/migrations/0013_leagues_facebook_youtube.sql`, (2) deploy the app from a clean worktree of main (league crests f3fef9b; keep the owner's uncommitted work out), (3) check the live Leagues tab shows both crests, (4) put the join links in the week 53 video descriptions.
