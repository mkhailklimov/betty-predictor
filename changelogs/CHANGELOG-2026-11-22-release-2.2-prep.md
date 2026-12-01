# 22 Nov 2026: two card bugs, release 2.2 preparation

## Bug: an untouched card did not count (owner left 0:0, got "You did not pick this one")
- Cause: the card saved a pick only after the arrows were tapped. 0:0 on screen was never sent.
- Not only the owner: in week 47 several players have gaps (e.g. Bournemouth v Forest and Wales v Portugal missing for MikeKlimov, PrettyPirat, Illyria30_ad, bettyscores).
- Fix (`frontend/src/components/ChallengeCard.tsx`): an open exact-score card saves 0:0 as soon as the player sees it; the arrows change it. Hint then reads "Draw" instead of "Tap arrows to set score".
- Tested in a local build: opening the app sent `POST /api/challenges/<id>/predict {"answer":"0:0"}`.
- Week 47 had no open card left when this was ready (Liverpool v Man Utd kicked off 16:30 UTC), so it applies from week 48. Past weeks are not changed.

## Bug: Man Utd crest pushed to the left
- Cause: `EPL_MAN.png` (older picture, not from the v5 set) kept a grey drop shadow on the right and bottom; the shadow counted as part of the crest, so the shield sat left of centre.
- Fix: cut along the white sticker edge (shadow removed), re-centred, same size as the other crests. Both branches.

## Commits
- release-2.1 3f67358, main 593e7a9. NOT deployed yet.

## Release 2.2 check (nothing deployed)
- main has everything live has (crests, card layout, full-time box) plus 2.2. Only difference: 6 old launch-week .jpg stickers that nothing uses.
- Migrations 0009 + 0010 already applied to the shared database.
- Master League join link: t.me/bettyscores_bot/app?startapp=league_master (live bot app link checked: opens "Betty Scores").
- Master League members now: only the test account "bettyscores" (joined 15 Nov): remove before the season starts (needs owner OK, database change).
- Release steps: PROD_BRANCH=main in scripts/betty-admin.sh, then deploy-worker + deploy-frontend from C:/Users/mihel/betty-predictor (main).

## Open question: how players get into the Master League
- Built in 2.2: a join link. Arvin posts it in his channels; one tap opens Betty and joins. One league per player. No password, no manual list.
- Missing: a way to see and remove members (for cheaters or test accounts). Proposed: `betty-admin.sh league-members` and `league-remove <name>`; the league table in the app already shows Arvin everyone who joined.

## Owner decisions (22 Nov evening)
- Master League entry: invite link only, no limit, no barriers. Rules (limit, prize, inactive players) decided later.
- Test account "bettyscores" REMOVED from the Master League (owner OK). Th7Arvin ADDED (owner asked), joined 2026-11-22 17:37 UTC. Members: 1.
- Release 2.2 stays on Mon 30 Nov.
- Week 49 plan approved as in the sheet (rows 62-71, 10 EPL matches, 2-6 Dec). Matches 9 and 10 (Newcastle v Sunderland, Tottenham v Arsenal) checked at ESPN: times match.
- Week 48 (rows 52-61) publishes Mon 23 Nov by the cron.

## 23 Nov morning: fixes live, week 47 closed
- LIVE frontend deployed from release-2.1 (b3f660a, https://9a51827e.betty-scores-app.pages.dev): 0:0 auto-pick + Man Utd crest. Worker not touched.
- Week 48 published by the Monday cron (10 cards, Galatasaray v Aston Villa first, Tue 24 Nov 17:45 UTC).
- Week 47 RESOLVED (all 10 scores checked at ESPN, Full Time): Switzerland 4:0 Scotland, Wales 2:3 Portugal, Hungary 1:1 Northern Ireland, Man City 1:1 Fulham, Bournemouth 2:0 Forest, Aston Villa 0:0 Sunderland, Chelsea 1:4 Leeds, Tottenham 2:0 Ipswich, Newcastle 2:2 Arsenal, Liverpool 4:0 Man Utd.
- No exact score by anyone. Table: harrypohhher 5, urbanflik 3, MikeKlimov 3, then nine players on 2 (12 players).
- Prizes recorded by the close: 1st harrypohhher 100 Stars, 2nd urbanflik 50 Stars (tie with MikeKlimov on 3 points, broken by the close). NOT marked paid: owner sends the Stars, then confirms.

## 23 Nov: crests too small in their boxes (owner's phone screenshots, Arsenal v Dortmund, Sporting v Man Utd)
- Owner: week 47 channel post published; Stars for harrypohhher (100) and urbanflik (50) to be sent today (not marked paid yet).
- Phone still showed the OLD Man Utd picture (with shadow): Telegram's web view keeps the file. Fix: crest links now carry `?v=2026-11-23` (`CREST_VERSION` in `frontend/src/data/avatars.ts`); raise it whenever a crest picture is replaced.
- Crest 86% -> 94% of the box; the extra 2px white CSS edge removed (pictures have their own white edge, it was doubled); tilt softened (rotateY 18 -> 10, rotateZ 7 -> 3, no rotateX).
- Before/after of all 10 week 48 cards: Desktop `betty_crests_before_after.png`.
- Arsenal: the picture itself is the problem (cannon smoke breaks out of the shield); needs a new picture.
- Commits: release-2.1 dca7f4b, main f12221f. NOT deployed (needs owner's "deploy").

## 23 Nov: crest fix LIVE, open task for next session
- LIVE frontend deployed from release-2.1 (3b1ee16, https://83e3110d.betty-scores-app.pages.dev): crests 94% of the box, no doubled white edge, softer tilt, `?v=2026-11-23` on crest links. Worker not touched. Dev NOT updated with this (main f12221f has it; run deploy-dev-frontend next time).
- Owner: Arsenal stays as it is ("I like when our stickers are a bit crazy").
- Man Utd: new prompt written (red devil in full figure with a black trident, gold shield, black and red trim, flat with NO drop shadow), placed first in `design/prompts/club-crests.md` and in the 16 Nov changelog; the old "done, do not regenerate" note replaced. Waiting for the owner's picture at `betty-release-2.1/frontend/public/teams/Cards/EPL_MAN.png`; then cut, centre, show, deploy on "deploy", raise `CREST_VERSION`.
- Owner verdict on the live crests: "a bit better, but still needed to improve".

### OPEN TASK (next session): fit every crest to its box border
Owner's words: crests are smaller than the sticker borders; adjust crests to their borders. Worst cases seen on the phone: Arsenal v Dortmund, Sporting v Man Utd.
What to do:
1. Take phone-size screenshots of all 27 crests in their boxes (script: scratchpad `shot/new48.py` pattern, live API, viewport 390 wide).
2. Per crest, trim the picture to its own outline (white sticker edge) and scale so the shield, not the whole picture with smoke/wings, fills the box evenly; same visual size for all 27. Tall shields vs wide ones (Arsenal cannon, Liverpool wings, Man City ship) may need a per-crest scale in `shields.ts`/`avatars.json` or a re-cut with fixed padding.
3. Decide with the owner: keep the tilt (now rotateY 10 / rotateZ 3) or set crests straight.
4. Show a before/after sheet of all 27 on the Desktop, get the owner's OK, deploy live + dev, raise `CREST_VERSION` in `frontend/src/data/avatars.ts`.
Files: `frontend/public/avatars/clubs/*.png` (512 px), `frontend/src/styles/ChallengeCard.css` (`.cc__shield` width 94%, tilt), originals in `C:\Users\mihel\betty-crests\v5` (Man Utd original `C:\Users\mihel\betty-crests\EPL_MAN.jpg`), cutter `C:\Users\mihel\betty-crests\cut.py`.

### Also open
- Stars for week 47 (harrypohhher 100, urbanflik 50): owner pays today, then mark paid.
- Release 2.2 on Mon 30 Nov (PROD_BRANCH=main, deploy-worker + deploy-frontend from betty-predictor). Master League: invite link only, 1 member (Th7Arvin). Week 49 approved.
- Proposed admin commands league-members / league-remove: not built (owner: start with the link only, decide later).

## Week 47 PAID
- Owner sent the Stars: harrypohhher 100 (rank 1), urbanflik 50 (rank 2). Marked paid with `betty-admin.sh paid 2026_47 1` and `2`.

## 24 Nov: crests fit their boxes, new Man Utd devil
- Owner's screenshot: Arsenal crest sticking out over the left border of its box. Cause: the 3D tilt (rotateY with perspective) brought one side of each crest closer, so it grew; wide pictures crossed the border.
- Fix: crests straight (tilt removed), 90% of the box, even margin; `CREST_VERSION` -> `2026-11-24` so phones reload.
- New Man Utd devil (red devil with black trident on a gold shield, no shadow) from the owner (`teams/Cards/MUN.png`), cut with `cut.py` into `avatars/clubs/EPL_MAN.png`. Original moved out of the app to `C:\Users\mihel\betty-crests\v6\` (`EPL_MAN.png` source, `MUN_original.png`).
- All 10 week 48 cards checked in a local build: every crest inside its box. Desktop: `betty_crests_straight.png`.
- Commits: main d24d8d9, release-2.1 c1a865b. NOT deployed (needs owner's "deploy").

## 24 Nov: crests LIVE, Master League decisions
- LIVE frontend deployed from release-2.1 (e86c0a1, https://4ec4ab41.betty-scores-app.pages.dev): straight crests at 90%, new Man Utd devil, `CREST_VERSION` 2026-11-24. Dev not updated (main has it).
- League table headers now full words: Week, Results, Exact score, Points (main c4c416f, release 2.2 only). Checked in a local 2.2 build.
- Master League crest: prompt in `design/prompts/master-league-crest.md` (gothic black M L on an emerald shield, black-and-white ball, sticker, no shadow). Waiting for the owner's picture `teams/Cards/LEAGUE_MASTER.png`; then cut, show as the league's crest (League tab header, the "Master League" tag).
- Owner decisions: joining by link OK; tags in Champions / Hall of Fame OK; members OK; Arvin's 500 Stars deal DONE (paid).
- Arvin posts the link on Mon 30 Nov, right after the release (week 49 first match Wed 2 Dec).
- Everything stays in English (no Persian translation).
- Arvin writes his own post (knows his audience; uses his 500 Stars for traffic).
- Prize plan: prizes grow with the audience. If the Master League reaches 100 players by 31 Dec: 250 / 100 / 100 Stars for the league's top 3 (owner pays). Until then the usual weekly 100 / 50 for everyone.

## 24 Nov: GAL v AVL card with player stickers, LIVE
- Owner: the two lion crests (Galatasaray, Aston Villa) looked the same. The card now shows Batrakov (83) and Jackson (11) from the reel avatars instead (`PLAYER_SHIELDS` in ChallengeCard.tsx, by ESPN event id 401915300; images in `frontend/public/avatars/players/`).
- Commits: release-2.1 e76237b, main a5abf07. LIVE frontend deployed 24 Nov 13:10 UTC (https://32efc8b2.betty-scores-app.pages.dev).
- Owner saw tilted crests: that was the DEV app (still 18 Nov build, rotateY 18deg). DEV frontend redeployed 24 Nov from main 1239b58: straight crests 90%, new Man Utd, GAL v AVL player stickers, league headers. Live already straight since 24 Nov morning.

- 24 Nov: owner: crests still tilted. Cause = the pictures are drawn as turned 3D stickers (rotating them made it worse). Owner chose option 1: frame boxes removed, crest at full width. Dev deployed (main e0ad120), release-2.1 fb06aa8 committed, NOT deployed live (waiting for "deploy").
- 24 Nov: crest frames removed DEPLOYED LIVE (release-2.1 fb06aa8), verified on app.bettyscores.com.
- 24 Nov: owner: the white sticker edges were the "frames". Cut the white edge off all 27 crests (script scratchpad noedge.py, originals in git history before fa3ce7b). Dev deployed main fa3ce7b; release-2.1 committed, NOT live yet.
- 24 Nov: crest white edges cut DEPLOYED LIVE (release-2.1 e9e7ee6), verified.
- 24 Nov: owner did not believe the live check. Live screenshot at 3x showed a grey shadow rim still on Arsenal + Dortmund (first cut took only bright white). Second cut (grey too, wider band; Arsenal widest) -> dev deployed + checked in the dev app, main e14f077 / release-2.1 3044fc0, live waiting for "deploy". LESSON: check at phone sharpness (3x) before saying done.
- 25 Nov: tilts dropped. New crest style = simple sticker, shield straight from the front, even white edge (prompt in club-crests.md). Arsenal redrawn (bright red, fat cannon), original in betty-crests/v7, on DEV, checked at 3x. Live untouched. Next: same style for other clubs one by one.
- 25 Nov: new Arsenal DEPLOYED LIVE (release-2.1 6d28083), checked live at 3x. Man City: white sticker edge added (same as Arsenal), dev deployed + checked at 3x; live waits for "deploy".
- 25 Nov: Man City white edge DEPLOYED LIVE (release-2.1 ab6f4c1), checked live at 3x. Arsenal: owner wants the wooden block under the cannon gone -> prompt updated, waiting for new picture.
- 25 Nov: Arsenal v2 (no wooden block) on DEV, checked at 3x; live waits for "deploy".
- 25 Nov: Arsenal v2 DEPLOYED LIVE (release-2.1 618f116), checked live at 3x. New crest style (straight sticker, even white edge) agreed; other clubs to follow one by one.
- 25 Nov: Liverpool new Liver bird on DEV, checked at 3x; Man Utd prompt redone (slim impish devil, not bodybuilder), waiting picture.
- 25 Nov: Man Utd new demon (lean, hooves, trident over the border) on DEV, checked at 3x. END OF DAY: Liverpool + Man Utd on dev, committed on release-2.1, NOT live -> owner says "deploy" next session. Next clubs in the new style: owner picks one by one.
- 25 Nov: Liverpool + Man Utd DEPLOYED LIVE (release-2.1 e97a6d7), both checked live at 3x.
- 26 Nov: Master League crest = owner's old Knightsbridge knight-on-bridge shield, banner text replaced with "Master League" (Old English Text MT). Files design/league/ (crest + 1024 round-safe channel picture), copies on Desktop. Proposed to Arvin; not yet wired into the app.
- 26 Nov: Arvin chose the DRAGON crest (vs knight). Files design/league/master-league-dragon*.png (+ channel picture, Desktop copies). Wired as League tab crest (public/leagues/<id>.png, hidden if missing) on main + DEV, goes live with 2.2 on 30 Nov.
- 26 Nov: dragon crest rebuilt from the original PNG (owner's Desktop "Master League Dragon Crest (1).png", copied to teams/Cards/LEAGUE_MASTER_B.png); League tab crest + channel picture regenerated, dev deployed.

## 26 Nov summary (session end)
- Betty logo sent to owner for Arvin (Desktop betty-logo.png).
- Master League crest: knight variant made from owner's old Knightsbridge shield; oriental variant dropped (owner: don't pick a style to suit someone's background); dragon variant generated by owner with "Master League" lettering. ARVIN CHOSE THE DRAGON.
- Files: design/league/ (dragon crest, channel picture 1024 round-safe, knight variant, originals); Desktop copies for Arvin: master-league-dragon-channel.png, master-league-dragon.png.
- App: League tab shows the league crest (public/leagues/master.png) above the name; on main + DEV, goes LIVE with release 2.2 on Mon 30 Nov.
- Launch readiness checked 26 Nov: main has all live fixes + 2.2; week 48 = 10 cards (resolve Mon), week 49 = 10 cards all with ESPN ids (first match Wed 2 Dec); league "master" exists, 1 member (Th7Arvin).
- STILL OPEN (owner): (1) league name - Arvin's channel says "Tezar League", app says "Master League"; (2) "Stars only for Telegram players" rule - yes/no; (3) prize plan 250/100/100 not shown in app (owner's choice), Arvin may mention it.
- MON 30 NOV ORDER: resolve week 48 -> winners to owner; PROD_BRANCH=main, deploy-worker + deploy-frontend from betty-predictor; check live at 3x (cards + League tab crest); tell owner Arvin can post t.me/bettyscores_bot/app?startapp=league_master.
- Crests: new straight sticker style; live in new style: Arsenal, Man City (edge), Liverpool, Man Utd. Other 23 clubs one by one, owner picks next.
- 27 Nov owner answers: (1) league name stays "Master League"; (2) Stars are paid ONLY to Telegram accounts (rule confirmed). A browser/nickname player who wins must open Betty in Telegram to collect (account merge moves picks + prize); if not, no Stars (Underdogs United got a pro avatar instead). This matches the current app texts (NicknameBar, About, OutsideTelegram); no code change needed.
- 27 Nov: premium check: only 1 Stars payment ever: harrypohhher 50 Stars 23 Nov 18:12 UTC, flag ITA. Other PRO (given, unpaid): MikeKlimov CRO, islavutin CYP, Underdogs United PIR. Owner asked for a payment-attempt log in 2.2 -> NOT built: 2.2 has no paid purchase (free avatars since 15 Nov, 2c9a83c), so nothing to log after 30 Nov. Asked owner: keep free (recommended) or bring paid PRO back with the log. Waiting.
- 27 Nov: owner: avatars cost 50 Stars in 2.2 (undo of the 15 Nov free avatars; nicknames stay free). Built on main: fav-team needs Premium again; Hall of Fame "Your player": non-PRO in Telegram sees "Get avatar for 50 Stars" (invoice), PRO sees "Change avatar", browser guests are told to buy in Telegram. PAYMENT LOG: migration 0011_payment_log.sql (table payment_log: user_id, tg_id, payload, step, stars, created_at); steps opened (invoice made), checkout (pre_checkout), paid (successful_payment), app_cancelled/app_failed/app_paid (POST /api/payments/status from the app when the window closes; payload must belong to the player). Logging never breaks a payment (try/catch). Checked: node --check, tsc, build, local screenshots (non-PRO + PRO). NOT YET: migration 0011 on the shared D1 + dev worker/frontend deploy -> waiting for owner OK. Live 2.1 unchanged (still sells the avatar, no log until 30 Nov). Query later: SELECT * FROM payment_log ORDER BY id DESC.
- 27 Nov: owner OK -> migration 0011 APPLIED on shared D1 (payment_log, 0 rows), dev worker (596a8618) + dev frontend deployed from main b8d5eb3. Checked: dev /api/payments/status answers (401 without login), live answers 404 (2.1 untouched), dev app shows "Get avatar for 50 Stars". Goes live with 2.2 on 30 Nov.

## 27 Nov summary (session end)
- League name stays "Master League".
- Stars rule CONFIRMED: Stars only to Telegram accounts; a browser/nickname winner must open Betty in Telegram to collect, else no Stars (Underdogs United got a pro avatar instead). App texts already say so.
- Premium check: one real purchase ever (harrypohhher, 50 Stars, 23 Nov, flag ITA); MikeKlimov, islavutin, Underdogs United have PRO given by hand.
- 2.2 change: avatars cost 50 Stars again (nicknames free) + payment_log (migration 0011 APPLIED on shared D1); dev worker + dev app deployed and checked. Live 2.1 unchanged until Monday.
- MON 30 NOV ORDER (unchanged): resolve week 48 (flag any winner not on Telegram) -> winners to owner; PROD_BRANCH=main, deploy-worker + deploy-frontend from betty-predictor; check live at 3x (cards, League tab dragon crest, "Get avatar for 50 Stars"); tell owner Arvin can post t.me/bettyscores_bot/app?startapp=league_master.
- After launch: check payment_log (SELECT * FROM payment_log ORDER BY id DESC) when the owner asks who tried to buy.
- 29 Nov: WEEK 48 CLOSED early (all 10 final on ESPN, owner asked): GAL-AVL 1:0, ARS-BVB 1:1, MCI-NAP 2:2, BRU-LIV 0:3, SCP-MUN 2:2, NFO-CHE 3:2, EVE-LIV 1:1, BHA-NEW 0:1, HEA-CEL 3:1, ARS-MCI 2:2. 10 resolved, 22 picks scored, 7 players. Winners: 1. Th7Arvin 7 pts 100 Stars, 2. Belle_Ebene 3 pts 50 Stars (NEW player, joined 25 Nov); both Telegram accounts. NOT marked paid (owner pays first).
- 29 Nov: 2.3 (Leagues v2) started on branch release-2.3, worktree C:/Users/mihel/betty-2.3: server part + migration 0012 done (bc86aa4), app part next. Not on dev until after the 30 Nov launch.

## 29 Nov summary (session end)
- League tab walkthrough shown on dev (not in a league -> join via league_master link -> table with dragon crest, Invite friends = Telegram share).
- Owner's Leagues v2 design -> plan CHANGELOG-2026-12-PLAN-leagues-v2.md; decision: LAUNCH 2.2 TOMORROW AS PLANNED, Leagues v2 = release 2.3.
- 2.3 branch release-2.3 (worktree C:/Users/mihel/betty-2.3): server done (bc86aa4): GET /api/leagues, GET /api/leagues/<id> (table open to all, admin sees requests), POST /api/leagues/<id>/apply (bot message to admin), POST /api/leagues/<id>/requests/<rid> approve/decline (bot message to player), admin link join clears pending requests; migration 0012_leagues_v2.sql (leagues.admin_user_id = Th7Arvin for master, table league_requests) NOT applied (needs owner OK, after launch). NEXT: app part (Leagues list, detail, Apply, Requests list, member invite = plain Betty link, admin invite = league link, tab renamed "Leagues"), then dev.
- Open question still: league table visible before joining? (assumed yes, built that way).
- Week 48 closed (Th7Arvin 100, Belle_Ebene 50). Congrats texts given (channel + personal). Owner PAYS TOMORROW -> then mark: betty-admin.sh paid 2026_48 1 and paid 2026_48 2.
- MON 30 NOV ORDER: (week 48 already closed) PROD_BRANCH=main, deploy-worker + deploy-frontend from betty-predictor (note: local checkout is on branch fix/task1-kickoff-lock pushing HEAD:main; check the guard and that HEAD == origin/main); check live at 3x (cards, League tab dragon crest, Get avatar for 50 Stars); tell owner Arvin can post t.me/bettyscores_bot/app?startapp=league_master; mark week 48 paid after owner confirms.

## 30 Nov: RELEASE 2.2 LIVE
- PROD_BRANCH set to main (c321e53); local checkout now on branch main (= origin/main).
- deploy-worker (version fed62f1a) + deploy-frontend (https://9a6b07fd.betty-scores-app.pages.dev) from main c321e53.
- Checked live: /api/league/me and /api/payments/status answer (401 without login = new code), challenges 200, dragon crest 200; app bundle has the League tab and "Get avatar for 50 Stars"; screenshots at 3x: Play card (week 49, Chelsea v Crystal Palace, 0:0 auto-pick) + League tab (dragon, Master League, table, Invite friends); tab bar Play | Champions | Hall of Fame | League | Rules.
- Arvin can post now: t.me/bettyscores_bot/app?startapp=league_master
- Live fixes from now on: betty-predictor on main (release-2.1 worktree retired).
- 30 Nov: owner saw no league tab in the BROWSER version (OutsideTelegramScreen has its own nav). Fixed: Leagues tab added there + tab renamed League -> Leagues (owner: there will be more leagues). Deployed LIVE frontend 69df949 (https://17864b2b.betty-scores-app.pages.dev); checked live in a browser: Play | Champions | Hall of Fame | Leagues | Rules & Privacy, tab opens; Telegram nav in the live bundle: Play | Champions | Hall of Fame | Leagues | Rules.
- 30 Nov: owner: Leagues tab must list leagues (Master League + dragon), tap -> table (Arvin), everyone sees all leagues, joining by invitation (answers the open question: tables are public). Built on main 6daf4ac: worker GET /api/leagues + GET /api/leagues/<id> (league_requests read is optional until 2.3, no DB change); app: leagues list (crest, players, "Your league"), league page (back link, table, member: "Invite friends to the league" = league link, others: "Joining is by invitation"), colour shield icon (U+FE0F) in both tab bars, after a league link the app opens that league. Checked: node --check, tsc, build, local screenshots browser + Telegram (member and non-member), dev worker 8091d3b0 + dev app deployed, dev endpoints 401 without login, dev site both versions: 1 league card -> Master League page with table + note. LIVE waits for owner "deploy".
- 30 Nov: Leagues list DEPLOYED LIVE (worker 348436d1, app https://2e32d2ef.betty-scores-app.pages.dev, main 9302fee). Checked on the REAL live site in a browser with real data: tab bar with colour shield, 1 card "Master League, 1 player", tap -> table Th7Arvin, invitation note; /api/leagues and /api/leagues/master answered 200. Telegram view uses the same page (not opened live inside Telegram by me).
- 30 Nov: owner: Champions should use the league columns. Found bug: since challenge cards, marts added only points, never counts -> Results/Exact score always 0 (league table too). Fixed in rebuildMarts: exact_score pick with 3 pts = 1 exact, any other scored pick = 1 result, matches_predicted counted; checked on week 48 SQL: Points = Results + 3 x Exact for all 11 players (Th7Arvin 4 + 1 exact = 7). Champions table now # | Player | Results | Exact score | Points | Stars; screenshots Telegram + browser OK. main 0f31fa6, dev worker 716733c3 + dev app deployed. LIVE waits for "deploy"; after live deploy run betty-admin.sh rebuild (old live worker would overwrite counts hourly before that).
- 30 Nov: champions columns + counts fix DEPLOYED LIVE (worker 688f6a68, app https://38fdbb61.betty-scores-app.pages.dev, main 492b94a); marts rebuilt (65 champion rows); checked: gold_champions wk48 Th7Arvin 7 = 4 results + 1 exact, live site Champions header # | PLAYER | RESULTS | EXACT SCORE | POINTS | Stars with real rows.

## 30 Nov summary (session end)
- RELEASE 2.2 LIVE (PROD_BRANCH=main; live fixes now from betty-predictor on branch main).
- Same day fixes, all live and checked on the real site: Leagues tab in the browser version + renamed "Leagues"; Leagues list (Master League card with dragon, table open to everyone, joining by invitation, colour shield icon); Champions columns Results / Exact score / Points / Stars; counts bug fixed (marts counted only points for challenge cards) + marts rebuilt.
- Owner wrote to Arvin to add players (link t.me/bettyscores_bot/app?startapp=league_master).
- Lesson saved (memory betty-release-honesty): nothing goes live by itself, say so; check Telegram AND browser versions before calling a release ready.
- OPEN: owner pays week 48 (Th7Arvin 100, Belle_Ebene 50) -> then betty-admin.sh paid 2026_48 1 / paid 2026_48 2.
- NEXT (2.3, branch release-2.3, worktree C:/Users/mihel/betty-2.3): Apply to join + admin approve/decline + admin vs member invites + bot notices; server done there (bc86aa4) but main moved on (leagues list endpoints now on main): rebase release-2.3 on main before continuing; migration 0012 needs owner OK.
- Week 49 results: close on Mon 7 Dec (or per match if the owner wants league points sooner).

## 30 Nov (later): league Week column counts picks right away
- Leagues table: Week = weeks with at least one pick from season start (challenge_predictions), no longer waits for the week close (gold_champions). Points/Results/Exact still come at close.
- main 50a3ad3, dev worker + LIVE worker deployed 30 Nov, checked on the live site in the browser: Master League 7 players, AN_A73 the only one at 0.

## 30 Nov: week 48 PAID
- Owner paid Th7Arvin 100 and Belle_Ebene 50 Stars. Marked `paid 2026_48 1` and `paid 2026_48 2` (changed 1 each).
- Personal messages given: Arvin invited to pick a team avatar (he has no PRO yet, is_premium 0 - gift needs owner OK); Belle_Ebene invited to @bettyscores_channel and to bring friends.

## 30 Nov: app logo with the football LIVE
- The app still used the March logo (dog without ball); the football version from 10 Apr (deploy/betty-logo-512.png) was only on the landing site and catalogs. Now frontend/public/betty-logo.png = that file, src `?v=ball`.
- main 326abe6, dev + LIVE frontend deployed 30 Nov, checked on app.bettyscores.com at 3x (browser version).
- Arvin message changed: he buys the team avatar himself (50 Stars), no PRO gift.
- harrypohhher's 50 Stars (23 Nov) sit in the @bettyscores_bot Stars balance, not the owner's account. Idea (not started): admin command for the bot's balance; paying prizes from the bot's Stars.

## 30 Nov: week 48 payout detail + channel description
- Belle_Ebene (2nd, prize 50) was sent 100 Stars: owner's Stars transfer has 100 as the minimum, no 50 option. Paid total wk48 = 200 (Th7Arvin 100 + Belle_Ebene 100).
- For future 2nd places: same limit applies (pay 100, or find a 50-Star gift option, or pay from the bot's Stars balance - idea, not started).
- Channel description still says "get TONn of emotions" (TON era). Owner to change it in channel settings to: "Sniff the score, catch a Star! Predict the weekly football scores, top two win Telegram Stars. Play: @bettyscores_bot". Old link previews may keep the old text.

## 1 Dec: Arvin campaign result (first day)
- Owner paid Arvin 10 TON ("grams") instead of the 500 Stars; week 48 prizes 100 + 100 Stars.
- Since Arvin's link (30 Nov 08:13 UTC): 29 new Telegram accounts, 26 of them made week 49 picks (most 10/10). Master League = 27 members (target 100 by 31 Dec).
- Telegram players per week: wk46 6, wk47 9, wk48 9, wk49 32 (so far). Telegram accounts before the post: 35 in total.
- ~10 TON / 29 new players = ~0.34 TON per player. Real test: how many come back for week 50.
