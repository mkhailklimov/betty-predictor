# 7 Dec 2026: week 49 closed late, week 50 published late, Monday job fixed

## What the owner saw (Mon morning)
No week 49 results, week 50 not started (app showed week 2026_50 with 0 cards).

## Why
1. Results: closing a week is a manual step (`resolve`) and no session ran on Sunday night / Monday. The midnight auto-close correctly refused to award prizes on missing results.
2. New week: the Monday 00:00 cron picked `now + 7 days` as the week to publish. At Monday 00:00 that is NEXT week (2026_51), which is not in the sheet, so nothing was published. Recent weeks were published by hand ahead of Monday, so the bug never showed. The plan for this Monday also relied on me doing it by hand, and I said so, but there was no automatic fallback.

## Done (06:55 UTC)
- Week 49 resolved with ESPN 90-minute finals (all 10 final): CHE-CRY 2:1, LIV-SUN 2:1, MCI-LEE 2:0, NEW-MUN 2:1, BRE-ARS 1:1, TOT-FUL 1:1, CHE-LIV 3:0, MUN-COV 3:1, NEW-SUN 0:1, TOT-ARS 1:1. 169 picks scored, 43 players.
- Winners: newzart09 15 pts (3 results + 4 exact) 100 Stars, sohrab_fb 14 pts (5 + 3) 50 Stars; both Telegram accounts, both Master League. NOT paid yet. Then godsiiii 12, AMINJOKERaaaaaaaaa 11, Iim_rezak 9.
- Week 50 published by hand: 15 cards live. Marts rebuilt.
- Fix: Monday cron now publishes the week starting now (weekBounds(now + 1h)). Tested: Mon 14 Dec -> 2026_51 (old code: 2026_52). On main + dev worker; LIVE needs owner "deploy".

## Automatic week close (owner: "deploy and make the Monday job close the week too")
- New `autoCloseWeek(env, week)`: refreshes ESPN live results, takes the FINAL 90-minute score (challenge_live.final = 1, same score as the full-time box) for every open card of the week, scores the picks (shared `resolveAnswers`, same code as the admin resolve), then `closeWeek` awards 100 / 50 Stars.
- Monday 00:00 job: autoCloseWeek(last week) -> publish the week starting now.
- Daily 03:00 job: if last week is still not closed (a score was not final at midnight), try again.
- Safety: a card without a final ESPN score stays open and closeWeek refuses, so no prizes on missing results. Prizes are still paid by the owner, then `paid`.
- Tested read-only on week 49: the auto query gives the same 10 scores entered by hand (10/10).
- First real run: Mon 14 Dec 00:00 UTC (close week 50, publish week 51 - week 51 must be in the sheet by Sunday).

## 8 Dec: week 49 PAID
- Owner paid newzart09 (1st) and sohrab_fb (2nd). Marked `paid 2026_49 1` and `paid 2026_49 2` (changed 1 each).
- Messages: newzart09 invited to the channel; sohrab_fb invited to buy a team avatar for 50 Stars.
