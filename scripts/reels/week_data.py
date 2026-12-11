"""Numbers for the weekly forecast video (all matches of a Betty week).

    python scripts/reels/week_data.py scripts/reels/weeks/2026_53.json   # -> scripts/reels/weeks/2026_53.data.json

Input (weeks/<week>.json): week_id, title, dates, league (ESPN slug, e.g. eng.1),
events (ESPN event ids in video order), shorts (event ids for the vertical shorts).

Per match, from ESPN only (no keys needed):
- table: rank, played, points, W-D-L, goals for / against (standings)
- form: last five league results, newest last (team schedules)
- home record of the home side, away record of the away side
- top scorer of each side (match summary leaders)
- formation + starting XI from each side's last league match (tactics board)
- forecast: Poisson model on season goals (attack / defence strength against the
  league's home and away averages, shrunk toward average for small samples).
  Betty pick = the score with the most expected Betty points (3 exact, 1 result).
- bookmaker win/draw/win when ESPN has odds for the match (usually a few days before).
Run it again a day or two before the video goes out: form and table move every round.
"""
import argparse
import json
import math
import os
import re
import sys
import unicodedata
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer'
SHRINK = 3          # games of "league average" mixed into every team's rate
MAX_GOALS = 8


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode('utf-8'))


def fold(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    s = s.replace('&', 'and')
    s = re.sub(r'\b(fc|afc|the)\b', '', s)
    return re.sub(r'[^a-z]', '', s)


def crest_map():
    with open(os.path.join(ROOT, 'frontend', 'src', 'data', 'avatars.json'), encoding='utf-8') as f:
        avatars = json.load(f)
    out = {fold(a['name']): a['src'] for a in avatars if a.get('group') != 'nation'}
    shields = os.path.join(ROOT, 'frontend', 'src', 'data', 'shields.ts')
    with open(shields, encoding='utf-8') as f:
        for name, src in re.findall(r"'([^']+)':\s*'([^']+)'", f.read()):
            out[fold(name)] = src
    return out


def crest_for(team, crests):
    key = fold(team['displayName'])
    if key in crests:
        return {'src': crests[key], 'betty': True}
    for k, v in crests.items():           # "Brighton and Hove Albion" vs "Brighton"
        if k and (k in key or key in k):
            return {'src': v, 'betty': True}
    return {'src': team.get('logo') or '', 'betty': False}


def standings(league):
    s = get(f'https://site.api.espn.com/apis/v2/sports/soccer/{league}/standings')
    rows = {}
    for e in s['children'][0]['standings']['entries']:
        st = {x['name']: x for x in e['stats']}
        val = lambda k: int(float(st[k].get('value', 0) or 0))
        rows[e['team']['id']] = {
            'rank': val('rank'), 'played': val('gamesPlayed'), 'points': val('points'),
            'w': val('wins'), 'd': val('ties'), 'l': val('losses'),
            'gf': val('pointsFor'), 'ga': val('pointsAgainst'),
        }
    return rows


def results(league, team_id):
    """Completed league matches of one team, oldest first."""
    s = get(f'{SITE}/{league}/teams/{team_id}/schedule')
    out = []
    for e in s.get('events', []):
        c = e['competitions'][0]
        if c['status']['type'].get('state') != 'post':
            continue
        side = {x['homeAway']: x for x in c['competitors']}
        try:
            hs, as_ = int(float(side['home']['score']['value'])), int(float(side['away']['score']['value']))
        except (KeyError, TypeError, ValueError):
            continue
        home = side['home']['team']['id'] == team_id
        gf, ga = (hs, as_) if home else (as_, hs)
        opp = side['away' if home else 'home']['team']
        out.append({'id': e['id'], 'date': e['date'], 'home': home, 'gf': gf, 'ga': ga,
                    'res': 'W' if gf > ga else 'D' if gf == ga else 'L',
                    'opp': opp.get('abbreviation') or opp['displayName'][:3].upper()})
    out.sort(key=lambda r: r['date'])
    return out


def league_model(all_results):
    """League home/away goal averages from every completed match (each counted once)."""
    seen, hg, ag = set(), 0, 0
    for rs in all_results.values():
        for r in rs:
            if r['id'] in seen:
                continue
            seen.add(r['id'])
            h, a = (r['gf'], r['ga']) if r['home'] else (r['ga'], r['gf'])
            hg += h
            ag += a
    n = max(len(seen), 1)
    return hg / n, ag / n, len(seen)


def strengths(rs, home_avg, away_avg):
    """Attack and defence factors at home and away, shrunk toward 1."""
    def rate(games, key, avg):
        total = sum(g[key] for g in games)
        return (total + SHRINK * avg) / (len(games) + SHRINK) / avg
    hg = [r for r in rs if r['home']]
    ag = [r for r in rs if not r['home']]
    return {
        'att_home': rate(hg, 'gf', home_avg), 'def_home': rate(hg, 'ga', away_avg),
        'att_away': rate(ag, 'gf', away_avg), 'def_away': rate(ag, 'ga', home_avg),
    }


def poisson(k, lam):
    return math.exp(-lam) * lam ** k / math.factorial(k)


def forecast(lh, la):
    grid = [[poisson(i, lh) * poisson(j, la) for j in range(MAX_GOALS)] for i in range(MAX_GOALS)]
    ph = sum(grid[i][j] for i in range(MAX_GOALS) for j in range(MAX_GOALS) if i > j)
    pd = sum(grid[i][i] for i in range(MAX_GOALS))
    pa = 1 - ph - pd
    outcome = lambda i, j: ph if i > j else pd if i == j else pa
    best = max(((i, j) for i in range(6) for j in range(6)),
               key=lambda s: 3 * grid[s[0]][s[1]] + (outcome(*s) - grid[s[0]][s[1]]))
    top = sorted(((grid[i][j], i, j) for i in range(6) for j in range(6)), reverse=True)[:4]
    ev = 3 * grid[best[0]][best[1]] + (outcome(*best) - grid[best[0]][best[1]])
    return {
        'xg_home': round(lh, 2), 'xg_away': round(la, 2),
        'p': whole_percents([ph, pd, pa]),
        'pick': list(best), 'pick_prob': round(100 * grid[best[0]][best[1]], 1),
        'pick_ev': round(ev, 2),
        'top_scores': [{'score': [i, j], 'prob': round(100 * p, 1)} for p, i, j in top],
    }


def whole_percents(probs):
    raw = [p * 100 for p in probs]
    out = [int(x) for x in raw]
    for i in sorted(range(3), key=lambda i: raw[i] - out[i], reverse=True)[:100 - sum(out)]:
        out[i] += 1
    return out


def odds_percents(summary):
    """Bookmaker win/draw/win (margin removed) when ESPN carries odds."""
    for o in (summary.get('pickcenter') or []) + (summary.get('odds') or []):
        try:
            ml = [o['homeTeamOdds']['moneyLine'], o['drawOdds']['moneyLine'], o['awayTeamOdds']['moneyLine']]
        except (KeyError, TypeError):
            continue
        imp = [100 / (m + 100) if m > 0 else -m / (-m + 100) for m in ml]
        s = sum(imp)
        return {'provider': (o.get('provider') or {}).get('name', ''), 'p': whole_percents([x / s for x in imp])}
    return None


LINE = [('G', 0), ('SW', 1), ('CD', 1), ('LB', 1), ('RB', 1), ('LWB', 2), ('RWB', 2), ('DM', 2),
        ('CM', 3), ('LM', 3), ('RM', 3), ('AM', 4), ('LW', 5), ('RW', 5), ('CF', 4.5), ('LF', 5), ('RF', 5), ('F', 5)]
# ESPN: in a 3-4-2-1 the two behind the striker are CF-L / CF-R and the striker is F.


def depth_and_side(pos):
    base = pos.split('-')[0]
    depth = next((d for p, d in LINE if base == p), 3)
    side = 0.0
    if pos.endswith('-L') or base in ('LB', 'LWB', 'LM', 'LW', 'LF'):
        side = -1.0 if base in ('LB', 'LWB', 'LM', 'LW') else -0.5
    if pos.endswith('-R') or base in ('RB', 'RWB', 'RM', 'RW', 'RF'):
        side = 1.0 if base in ('RB', 'RWB', 'RM', 'RW') else 0.5
    return depth, side


def last_lineup(league, rs, team_id):
    """Formation and XI from the team's latest completed league match, in lines GK -> attack."""
    for r in reversed(rs[-3:]):
        try:
            s = get(f'{SITE}/{league}/summary?event={r["id"]}')
        except Exception:
            continue
        for ros in s.get('rosters', []):
            if ros['team']['id'] != team_id or not ros.get('formation'):
                continue
            xi = [p for p in ros['roster'] if p.get('starter')]
            if len(xi) != 11:
                continue
            players = []
            for p in xi:
                pos = (p.get('position') or {}).get('abbreviation', 'CM')
                d, sd = depth_and_side(pos)
                a = p['athlete']
                players.append({'name': a['displayName'], 'short': a.get('lastName') or a['displayName'].split()[-1],
                                'pos': pos, 'depth': d, 'side': sd, 'jersey': p.get('jersey', '')})
            gk = [p for p in players if p['pos'] == 'G'][:1] or [min(players, key=lambda p: p['depth'])]
            rest = sorted([p for p in players if p is not gk[0]], key=lambda p: (p['depth'], p['side']))
            counts = [int(x) for x in ros['formation'].split('-') if x.isdigit()]
            if sum(counts) != 10:
                counts = [4, 3, 3]
            lines, i = [gk], 0
            for c in counts:
                line = sorted(rest[i:i + c], key=lambda p: p['side'])
                lines.append(line)
                i += c
            return {'formation': ros['formation'], 'vs': r['opp'], 'lines': [[
                {k: p[k] for k in ('name', 'short', 'pos', 'jersey')} for p in line] for line in lines]}
    return None


def top_scorer(summary, team_id):
    for t in summary.get('leaders', []):
        if t['team']['id'] != team_id:
            continue
        for cat in t.get('leaders', []):
            if cat.get('name') == 'goalsLeaders' and cat.get('leaders'):
                ld = cat['leaders'][0]
                m = re.search(r'Goals:\s*(\d+)', ld.get('displayValue', ''))
                return {'name': ld['athlete']['displayName'],
                        'short': ld['athlete'].get('lastName') or ld['athlete']['displayName'],
                        'goals': int(m.group(1)) if m else None}
    return None


def streak(rs):
    """Current run, e.g. ('unbeaten', 6), ('winless', 4), ('won', 3)."""
    if not rs:
        return None
    rev = [r['res'] for r in reversed(rs)]
    won = next((i for i, x in enumerate(rev) if x != 'W'), len(rev))
    unbeaten = next((i for i, x in enumerate(rev) if x == 'L'), len(rev))
    winless = next((i for i, x in enumerate(rev) if x == 'W'), len(rev))
    lost = next((i for i, x in enumerate(rev) if x != 'L'), len(rev))
    for kind, n, floor in (('won', won, 3), ('lost', lost, 3), ('unbeaten', unbeaten, 5), ('winless', winless, 4)):
        if n >= floor:
            return {'kind': kind, 'n': n}
    return None


def rank_of(table, team_id, key, reverse):
    order = sorted(table, key=lambda t: table[t][key] / max(table[t]['played'], 1), reverse=reverse)
    return order.index(team_id) + 1


def facts(side, other, table, venue):
    """Candidate one-line facts with a weight; the video shows the strongest."""
    t, out = side['table'], []
    name = side['short']
    att = rank_of(table, side['id'], 'gf', True)
    dfn = rank_of(table, side['id'], 'ga', False)
    gpg = t['gf'] / max(t['played'], 1)
    cpg = t['ga'] / max(t['played'], 1)
    if att <= 3:
        out.append((9 - att, f'{name}: {t["gf"]} goals in {t["played"]}, number {att} attack in the league'))
    if dfn <= 3:
        out.append((9 - dfn, f'{name}: only {t["ga"]} conceded in {t["played"]}, number {dfn} defence'))
    if dfn >= len(table) - 2:
        out.append((6, f'{name} concede {cpg:.1f} a game, one of the three leakiest defences'))
    if att >= len(table) - 2:
        out.append((6, f'{name} score {gpg:.1f} a game, one of the three weakest attacks'))
    s = side['streak']
    if s:
        txt = {'won': f'{name} have won {s["n"]} in a row',
               'lost': f'{name} have lost {s["n"]} in a row',
               'unbeaten': f'{name} are unbeaten in {s["n"]} league games',
               'winless': f'{name} have not won in {s["n"]} league games'}[s['kind']]
        out.append((5 + s['n'], txt))
    rec = side['venue_record']
    if rec['played'] >= 4:
        if rec['w'] / rec['played'] >= 0.7:
            out.append((7, f'{name}: {rec["w"]} wins in {rec["played"]} {venue}'))
        if rec['w'] == 0:
            out.append((7, f'{name}: no win in {rec["played"]} {venue}'))
        if rec['l'] == 0:
            out.append((6, f'{name}: unbeaten {venue} ({rec["w"]}W {rec["d"]}D)'))
    sc = side.get('scorer')
    if sc and sc.get('goals') and sc['goals'] >= 6:
        out.append((sc['goals'] - 2, f'{sc["name"]}: {sc["goals"]} league goals for {name}'))
    return out


def ordinal(n):
    return f'{n}{"th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")}'


def plain_facts(side, venue):
    """Low-weight fallbacks so every match has at least two lines."""
    t, rec, name = side['table'], side['venue_record'], side['short']
    form = side['form']
    out = [(1, f'{name}: {ordinal(t["rank"])}, {t["points"]} points from {t["played"]} games')]
    if form:
        w = sum(f['res'] == 'W' for f in form)
        out.append((1.5, f'{name}: {w} wins in the last {len(form)}'))
    if rec['played']:
        out.append((2, f'{name} {venue}: {rec["w"]}W {rec["d"]}D {rec["l"]}L, goals {rec["gf"]}-{rec["ga"]}'))
    return out


def hook(m):
    """The text-led opener: one sharp question per match."""
    h, a = m['home'], m['away']
    rh, ra = h['table']['rank'], a['table']['rank']
    fav, dog = (h, a) if rh < ra else (a, h)
    gap = abs(rh - ra)
    hs, as_ = h['streak'] or {}, a['streak'] or {}
    if hs.get('kind') == 'unbeaten' and as_.get('kind') == 'unbeaten':
        return f'Two unbeaten runs. One has to give.'
    if fav['table']['rank'] == 1:
        return f'Can {dog["short"]} stop the leaders?'
    for s, side in ((hs, h), (as_, a)):
        if s.get('kind') == 'winless' and s['n'] >= 4:
            return f'{side["short"]}: {s["n"]} without a win. Is this the night it ends?'
        if s.get('kind') == 'won' and s['n'] >= 3:
            return f'{side["short"]} have won {s["n"]} straight. Who stops them?'
    if gap <= 2:
        return f'{rh} v {ra} in the table. Every point counts.'
    if gap >= 10:
        return f'{fav["short"]} are {gap} places higher. Upset on the cards?'
    return f'{h["short"]} at home to {a["short"]}. Who takes it?'


SHORT_NAMES = {
    'Manchester City': 'Man City', 'Manchester United': 'Man Utd', 'Tottenham Hotspur': 'Spurs',
    'Brighton & Hove Albion': 'Brighton', 'AFC Bournemouth': 'Bournemouth', 'Nottingham Forest': 'Forest',
    'Newcastle United': 'Newcastle', 'Wolverhampton Wanderers': 'Wolves', 'West Ham United': 'West Ham',
    'Leeds United': 'Leeds', 'Ipswich Town': 'Ipswich', 'Coventry City': 'Coventry', 'Hull City': 'Hull',
    'Heart of Midlothian': 'Hearts', 'Crystal Palace': 'Palace',
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('week')
    ap.add_argument('--out')
    args = ap.parse_args()
    with open(args.week, encoding='utf-8') as f:
        week = json.load(f)
    league = week['league']
    crests = crest_map()
    print('standings ...', file=sys.stderr)
    table = standings(league)
    print(f'results of {len(table)} teams ...', file=sys.stderr)
    all_results = {tid: results(league, tid) for tid in table}
    home_avg, away_avg, n = league_model(all_results)
    print(f'league: {n} matches, home {home_avg:.2f} away {away_avg:.2f} goals a game', file=sys.stderr)

    matches = []
    for eid in week['events']:
        s = get(f'{SITE}/{league}/summary?event={eid}')
        comp = s['header']['competitions'][0]
        sides = {}
        for c in comp['competitors']:
            team, tid = c['team'], c['team']['id']
            rs = all_results.get(tid, [])
            venue = [r for r in rs if r['home'] == (c['homeAway'] == 'home')]
            sides[c['homeAway']] = {
                'id': tid, 'name': team['displayName'],
                'short': SHORT_NAMES.get(team['displayName'], team.get('shortDisplayName') or team['displayName']),
                'abbr': team.get('abbreviation', ''), 'crest': crest_for(team, crests),
                'color': '#' + (team.get('color') or '444444'),
                'table': table.get(tid, {}),
                'form': [{'res': r['res'], 'score': f'{r["gf"]}-{r["ga"]}', 'opp': r['opp'], 'home': r['home']} for r in rs[-5:]],
                'streak': streak(rs),
                'venue_record': {'played': len(venue), 'w': sum(r['res'] == 'W' for r in venue),
                                 'd': sum(r['res'] == 'D' for r in venue), 'l': sum(r['res'] == 'L' for r in venue),
                                 'gf': sum(r['gf'] for r in venue), 'ga': sum(r['ga'] for r in venue)},
                'scorer': top_scorer(s, tid),
                'lineup': last_lineup(league, rs, tid),
                '_str': strengths(rs, home_avg, away_avg),
            }
        h, a = sides['home'], sides['away']
        lh = home_avg * h['_str']['att_home'] * a['_str']['def_away']
        la = away_avg * a['_str']['att_away'] * h['_str']['def_home']
        m = {'id': eid, 'kickoff': comp['date'], 'home': h, 'away': a,
             'model': forecast(lh, la), 'odds': odds_percents(s)}
        fs = sorted(facts(h, a, table, 'at home') + facts(a, h, table, 'away'), key=lambda x: -x[0])
        if len(fs) < 3:
            fs += sorted(plain_facts(h, 'at home') + plain_facts(a, 'away'), key=lambda x: -x[0])[:3 - len(fs)]
        m['facts'] = [t for _, t in fs[:3]]
        m['hook'] = hook(m)
        for side in (h, a):
            side.pop('_str')
        matches.append(m)
        p = m['model']
        print(f'{h["short"]:>12} v {a["short"]:<12} xG {p["xg_home"]:.2f}-{p["xg_away"]:.2f} '
              f'{p["p"]} pick {p["pick"][0]}:{p["pick"][1]}  | {m["hook"]}', file=sys.stderr)

    out = {k: week[k] for k in ('week_id', 'title', 'dates', 'league')}
    out.update({'shorts': week.get('shorts', []), 'model_note': f'Poisson on {n} league matches this season',
                'matches': matches})
    path = args.out or args.week.replace('.json', '.data.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(path, file=sys.stderr)


if __name__ == '__main__':
    main()
