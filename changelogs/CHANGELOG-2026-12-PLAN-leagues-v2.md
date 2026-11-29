# Plan: Leagues v2 (owner's design, 29 Nov 2026)

Owner's design (pasted 29 Nov):
- 5th tab between Hall of Fame and Rules, called "Leagues". It lists the leagues; for now one: Master League with the dragon crest.
- Tapping a league shows all its accounts and results, and an "Apply to join the league" button.
- The application goes to the league administrator (Master League: Arvin).
- Already in a league: an "Invite friends" button, choose specific accounts to invite. Invited users get a link to Betty:
  they play in the general pool or, by the normal rules, apply to a league via its admin.
- League administrator: "Invite friends to your league"; people invited this way join the league directly.

Replaces the 22 Nov rule "invite link only, no barriers".

## What exists in 2.2 (launch Mon 30 Nov)
- Tab "League" (5th, between Hall of Fame and Rules) -> rename "Leagues".
- League page: dragon crest, table (Week / Results / Exact score / Points), "Invite friends" = Telegram share window (player picks chats/contacts).
- Direct join link startapp=league_master (= the admin's invite in the new design).

## To build (2.3 proposal)
1. Leagues list in the tab; tap -> league page (table visible to everyone? owner to confirm).
2. "Apply to join": table league_requests (user, league, status pending/approved/declined, dates).
   Admin sees requests in the app (Approve / Decline); bot message to the admin on each request, bot message to the player on approval.
3. Invites: member invite = plain Betty link (no auto-join); admin invite = direct-join link (league_master or a per-admin token).
4. leagues.admin_user_id (Master League: Th7Arvin).
Estimate: 1-2 days incl. dev testing. One new table + one new column (migration, needs owner OK).

## Recommendation given 29 Nov
Release 2.2 on 30 Nov as planned (Arvin's post = admin invite, first wave joins directly); build v2 as 2.3 on dev during week 49.
Open questions to owner: (1) launch as planned + 2.3, or hold the launch? (2) league table visible before joining?
Also told owner: league points show only after a week is closed (Mondays); offer to resolve each match soon after it ends.
