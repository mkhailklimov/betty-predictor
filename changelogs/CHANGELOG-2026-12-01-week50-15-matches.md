# Week 50 (7-13 Dec 2026): 15-match experiment

Owner, 1 Dec: try 15 matches instead of 10 and ask the players whether they like it. English clubs + Celtic/Hearts. No Nations League this week (no internationals in December; next window March 2027). Dortmund v Inter dropped (only English clubs).

## Matches (sheet Release2.1 rows 72-86, Week_start 2026-12-07, kickoff UTC)

| # | Kickoff | Competition | Match | ESPN id |
|---|---|---|---|---|
| 1 | Tue 8 Dec 20:00 | Champions League | Barcelona v Man City | 401915285 |
| 2 | Tue 8 Dec 20:00 | Champions League | Aston Villa v PSG | 401915286 |
| 3 | Tue 8 Dec 20:00 | Champions League | Man Utd v RB Leipzig | 401915371 |
| 4 | Wed 9 Dec 20:00 | Champions League | Arsenal v Real Madrid | 401915367 |
| 5 | Wed 9 Dec 20:00 | Champions League | Liverpool v Porto | 401915369 |
| 6 | Thu 10 Dec 17:45 | Europa League | Omonia Nicosia v Celtic | 401915498 |
| 7 | Thu 10 Dec 17:45 | Europa League | Jagiellonia v Crystal Palace | 401915496 |
| 8 | Thu 10 Dec 20:00 | Europa League | AC Milan v Sunderland | 401915493 |
| 9 | Thu 10 Dec 20:00 | Europa League | Bournemouth v Viktoria Plzen | 401915488 |
| 10 | Thu 10 Dec 20:00 | Conference League | Brighton v Monaco | 401915732 |
| 11 | Thu 10 Dec 20:00 | Conference League | Hearts v Borac Banja Luka | 401915793 |
| 12 | Sat 12 Dec 15:00 | Premier League | Liverpool v Leeds | 401878743 |
| 13 | Sat 12 Dec 17:30 | Premier League | Man City v Chelsea | 401878742 |
| 14 | Sun 13 Dec 14:00 | Premier League | Arsenal v Bournemouth | 401878746 |
| 15 | Sun 13 Dec 19:00 | Premier League | Crystal Palace v Man Utd | 401879207 |

## Code (main)
- Worker: MAX_CHALLENGES 10 -> 15 (publish refused more than 10 before). Must be LIVE before the Monday 7 Dec publish.
- App: more than 10 cards -> smaller dots (7px, gap 4px) so they fit between Prev and Next on a narrow phone.
- Not changed: About page and bot welcome still say "10 top football matches" (change if the experiment stays).

## To do
1. Owner generates 11 crests tonight (prompts below, also in design/prompts/club-crests.md), saves to frontend/public/teams/Cards/.
2. I cut them, wire them (shields.ts EXTRA_SHIELDS + avatars.json), dev, check at 3x, owner says deploy.
3. Worker with limit 15 deployed LIVE (needs "deploy"), then `publish 2026_50 --dry` before Monday.
4. Mon 7 Dec: close week 49 first, then week 50 goes out.
5. After the week: ask the players (channel poll) whether 15 is better or worse than 10.

## Crest prompts (11 new clubs)

#### Barcelona - `UCL_BAR.png`

```
A bold cartoon sticker of a blazing golden football bursting through the shield with sharp orange flames and speed lines behind it, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a shield of deep blue and garnet red vertical stripes, with a small red cross on white in the top left corner and a thick gold border. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

#### Paris Saint-Germain - `UCL_PSG.png`

```
A bold cartoon sticker of the Eiffel Tower standing tall and lit up, bright sparks and light rays bursting from its top, a small golden fleur-de-lis at its foot, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a deep navy blue shield with one wide red vertical band down the middle and a thin white line between them, thick navy border. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

#### RB Leipzig - `UCL_RBL.png`

```
A bold cartoon sticker of one powerful red bull charging forward, head down, sharp curved horns, steam blasting from its nostrils, fierce narrow eyes, one front hoof kicking a golden football, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a white shield with a thick red border and a thin navy line inside it. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

#### Real Madrid - `UCL_RMA.png`

```
A bold cartoon sticker of a bold golden royal crown with sharp points and jewels, glowing and shining, a clean white football under it, small sparkles around it, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a pure white shield with one diagonal royal purple band and a thick gold border. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

#### FC Porto - `UCL_POR.png`

```
A bold cartoon sticker of a fierce blue dragon rearing up with wings spread wide, sharp horns, narrow glowing eyes, a confident roar with a small burst of white fire, claws out, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a white shield with a thick royal blue border and a thin gold line inside it. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

#### Omonia Nicosia - `UEL_OMO.png`

```
A bold cartoon sticker of a bright lime-green three-leaf clover with sharp blade-edged leaves, a small golden star shining at its centre, sparks of light around it, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a white shield with a thick bright green border and a thin gold line inside it. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

#### Jagiellonia Bialystok - `UEL_JAG.png`

```
A bold cartoon sticker of a proud white eagle with wings spread wide and a small golden crown, sharp eyes under angry brows, talons out, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a shield split vertically into bright yellow and red halves, with a thick red border. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

#### AC Milan - `UEL_MIL.png`

```
A bold cartoon sticker of a fierce black devil head seen from the front, sharp curved horns, narrow glowing red eyes, a wicked confident grin, a small pointed beard, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a shield of red and black vertical stripes with a thick black border and a thin gold line inside it. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

#### Viktoria Plzen - `UEL_PLZ.png`

```
A bold cartoon sticker of a sleek white greyhound leaping forward at full speed, ears back, sharp focused eyes, a confident grin, speed lines behind it, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a shield split vertically into red and blue halves, with a thick gold border. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

#### AS Monaco - `UECL_MON.png`

```
A bold cartoon sticker of two crossed silver swords with golden hilts, a shining white football where they cross, small sparks flying, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a shield split diagonally into red and white halves, with a red and white diamond pattern along the top and a thick gold border. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

#### Borac Banja Luka - `UECL_BOR.png`

```
A bold cartoon sticker of a powerful armoured fist raised high, gripping a short sword, sparks flying from the steel, three-dimensional with simple bold shading and one shiny highlight. Drawn as a modern sports team logo, like NBA or NHL team logos: simplified bold shapes, clean thick outlines, bright punchy colours. On a shield seen straight from the front, upright and symmetrical, not tilted: a shield split vertically into red and blue halves, with a thick white line between them and a thick navy border. Shown as a die-cut sticker with an even white edge that follows the shield, centred on a plain light grey background, square image. No text, no letters, no numbers.
```

## 3 Dec: 11 crests wired (dev)
- Owner saved the 11 crests in betty-release-2.1/.../avatars/clubs (old worktree). Originals copied to C:/Users/mihel/betty-crests/v8, cut with cut.py into betty-predictor/frontend/public/avatars/clubs (512px RGBA, clean edges, checked on a dark contact sheet).
- Cards: shields.ts EXTRA_SHIELDS by exact ESPN names. Avatar picker: 11 new "club" entries in avatars.json (worker validates the same list, so the worker deploy is needed too). CREST_VERSION 2026-12-03a.
- Dev worker + frontend deployed. All 15 week 50 cards rendered on dev at 3x with mocked week data: every card has both crests; 15 dots fit at 360px width.
- Note: Omonia (3-leaf) and Celtic (4-leaf) are both clovers on the same card, as expected.
- Next: owner "deploy" (worker: limit 15 + avatar list; frontend: crests + dots), then `publish 2026_50 --dry`, Mon 7 Dec close week 49 then publish week 50.

## 3 Dec: LIVE
- Worker (limit 15 + avatar list) and frontend (11 crests, small dots) deployed LIVE from main a609355.
- `publish 2026_50 --dry`: ok, 15 rows, no warnings. Live site serves the new crests and the new bundle.
- Mon 7 Dec: close week 49 first, then week 50 publishes (cron or `publish 2026_50`).
