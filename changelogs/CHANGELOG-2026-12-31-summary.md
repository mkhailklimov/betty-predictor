# 31 Dec 2026: day summary

Details: CHANGELOG-2026-12-31-league-names.md

## What went live
1. League links ask for a name (commit 576c947, worker + frontend LIVE).
   - `app.bettyscores.com/?league=facebook|youtube|master`: a browser guest types a name before joining.
   - Server refuses a nameless guest (code need_name); tables and counts hide nameless guests.
2. Google login for browser players (commit dfd3d80, worker + frontend LIVE).
   - "Continue with Google" on the league link page and the Play nickname bar.
   - Name in tables: first name + last initial ("Anna K."); a typed nickname stays.
   - Rules page: privacy text for Facebook/Google sign-in + "Delete your data".
   - Migration 0014 (provider_uid + unique index) applied to live D1 with owner's OK.
3. "Neymar" (owner's incognito test guest, 10 picks) excluded from weekly Stars, kept on the all-time leaderboard (commit 25ccfbd, worker 0bc0e579 LIVE).

## Database clean-up (all with owner's OK)
- 2 test guests from the first dev check (13:35/13:37).
- Owner's 2 login test accounts (Facebook "Mihail K.", Google "Mikhail K.") + 20 picks.
- 4 nameless guests from my browser checks + 3 picks.

## Not live / open
- Facebook login: built and tested on dev, OFF on live. Meta requires business verification; owner has no company and is unsure about giving a home address. To switch on: verify in Meta, publish the app, set FACEBOOK_APP_ID on the live worker.
- Owner to test Google login on a phone: https://app.bettyscores.com/?league=youtube (ideally from the YouTube app browser; Google may block in-app browsers).
- First Google try in incognito made two nameless guests and no login (second try worked). Unexplained; watch for it.
- Stashed avatar-link code from 8 Dec (not approved): keep or discard, never deploy as is.
- Week 53 closes automatically Mon 4 Jan 00:00 UTC; check the result and pay winners after owner confirms.

All checks were desktop browser only (3x), not phone/Telegram.

## 2 Jan 2027: short league links (dev)
- Owner: YouTube cuts long links in Shorts descriptions (and they can't be tapped). Added Pages redirects in frontend/public/_redirects: /yt and /YT and /yt/ -> /?league=youtube, /fb and /FB and /fb/ -> /?league=facebook (302).
- Dev deployed + checked: curl 302s; headless browser at 3x lands on the "Join Betty YouTube/Facebook" name form. Desktop only, not phone/Telegram.
- LIVE 2 Jan 2027 (owner: deploy): frontend deployed, app.bettyscores.com/yt and /fb return 302 to the league pages; live page shows the Join form.
