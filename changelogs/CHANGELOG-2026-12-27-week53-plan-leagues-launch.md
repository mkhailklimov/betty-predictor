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

## Live Champions table (624a377, dev)
Owner, 27 Dec: "refresh the Champions tab at midnight, so we may compete in live mode".
- Worker: every night at 00:00 Belgrade time (the hourly cron checks the Belgrade hour, so it follows summer time) `scoreFinishedCards` scores this week's cards whose match is final (the same ESPN 90-minute score the Monday close uses), then rebuilds the marts. It never closes the week or awards Stars: Monday 00:00 UTC still does that.
- API: `/api/champions?live=1` returns this week's table plus `scored` / `total` / `updated_at`. The plain `/api/champions` (last finished week) is unchanged.
- App: the Champions tab has a "Last round" / "This week" switch (red live dot). It opens on This week once a match of the current week is scored; with nothing scored yet it shows a short note instead of a table of zeros. No Stars column in the live view.
- Side effect: a card shows its result and points from the morning after the match, not from Monday.
- Checked: the dev API (real data) returns week 2026_52 with 0 of 10 scored (Boxing Day results are scored on Monday); screens at 3x with mocked data.
- LIVE: deploy the worker + app on the owner's go (can go with tomorrow's league launch). The first nightly run is then at 00:00 the next night.
- Owner, 27 Dec: live mode goes out with tomorrow's launch. The launch deploy = migration 0013 + live worker (624a377) + live app (4acacc3 web league link + 624a377 live Champions), all from a clean worktree of origin/main.

## 28 Dec: week 52 prizes corrected, live table rule

- Week 52 (Boxing Day) closed by the Monday cron; no ties in the top 3. The cron's default 100/50 were corrected by SQL to the Boxing Day prizes: 1st KimEli_Stay 250, 2nd ReallRami 100, 3rd urbanflik 100 (new row). All `owed`, note "Boxing Day prize".
- Rule (owner): mid-week updates only after the matches have ended. `scoreFinishedCards` now skips the night if any card of the week has kicked off and is not final; the next midnight takes it. Week 53: no matches 28-31 Dec, so the first switch is **2 Jan 00:00 CET** (after Leeds v Everton, 1 Jan 21:00 CET).
- Champions notes in the app reworded to match. Goes live with the launch deploy.

## 28 Dec: launch done

- Owner: "start deploy facebook and youtube leagues".
- Migration 0013 applied: Betty Facebook and Betty YouTube in `leagues` (season 2026_53).
- Live worker deployed from a clean worktree of origin/main 299deb3 (version cc1f9906): live Champions with the matches-ended rule.
- Live app deployed from the same tree (bundle index-CFjUxa9e.js): web league link (?league=) and the Champions live/last toggle.
- Checked on live: crests 200; /api/champions?live=1 = week 2026_53, 0/10 scored. Web links ?league=facebook and ?league=youtube tested in headless Edge: guest created, joined, league page shown. The two test guests and their memberships were deleted afterwards.
- Week 52 payout list sent by the bot to @bettyscores (message 340): 250 + 100 + 100 = 450 Stars.

## 29 Dec: trust poster, week 52 congratulations

- Arvin's feedback: some players think the prizes are fake. Answer: a "Stars paid" poster (2,400+ Stars, 15 winners, paid since July) built from the owner's gift screenshots. The files are kept locally in C:/Users/mihel/betty-broadcast/2026-12-29-payouts/ (private chats, not in git); there is a copy on the Desktop. Post text drafted.
- KimEli_Stay's 250 Stars were sent on 29 Dec at 08:19 (screenshot). The owner sent congratulations directly to all three week 52 winners (join the channel, share the game).
- Ideas not built yet: "Paid" marks in Hall of Fame/Champions, a "Stars paid" counter, and a "Why it's safe" block in Rules & Privacy.

## 29 Dec: leagues and payments in the Friday sheet copy

- Owner: keep the Betty Master Data copy weekly, Friday 06:00 UTC, as it is (daily full copies would reach Google's 10M-cell limit in about 6 months).
- New tabs in the Friday copy, same style (full copy stamped with Sync Week): Leagues, League Members, Payment Log, Avatar Purchases (the avatar code is taken from the invoice payload).
- Manual trigger: POST /api/admin/sync-leagues-payments (admin token; ?dry=1 returns the rows without writing).
- Queries checked read-only on betty-db: 3 leagues, 83 members, 26 payment log rows, 1 purchase. Deployed to dev (389471f4); NOT live yet. The live worker needs a deploy before Fri 1 Jan 06:00 UTC for the first copy.
