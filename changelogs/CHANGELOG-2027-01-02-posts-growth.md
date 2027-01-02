# 1 - 2 Jan 2027: match posts, short links, Arvin, growth plan

## Match posts (Facebook + YouTube)
- Post texts written for Chelsea v Newcastle (FB + YT), Brighton v Man Utd (YT), Man City v Tottenham (FB + YT). Format: title "<Home> v <Away>: what is your score?", date, league line, free / Google or name, scoring 3/1, Telegram Stars, join link, "Picks close at kick-off". No kick-off time (sheet time zone not stated).
- Owner showed YouTube cutting long links in Shorts descriptions; links in Shorts descriptions/comments can't be tapped at all (since 2023).

## Short league links: LIVE 2 Jan (commits e700f19, 99e75d9)
- frontend/public/_redirects: /yt, /YT, /yt/ -> /?league=youtube; /fb, /FB, /fb/ -> /?league=facebook (302), before the SPA fallback.
- Dev checked, then live deployed on owner's "deploy": app.bettyscores.com/yt and /fb land on the Join form. Desktop only, not phone/Telegram.
- Use in posts: `Join: app.bettyscores.com/yt` (or /fb) and `On Telegram? Play there: t.me/bettyscores_bot`. Also: short link on screen at the end of videos, full link in the channel profile links.

## Arvin (= Tezar)
- Deal check: owner's own message (11 Nov) = 500 Stars for December, January budget review. One payment only (paid as 10 TON). No monthly deal.
- Tezar asked for TON early and proposed a casino section. Owner's reply (his text): another 10 TON as fair compensation, no promise of more; casino declined (no developer capacity); offer: grow sports channels/games to 1000+ users and share 50% of betting-ad revenue after project costs.
- My notes for the owner: make "after costs" concrete; betting ad networks pay by player country (Iran: betting banned, Telegram blocked).
- Option discussed: instead of gifts, 10 TON per 100 new players who join by his link and play at least 2 weeks (counted from the database). Owner to decide.

## Growth decisions (owner, 2 Jan)
1. Paying channel admins: no (10 admins asked, 1 answered and wanted money).
2. Arvin / Iran is the cheap traffic source.
3. Messaging past winners brought no growth.
4. Daily channel post with mid-week standings, starting 2 Jan. Owner's "Mihail Klimov" shows in the live table (rank 1 on 2 Jan), count it when saying "N players share the lead".
5. Prize budget up only past 1000 players, or for the CL final / a European final in England.
6. Match-day group examples found (Football Nation on Discord, BettorEdge group bot, Footalytics graded predictions, Predict The Football mini-leagues). Idea "Betty Match Day" group not built, owner to decide.
7. Videos: pre-match analytics with Betty animated; Tanya once a month for big events.

## Channel posts 2 Jan
- Announcement of the live weekly table (Champions, "This week", updates 00:00 CET after each match day, Stars on Monday close), with week 53 so far: Leeds 3:1 Everton, 58 picks, no exact score, seven players on 1 point.
- Next: Sunday morning daily post after Saturday's 8 matches (table updates 00:00 CET). Week 53 auto-closes Mon 4 Jan 00:00; check winners, pay only after owner confirms.
