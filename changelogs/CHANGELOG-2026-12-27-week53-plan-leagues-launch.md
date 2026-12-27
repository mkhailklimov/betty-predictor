# 27 Dec 2026: week 53 plan (New Year round) + Facebook/YouTube league launch prep

## Week 53 (Mon 28 Dec 2026 to Sun 3 Jan 2027): Premier League, 1-3 January
The owner chose option B (the New Year round) over the 29-30 Dec midweek round and a big-match mix. Sheet Release2.1 rows 107-116 (Week_start 2026-12-28, note "club shields, New Year"). `publish 2026_53 --dry`: ok, no warnings. The Monday 28 Dec 00:00 UTC job publishes it (and closes week 52). All 20 clubs have crests.

| # | Kickoff UTC | Match | ESPN id |
|---|---|---|---|
| 1 | Fri 1 Jan 20:00 | Leeds v Everton | 401879182 |
| 2 | Sat 2 Jan 12:30 | Brighton v Man Utd | 401878728 |
| 3 | Sat 2 Jan 15:00 | Arsenal v Ipswich | 401879185 |
| 4 | Sat 2 Jan 15:00 | Brentford v Crystal Palace | 401879184 |
| 5 | Sat 2 Jan 15:00 | Liverpool v Coventry | 401879181 |
| 6 | Sat 2 Jan 15:00 | Forest v Fulham | 401879179 |
| 7 | Sat 2 Jan 15:00 | Sunderland v Hull | 401879178 |
| 8 | Sat 2 Jan 17:30 | Bournemouth v Aston Villa | 401878729 |
| 9 | Sun 3 Jan 14:00 | Chelsea v Newcastle | 401879183 |
| 10 | Sun 3 Jan 16:30 | Man City v Tottenham | 401879180 |

- ISO weeks across the new year: Mon 28 Dec = 2026_53, Mon 4 Jan = 2027_01 (worker isoWeekId, checked). Week 53 closes on Mon 4 Jan.
- The forecast video draft (scripts/reels/weeks/2026_53.json) is on the 29-30 Dec round: switch its events to the ids above and re-run week_data.py before rendering.
- Week 52 prizes (250/100/100) are set by hand after it closes on Mon 28 Dec (the cron awards 100/50): check ties first.

## Flow from Facebook and YouTube (4acacc3, dev)
Two links per platform:
- Telegram (players who have it): `https://t.me/bettyscores_bot/app?startapp=league_facebook` / `...league_youtube`. Already worked: register with ref_source league_<id>, join, open the League tab.
- Web, NEW (players without Telegram, or who tap a link in the browser): `https://app.bettyscores.com/?league=facebook` / `?league=youtube`. The site makes the guest session (ref_source league_<id>), joins the league, and opens the league page. "Open in Telegram" carries the league, and the guest merge moves the membership to the Telegram account.
- Checked on dev with a mocked API (guest created with ref=league_facebook, join sent with the guest token, Betty Facebook page shown, screen at 3x). The real join needs the league rows (migration 0013).
- Note: a web guest is ranked (and can win) only after choosing a nickname; Stars go to Telegram accounts only.

## Launch tomorrow (Mon 28 Dec), on the owner's go
1. `bash scripts/betty-admin.sh migrate cf-worker/migrations/0013_leagues_facebook_youtube.sql` (live DB: the rows show at once).
2. Deploy the live app from a clean worktree of origin/main (the web league link 4acacc3; crests are already live, checked 200).
3. Check: Leagues tab lists Betty Facebook and Betty YouTube; GET /api/leagues returns 3 leagues.
4. Test both links (owner's account is in no league? If it joins, delete the test membership afterwards).
5. Put the links in the Facebook page / YouTube channel and the video descriptions.
