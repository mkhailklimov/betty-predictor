# 22 Dec 2026: avatar, pick first and pay after (dev only)

## Why
Only 1 crest was ever bought (harrypohhher, Italy, 23 Nov). 12 players opened the 50-Star payment and all closed it within 3-12 s: the "Get avatar for 50 Stars" button sent them straight to Telegram's payment window, before they had seen a single crest. oynambirosmantosh did it on 14 Dec, the day they won 100 Stars.

## What changed (506a0b0, 082160d)
- App: for a player without an avatar, the button is "Pick avatar". It opens the crest grid; tapping a crest shows it at the bottom with "Get it for 50 Stars". A cancelled payment keeps the choice on screen.
- Worker: create-stars-invoice takes the chosen team_code. The invoice is titled "Betty avatar: <name>" and shows the crest picture (PNG/JPG crests; the SVG flags have no picture). The code rides in the payload `premium_<tg>_<ms>_<code>`.
- Webhook: on payment it sets fav_team from the payload, so the avatar is set even if the app was closed. The app also sets it as a fallback.
- payment_log now shows WHICH crest was wanted, even when the player does not pay.
- The picker renders on <body>: before, the bottom menu covered its lower part.

## Status
- Deployed to DEV: worker betty-api-dev (4d48e24d), Pages dev. Checked in a browser with a mocked Telegram and API (screens at 3x): the grid, the chosen crest, and the pay button sending team_code EPL_ARS.
- Not yet tested with a real payment: the owner's account is premium (the server answers "Already premium"), so the test needs a non-premium Telegram account in the dev bot.
- LIVE: not deployed. It needs the owner's go: deploy-worker + live app from a clean worktree.

## LIVE 22 Dec
The owner said "deploy it live". Deployed from a clean worktree of origin/main ed3da02 (no owner WIP): worker betty-api version cba4ee99 (crons kept), Pages main bundle index-0Ry82E8D.js on app.bettyscores.com. Checks: the invoice endpoint answers 401 without auth, the leaderboard answers 200, and the crest picture for the invoice (EPL_ARS.png) answers 200. The first real purchase is still to be watched in payment_log.
