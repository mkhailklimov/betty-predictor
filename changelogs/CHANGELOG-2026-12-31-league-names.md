# 31 Dec 2026: league links ask for a name (Betty Facebook / Betty YouTube)

Owner, 31 Dec: the Facebook and YouTube leagues filled with "Guest" rows; players must show by name.

- Cause: the web league link (27 Dec) joined browser guests without a name. Names taken from Facebook/YouTube automatically (social login) were delayed on 4 Nov and never built.
- Fix (commit 576c947), LIVE 31 Dec (worker + frontend):
  - `app.bettyscores.com/?league=<id>`: a guest without a name sees "Join <league>: type your name for the table" and joins only after saving it; then "You are in <league> as <name>".
  - Server: `/api/league/join` refuses a browser guest named "Guest" (400, code need_name).
  - League tables and player counts skip browser guests without a name (they show again once they type a name).
  - League list reloads once the guest session exists (it showed "Could not load the leagues" before the name was saved).
- Checked: dev with a real guest (form, name, join, table); live page shows the form. Desktop browser at 3x only, not phone/Telegram.
- Two test guests from the dev check (ref league_youtube, 13:35/13:37) deleted with owner's OK.
- The unapproved avatar-link edits of 8 Dec (App.tsx, LeaderboardPage) are in `git stash` ("avatar-link 8 Dec, not approved"), not shipped.

## Next: option 2, real Facebook / Google login
Owner, 31 Dec: start asap. Needs from owner: Meta app (Consumer, Facebook Login, site app.bettyscores.com) App ID; Google OAuth Web client ID (origin https://app.bettyscores.com). Secrets only via wrangler secret, never in chat. I build login buttons, server check, privacy + data-deletion pages on dev. Limits: Google login blocked in YouTube/Facebook in-app browsers; Google gives the Google account name, not the YouTube handle.

## Option 2 built on dev (commit dfd3d80), 31 Dec
- Redirect login (no pop-ups): `SocialLogin.tsx` buttons on the league name form and the Play nickname bar; provider returns to `<site>/auth/facebook|google`; `POST /api/user/social` swaps the code, links the account to the browser guest (provider, provider_uid, display_name, avatar_url), or switches to the guest already linked (picks + league move, old guest merged_into). `GET /api/auth/config` gives the public ids; buttons hidden until set.
- Name in tables: first name + last initial ("Anna K."), owner OK 31 Dec. A typed nickname stays.
- Rules page: Facebook/Google privacy text + "Delete your data" (#delete-data). Meta URLs: privacy and data deletion = https://app.bettyscores.com/?tab=rules
- Migration 0014 (provider_uid + unique index) APPLIED to live D1 31 Dec with owner's OK (773 users, 0 linked).
- Waiting for owner: Facebook App ID + Google Client ID (vars), FACEBOOK_APP_SECRET + GOOGLE_CLIENT_SECRET via `wrangler secret put` (prod and --env dev). Redirect URIs to register: https://app.bettyscores.com/auth/facebook|google and https://dev.betty-scores-app.pages.dev/auth/facebook|google
