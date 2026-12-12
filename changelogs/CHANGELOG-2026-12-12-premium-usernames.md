# 12 Dec 2026: _app / _game usernames reserved as channels

Telegram now lets Premium accounts give bots usernames ending in `agent`, `ai`, `app` or `game` (not only `bot`).

## What happened
- Owner tried BotFather `/newbot` with `@Bettyscores_app`: refused, "you can link up to 2 premium usernames across all your bots". The owner's Premium account already uses both slots on the Illyria bots (@Illyria_app, @Illyria_game, reserved 12 Dec).
- Channels do not count toward that limit, so the Betty names are held as public channels instead.

## Betty names now held (owner's account, as public channels, empty)
| Username | Held since |
|---|---|
| @betty_app | 2 Nov 2026 |
| @betty_game | 2 Nov 2026 |
| @Bettyscores_app | 12 Dec 2026 |
| @Bettyscores_game | 12 Dec 2026 |

## Decisions / notes
- The game stays on **@bettyscores_bot**: every player, the Master League link, ref links and the Facebook / YouTube league links (from 28 Dec) use `t.me/bettyscores_bot/app`.
- To put one of these names on a bot later: free it from its channel (change the channel's username), then claim it at once in BotFather. Needs a free premium slot: release one Illyria name, or use another Premium account (e.g. @bettyscores if it gets Premium).
- A second bot cannot open Betty as-is: the worker only accepts initData signed with @bettyscores_bot's token. Opening Betty from @betty_game etc. needs the worker to accept a second bot token (small change, dev test, deploy). Until then a second bot could only reply with a button to @bettyscores_bot.
