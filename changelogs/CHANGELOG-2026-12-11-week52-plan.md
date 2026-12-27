# Week 52 (21-27 Dec 2026): Boxing Day, 10 Premier League matches

Owner, 11 Dec: "lets play boxing day". Sheet Release2.1 rows 97-106 (Week_start 2026-12-21), note "club shields, Boxing Day". `publish 2026_52 --dry` ok, no warnings. The Monday 21 Dec 00:00 job publishes it (and closes week 51). All 20 clubs already have crests: nothing to wire.

| # | Kickoff UTC | Match | ESPN id |
|---|---|---|---|
| 1 | Sat 26 Dec 12:30 | Aston Villa v Leeds | 401878737 |
| 2 | Sat 26 Dec 15:00 | Everton v Sunderland | 401879197 |
| 3 | Sat 26 Dec 15:00 | Fulham v Brighton | 401878734 |
| 4 | Sat 26 Dec 15:00 | Ipswich v Brentford | 401879196 |
| 5 | Sat 26 Dec 15:00 | Tottenham v Bournemouth | 401878731 |
| 6 | Sat 26 Dec 17:30 | Hull v Liverpool | 401878733 |
| 7 | Sat 26 Dec 20:00 | Newcastle v Man City | 401878732 |
| 8 | Sun 27 Dec 14:00 | Coventry v Chelsea | 401878736 |
| 9 | Sun 27 Dec 16:30 | Man Utd v Forest | 401879195 |
| 10 | Sun 27 Dec 19:00 | Crystal Palace v Arsenal | 401878735 |

Not chosen: Chelsea v Aston Villa (Mon 21 Dec, offered as an early-week swap for Ipswich v Brentford), Championship, Scottish Premiership.

Note: no match before Sat 26 Dec, so the week opens quietly; the Christmas bot reminder could go out Thu 24 / Fri 25 Dec.

## League crests (owner's designs, same day)
Betty Facebook: blue-and-white, knight's head in a visored battle helmet at the top, a book at the bottom. Betty YouTube: red, white and black castle with a tall elongated stone chimney. Master League crest as the reference (heraldic shield, empty banner lettered afterwards). Prompts replaced in design/prompts/league-crests.md (the eagle / phoenix drafts are gone).

## Owner, 11 Dec: Christmas message + bigger prizes for Boxing Day week
- Send the week 52 message close to Christmas (bot broadcast; 24 or 25 Dec, before the Sat 26 Dec 12:30 first kickoff). Plain text, no emoji (owner's standing rule).
- Upscale the prizes for week 52 (usual 100 / 50 Stars). Amounts NOT decided yet: ask the owner. Note: owner's transfer minimum is 100 Stars (wk48), Stars only to Telegram accounts.
- If the bigger prizes should show in the app (Rules / Champions), that is a text change + deploy: check with the owner.
- To do before sending: owner sets amounts -> draft message for approval -> broadcast via `betty-admin.sh broadcast ids.txt msg.txt "Open Betty"`.

## Owner, 18 Dec: prizes 250 / 100 / 100 (top three)
- Re-checked 18 Dec: `publish 2026_52 --dry` ok, no warnings; all 10 kickoff times unchanged on ESPN.
- The Monday close awards the standard prizes only (worker.js `prizes = [{rank 1, 100}, {rank 2, 50}]`). No code change for one week: on Mon 28 Dec, after the automatic close of week 52, set the week 52 rows by hand (owner's go, one SQL on betty-db): rank 1 -> 250, rank 2 -> 100, add rank 3 -> 100 (same user rules: Telegram accounts only, isPrizeEligible). Then Champions shows the right Stars; mark paid with `paid 2026_52 1|2|3`.
- Ties: check gold_champions ranks for 2026_52 before writing (shared ranks).
- Message: NO Christmas greeting (owner, 18 Dec: big audience from Iran). Boxing Day framing only: a football tradition, neutral for everyone. Plain text, no emoji; send Thu 24 Dec as a bot broadcast with the "Open Betty" button, after owner approval.

Draft:
```
Boxing Day week in Betty Scores!

The full Premier League round, 10 matches on 26 and 27 December. First kick-off Saturday 12:30 UK, Aston Villa v Leeds.

Boxing Day prizes, this week only:
1st place: 250 Stars
2nd place: 100 Stars
3rd place: 100 Stars

Predict the exact scores, it is free. Good luck!
```

## 18 Dec: picture + test message
- Picture built from Betty's own crests (no AI image, no Christmas imagery): scripts/broadcast/boxing_day_card.html -> frontend/public/broadcast/boxing-day-2026.png (1080x1350: 10 matches with crests + UK kickoff, prizes 250/100/100, @bettyscores_bot). Commit 2781959, on dev (https://dev.betty-scores-app.pages.dev/broadcast/boxing-day-2026.png).
- Test sent to MikeKlimov only (tg 1056798742, message 223): Boxing Day text + picture + "Open Betty" button. Waiting for the owner's check.
- Mass send (after approval): 121 Telegram players (96 have predicted); drop known blocked ids; plus a post in @bettyscores_channel. Thu 24 Dec.

## 18 Dec: picture v2 + fun text, test #2 sent
- The card now has a gift box in the top-right corner: an open lid with a lime ribbon, a football popping out and sparkles (commit dfb3d70, deployed to dev).
  URL: https://dev.betty-scores-app.pages.dev/broadcast/boxing-day-2026.png?v=2
- The text uses the owner's emoji style, with 🎁 at the start instead of 🎄 (no Christmas symbol, because of the Iran audience), plus 🥇🥈🥉 ⭐ ⚽.
- Test sent only to @MikeKlimov (message_id 224). Mass send waits for the owner's approval (planned Thu 24 Dec, 121 TG players minus blocked ids, plus @bettyscores_channel).
- 18 Dec: the owner APPROVED the picture and text ("looks good"). The mass send is still planned for Thu 24 Dec, on the owner's word.

## 21 Dec: owner's Betty art on the card, test #3 sent
- The owner generated Betty (the schnauzer) popping out of a gift box with a football. Original: design/broadcast/betty-gift-original.png; cut-out: frontend/public/broadcast/betty-gift.png. It replaces the drawn SVG box in the top-right corner (commit b7b3a51, on dev).
- Card URL: https://dev.betty-scores-app.pages.dev/broadcast/boxing-day-2026.png?v=3
- Test #3 sent only to @MikeKlimov (message_id 228), with the approved text. Mass send Thu 24 Dec on the owner's go.

## 21 Dec: week 51 closed automatically
37 players, 10/10 results. Winners: 1. Meoyi777 (tg 5927189418), 15 pts, 100 Stars owed. 2. Samii8889 (tg 6756747600), 10 pts, 50 in the DB (100 with the transfer minimum), owed. 3. WR020 (tg 8521971817), 10 pts, exact tie with #2, broken by the earlier pick time, no prize. Week 52 published at 00:01 UTC. A results message is drafted (not sent).
- 21 Dec: the owner decided to send ONLY the Boxing Day promo. The week 51 results message is dropped (the test went out as msg 229 and will not be sent).
- 21 Dec: final test sent (msg 230, Betty card + text). The owner said "looks nice": the picture and text are FINAL. Mass send Thu 24 Dec on his go: broadcast to the TG players (minus blocked) + @bettyscores_channel, photo https://dev.betty-scores-app.pages.dev/broadcast/boxing-day-2026.png?v=3, text in scratchpad boxing_msg2.txt (copy also in this changelog).

## 22 Dec: week 51 prizes PAID
- The owner sent 100 Stars each to @Meoyi777 (1st) and @Samii8889 (2nd; the DB still says 50, as for wk48/50). Marked paid: `paid 2026_51 1`, `paid 2026_51 2`.
- Congratulations drafted for the owner to send personally, suggesting a club avatar (50 Stars = half the prize).

## 23 Dec: broadcast SCHEDULED for Thu 24 Dec 12:00 CET
- The owner said: send to all players tomorrow at 12:00 CET, adding "Play: @bettyscores_bot".
- Windows Task Scheduler task "Betty Boxing Day broadcast" on the owner's PC runs C:/Users/mihel/betty-broadcast/2026-12-24/send.sh (broadcast with the photo ?v=3 and the "Open Betty" button). Log: send.log in the same folder.
- Recipients: 116 (122 numeric tg_ids minus 6 blocked; the 4 internal accounts were added on the owner's request). The channel is not included.
- The scheduler path was tested with a task sending only to the owner (msg 235, OK).
- The PC must be on: if it is off at 12:00, the task runs as soon as the PC is back on.
- 23 Dec: the owner posted the promo in @bettyscores_channel himself today. No channel post from us.

## 24 Dec: broadcast RESULT
Ran at 12:00:02 to 12:02:13 CET. 116 sent: **90 delivered**, 26 failed (12 blocked the bot, 9 chat not found, 5 deactivated accounts). Their ids are kept locally, not in git: C:/Users/mihel/betty-broadcast/do-not-send.txt. Leave them out of future lists.
Full log: C:/Users/mihel/betty-broadcast/2026-12-24/send.log. The Task Scheduler task has run (one-off).
