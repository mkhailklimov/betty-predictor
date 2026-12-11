# Week 51 (14-20 Dec 2026): 10 matches, English clubs only

Owner, 7 Dec: back to 10 matches; Scottish league out, replaced with Premier League. Sheet Release2.1 rows 87-96 (Week_start 2026-12-14). `publish 2026_51 --dry` ok, no warnings. The Monday 14 Dec 00:00 job publishes it (first automatic run, also closes week 50).

| # | Kickoff UTC | Competition | Match | ESPN id |
|---|---|---|---|---|
| 1 | Wed 16 Dec 19:30 | League Cup QF | Crystal Palace v Sunderland | 401932163 |
| 2 | Wed 16 Dec 20:00 | League Cup QF | Liverpool v Bournemouth | 401932187 |
| 3 | Thu 17 Dec 20:00 | Conference League | Panathinaikos v Brighton | 401915616 |
| 4 | Thu 17 Dec 20:00 | Conference League | Pafos v Hearts | 401915617 |
| 5 | Sat 19 Dec 12:30 | Premier League | Brentford v Newcastle | 401879203 |
| 6 | Sat 19 Dec 15:00 | Premier League | Leeds v Fulham | 401879201 |
| 7 | Sat 19 Dec 15:00 | Premier League | Man City v Hull | 401879199 |
| 8 | Sat 19 Dec 17:30 | Premier League | Liverpool v Tottenham | 401879200 |
| 9 | Sun 20 Dec 14:00 | Premier League | Nottingham Forest v Everton | 401879198 |
| 10 | Sun 20 Dec 16:30 | Premier League | Arsenal v Man Utd | 401879204 |

Not chosen: Man City v Bradford (LC QF, too one-sided), Scottish Premiership (owner), Sunderland v Palace (same pair as the LC QF).

## To do
- Owner: 2 crests (Panathinaikos, Pafos), prompts below. Then I cut, wire (shields.ts + avatars.json), dev 3x check, owner "deploy" BEFORE Sun 13 Dec.
- Mon 14 Dec: check the first automatic close (week 50) + publish (week 51).

## Crest prompts
#### Panathinaikos - `UECL_PAO.png`

```
A bold cartoon sticker of a gleaming bronze ancient Greek warrior helmet with a tall green crest plume, seen from the front, narrow eye slits glowing, a crossed spear behind it, sparks of light on the metal, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a dark green shield with a thick white border and a thin gold line inside it. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

#### Pafos - `UECL_PAF.png`

```
A bold cartoon sticker of a powerful curling ocean wave in deep blue and white foam, a shining golden star rising above its crest, small sparkles of spray, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a white shield with a thick royal blue border and a thin gold line inside it. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

## 11 Dec: crests wired, DEV
- Owner saved both crests in the old betty-release-2.1 Cards folder; originals copied to C:/Users/mihel/betty-crests/v9, cut with cut.py into frontend/public/avatars/clubs (512px RGBA, clean edge on dark sheet).
- shields.ts (exact ESPN names Panathinaikos / Pafos), avatars.json (2 club avatars; worker validates the same list), CREST_VERSION 2026-12-11a. Commit ac60ace.
- Dev worker + dev app deployed from a clean worktree of ac60ace (the owner's uncommitted startapp=avatar work stays out). Checked on dev at 3x with mocked week 51 data: Panathinaikos v Brighton and Pafos v Hearts both show two crests.
- LIVE waits for owner "deploy" (worker: avatar list; frontend: crests). Must be live before Mon 14 Dec 00:00.

## 11 Dec: LIVE
- Owner "deploy". Worker (avatar list) + frontend (2 crests, CREST_VERSION 2026-12-11a) deployed LIVE from a clean worktree of main 5ecec90 (owner's uncommitted startapp=avatar work not included). Only change since the last live deploy (10c747a): the two crests.
- Checked: live bundle index-C--WtXiH.js (same build as dev) has both crests + new crest version; both PNGs served as image/png; API answers (401 without login, as expected).
- Next: Mon 14 Dec, check the first automatic close (week 50) + publish (week 51).
