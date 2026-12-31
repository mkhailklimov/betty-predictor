// Betty Predictor API — Cloudflare Worker + D1
import AVATARS from '../../frontend/src/data/avatars.json';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

function uuid() {
  return crypto.randomUUID();
}

// PRO avatars: every FIFA nation + Premier League clubs (EPL_XXX). Shared
// with the frontend picker via frontend/src/data/avatars.json.
// 'special' avatars (e.g. PIR pirate flag) are given by hand only, never chosen.
const ALLOWED_TEAMS = new Set(AVATARS.filter(a => a.group !== 'special').map(a => a.code));

// Internal/test accounts — excluded from gold marts (Champions/Leaderboard).
// MikeKlimov, bettyscores bot, bet_monitoring, TestUser, Illyria30_ad (added
// 2026-10-11), Neymar = owner's incognito test guest (added 2026-12-31).
// Not ranked, so never awarded a Stars prize.
const INTERNAL_TG_IDS = new Set(['1056798742', '8513208258', '7653593987', 'test_123', '8995334871',
  'guest:6e55c5be-5daa-4648-96f4-ba171bdd63bb']);

// Who can be ranked for the weekly Stars: Telegram players, and browser guests
// who chose a nickname (default guest name is 'Guest'). Takes a silver dimUser row.
// One line per step of a Stars purchase (migration 0011). Never breaks the payment itself.
async function logPayment(env, userId, tgId, payload, step, stars) {
  try {
    await env.DB.prepare(
      'INSERT INTO payment_log (user_id, tg_id, payload, step, stars) VALUES (?, ?, ?, ?, ?)'
    ).bind(userId, tgId, payload || null, step, stars).run();
  } catch (e) {
    console.error('payment_log failed:', e && e.message);
  }
}

function isPrizeEligible(u) {
  if (u.is_internal) return false;
  if (!String(u.tg_id).startsWith('guest:')) return true;
  return !!u.username && u.username !== 'Guest';
}

// Canonical scoring — the ONE place scoring is defined.
//   correct outcome (1/X/2)            → 1 point
//   exact score (implies outcome)      → 3 points TOTAL (not 1+3)
//   otherwise                          → 0
function scoreBet(predOutcome, predHome, predAway, resOutcome, resHome, resAway) {
  const correctOutcome = predOutcome === resOutcome ? 1 : 0;
  const correctScore = correctOutcome && predHome === resHome && predAway === resAway ? 1 : 0;
  const points = correctScore ? 3 : correctOutcome ? 1 : 0;
  return { points, correctOutcome, correctScore };
}

export default {
  // Cron triggers — dispatch by schedule string:
  //   "0 * * * *"  → hourly match-status update
  //   "0 6 * * FRI" (or "0 6 * * 5") → weekly Friday close-out: marts + D1→Sheets sync
  //
  // Cloudflare echoes event.cron back VERBATIM as declared in wrangler.toml, so this
  // must accept both the named and numeric day-of-week forms. Matching only one form
  // silently routes the weekly run into the hourly branch below (which flips matches
  // to finished without ever writing scores) — that shipped, and the weekly sync never
  // ran once. Keep both forms accepted if wrangler.toml is ever edited either way.
  // Cron triggers — v2 schedule (§5.6):
  //   "0 0 * * 1" / "0 0 * * MON"  — Monday 00:00: close week → award prizes → publish next week
  //   "0 3 * * *"                    — Daily 03:00: ingest fixtures + results, refresh Candidates
  //   "0 * * * *"                    — Hourly: lock matches at kickoff
  //   "0 6 * * 5" / "0 6 * * FRI"  — Friday 06:00: sheet mirrors (Users / Bets / Marts / Prizes)
  //
  // Every new schedule must accept BOTH the named and numeric day-of-week forms.
  // See the comment at the top of this block.
  async scheduled(event, env, ctx) {
    const MONDAY = new Set(['0 0 * * 1', '0 0 * * MON']);
    const DAILY_INGEST = new Set(['0 3 * * *']);
    const FRIDAY_SYNC = new Set(['0 6 * * 5', '0 6 * * FRI']);

    if (MONDAY.has(event.cron)) {
      // Monday midnight: close the just-ended week, award prizes, publish next.
      ctx.waitUntil((async () => {
        try {
          // The week that just ended: go back 1 day to land in last week.
          const lastWeek = weekBounds(new Date(Date.now() - 86400000));
          console.log('autoCloseWeek:', JSON.stringify(await autoCloseWeek(env, lastWeek.week_id)));
        } catch (e) { console.error('closeWeek failed', e); }
        try {
          // This cron fires at Monday 00:00 UTC, so the week to publish is the one starting
          // now (+1 hour for safety), not now + 7 days (that was week+1 and never in the
          // sheet, so nothing was published; found 7 Dec 2026).
          const nextWeek = weekBounds(new Date(Date.now() + 3600000)).week_id;
          console.log('publishWeek:', JSON.stringify(await publishWeekFromSheet(env, { weekId: nextWeek })));
          console.log('publishChallenges:', JSON.stringify(
            await publishChallengesFromSheet(env, { weekId: nextWeek })
          ));
        } catch (e) { console.error('weekly publish failed', e); }
      })());
      return;
    }

    if (DAILY_INGEST.has(event.cron)) {
      // Daily 03:00: ingest fixtures/results, sync adjustments, and refresh marts.
      ctx.waitUntil((async () => {
        try { console.log('ingest:', JSON.stringify(await ingestFixtures(env))); }
        catch (e) { console.error('ingestFixtures failed', e); }
        // Last week still open (a score was not final at Monday 00:00)? Try again.
        try {
          const prev = weekBounds(new Date(Date.now() - 7 * 86400000)).week_id;
          const w = await env.DB.prepare('SELECT status FROM weeks WHERE week_id = ?').bind(prev).first();
          if (w && w.status !== 'closed') console.log('autoCloseWeek retry:', JSON.stringify(await autoCloseWeek(env, prev)));
        } catch (e) { console.error('autoCloseWeek retry failed', e); }
        try { console.log('candidates:', JSON.stringify(await refreshCandidatesTab(env))); }
        catch (e) { console.error('refreshCandidates failed', e); }
        // Also pull FIFA results for any WC matches still in the DB.
        try { await ingestFifaResults(env); } catch (e) { console.error('ingestFifa failed', e); }
        try {
          const rec = await reconcileResults(env, { apply: true });
          console.log('reconcile:', JSON.stringify(rec));
        } catch (e) { console.error('reconcile failed', e); }
        try { console.log('adjustments:', JSON.stringify(await syncAdjustmentsFromSheet(env))); }
        catch (e) { console.error('adj sync failed', e); }
        try { console.log('marts:', JSON.stringify(await rebuildMartsIfChanged(env))); }
        catch (e) { console.error('mart refresh failed', e); }
      })());
      return;
    }

    if (FRIDAY_SYNC.has(event.cron)) {
      // Friday: refresh marts, then mirror everything OUT to the sheet.
      ctx.waitUntil((async () => {
        try { await syncAdjustmentsFromSheet(env); } catch (e) { console.error('adj sync failed', e); }
        await rebuildMartsIfChanged(env);
        for (const [tab, fn] of [
          ['Users', syncUsersToSheet],
          ['Bets', syncBetsToSheet],
          ['Marts', exportMartsToSheet],
          ['Prizes', syncPrizesToSheet],
          ['Challenge Predictions', syncChallengePredictionsToSheet],
          ['Challenge Results', syncChallengeResultsToSheet],
          ['Leagues and payments', syncLeaguesPaymentsToSheet],
        ]) {
          try { console.log(tab, 'sync:', JSON.stringify(await fn(env))); }
          catch (e) { console.error(tab, 'sync failed', e); }
        }
      })());
      return;
    }

    // Hourly: the 90-minute scores of finished cards (release 2.2), then lock started matches.
    try { await refreshLiveResults(env); } catch (e) { console.error('live results failed', e); }
    const now = new Date();
    // Live standings (27 Dec): at midnight in Belgrade (the owner's clock, DST-safe) score the
    // cards whose match is over, so the Champions tab shows this week's table while it is played.
    try {
      const bgHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Belgrade', hour: '2-digit', hourCycle: 'h23' }).format(now));
      if (bgHour === 0) console.log('live standings:', JSON.stringify(await scoreFinishedCards(env, weekBounds(now).week_id)));
    } catch (e) { console.error('live standings failed', e); }
    const { results: matches } = await env.DB.prepare(
      'SELECT id, time, match_date_utc FROM matches WHERE is_active = 1'
    ).all();
    const updates = [];

    for (const match of matches) {
      const timeStr = match.time || match.match_date_utc;
      if (!timeStr) continue;

      let kickoffTime = timeStr.includes('T') ? timeStr : timeStr.replace(' ', 'T');
      if (!/[Zz]|[+-]\d{2}:?\d{2}$/.test(kickoffTime)) kickoffTime += 'Z';
      const kickoff = new Date(kickoffTime);
      if (Number.isNaN(kickoff.getTime()) || now < kickoff) continue;

      updates.push(env.DB.prepare(
        `UPDATE matches SET is_active = 2, status = 'live', updated_at = datetime('now')
         WHERE id = ? AND is_active = 1`
      ).bind(match.id));
    }

    if (updates.length) await env.DB.batch(updates);
  },

  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    try {
      // Health
      if (path === '/' || path === '/health') {
        return json({ status: 'healthy', name: 'Betty API', version: '0.2.0' });
      }

      // --- Users ---
      if (method === 'POST' && path === '/api/user/register') {
        const body = await request.json();
        const { username, first_name, last_name } = body;
        // Identity comes from the signed initData, never from the body: a
        // client-supplied tg_id let anyone register (and thus act as) any user.
        // During the rollout window a legacy client may still post its own id.
        const authResult = await resolveTgId(request, env);
        const tg_id = authResult ? authResult.tgId : (env.ALLOW_LEGACY_AUTH === '1' ? body.tg_id : null);
        if (!tg_id) return json({ detail: 'Unauthorized' }, 401);

        const existing = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(tg_id).first();
        if (existing) return json(existing, 200);

        const id = uuid();
        // Prefer the @handle; fall back to the Telegram first/last name (most
        // users have no @username set), and only then to the User_<tg_id> stub.
        const fullName = [first_name, last_name].map((s) => (s || '').trim()).filter(Boolean).join(' ');
        const displayName = username || fullName || `User_${tg_id}`;
        const authSource = authResult ? authResult.authSource : 'miniapp';
        const refSource = body.ref_source || null;
        await env.DB.prepare(
          'INSERT INTO users (id, tg_id, username, auth_source, ref_source) VALUES (?, ?, ?, ?, ?)'
        ).bind(id, tg_id, displayName, authSource, refSource).run();

        const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
        return json(user, 201);
      }

      if (method === 'POST' && path === '/api/user/wallet') {
        const body = await request.json();
        const { ton_address } = body;
        if (!ton_address || typeof ton_address !== 'string') {
          return json({ detail: 'ton_address required' }, 400);
        }
        const token = await resolveTgIdStr(request, env);
        if (!token) return json({ detail: 'Unauthorized' }, 401);
        const user = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(token).first();
        if (!user) return json({ detail: 'User not found' }, 401);
        await env.DB.prepare(
          'UPDATE users SET ton_wallet = ?, ton_consent = 1, updated_at = datetime("now") WHERE id = ?'
        ).bind(ton_address, user.id).run();
        return json({ ok: true });
      }

      // --- Facebook / Google login (31 Dec 2026, migration 0014) ---
      // GET /api/auth/config  public client ids; a login button shows only when its id is set.
      if (method === 'GET' && path === '/api/auth/config') {
        return json({ facebook_app_id: env.FACEBOOK_APP_ID || null, google_client_id: env.GOOGLE_CLIENT_ID || null });
      }

      // POST /api/user/social {provider, code, redirect_uri}  (Authorization: guest <token>)
      // Redirect login: the provider sends the player back to app.bettyscores.com/auth/<provider>
      // with a code; the site posts it here. We swap the code for the account's id and name,
      // then link it to the browser guest, or switch to the guest already linked to that account
      // (same player on a new device; this guest's picks and league move over).
      if (method === 'POST' && path === '/api/user/social') {
        const auth = await resolveTgId(request, env);
        if (!auth || auth.authSource !== 'guest') return json({ detail: 'Browser guest session required' }, 401);
        const body = await request.json().catch(() => ({}));
        const provider = String(body.provider || '');
        const redirectUri = String(body.redirect_uri || '');
        const code = String(body.code || '');
        if (!['facebook', 'google'].includes(provider) || !code) return json({ detail: 'Bad login request' }, 400);
        if (!SOCIAL_REDIRECTS.includes(redirectUri.replace(/\/(facebook|google)$/, ''))) {
          return json({ detail: 'Bad redirect' }, 400);
        }
        let profile;
        try {
          profile = await socialProfile(env, provider, code, redirectUri);
        } catch (e) {
          console.error('social login failed:', provider, e && e.message);
          return json({ detail: 'Login failed, try again' }, 400);
        }
        const me = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(auth.tgId).first();
        if (!me) return json({ detail: 'User not found' }, 404);
        const linked = await env.DB.prepare(
          'SELECT * FROM users WHERE provider = ? AND provider_uid = ? AND merged_into IS NULL'
        ).bind(provider, profile.uid).first();

        if (linked && linked.id !== me.id) {
          // Same Facebook/Google account seen before: continue as that player.
          await env.DB.batch([
            env.DB.prepare(
              `UPDATE challenge_predictions SET user_id = ? WHERE user_id = ?
                 AND challenge_id NOT IN (SELECT challenge_id FROM challenge_predictions WHERE user_id = ?)`
            ).bind(linked.id, me.id, linked.id),
            env.DB.prepare(
              `UPDATE league_members SET user_id = ? WHERE user_id = ?
                 AND NOT EXISTS (SELECT 1 FROM league_members WHERE user_id = ?)`
            ).bind(linked.id, me.id, linked.id),
            env.DB.prepare('DELETE FROM league_members WHERE user_id = ?').bind(me.id),
            env.DB.prepare('UPDATE users SET merged_into = ?, updated_at = datetime("now") WHERE id = ?').bind(linked.id, me.id),
            env.DB.prepare('UPDATE users SET avatar_url = ?, updated_at = datetime("now") WHERE id = ?').bind(profile.picture, linked.id),
          ]);
          const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(linked.id).first();
          return json({ ok: true, switched: true, guest_token: fresh.guest_token, username: fresh.username, provider });
        }

        // First login with this account: the name from Facebook/Google replaces "Guest";
        // a nickname the player typed before stays.
        const name = (!me.username || me.username === 'Guest') ? profile.publicName : me.username;
        await env.DB.prepare(
          `UPDATE users SET provider = ?, provider_uid = ?, display_name = ?, avatar_url = ?, username = ?,
                  updated_at = datetime("now") WHERE id = ?`
        ).bind(provider, profile.uid, profile.fullName, profile.picture, name, me.id).run();
        return json({ ok: true, switched: false, guest_token: me.guest_token, username: name, provider });
      }

      // --- v2 guest accounts (§5.3) ---
      // Mint a guest user with an opaque token. Guests play and appear on the
      // leaderboard but are prize-ineligible until they log in with Telegram.
      if (method === 'POST' && path === '/api/user/guest') {
        const id = uuid();
        const guestToken = uuid();
        const tg_id = `guest:${uuid()}`;
        const refSource = url.searchParams.get('ref') || null;
        await env.DB.prepare(
          `INSERT INTO users (id, tg_id, username, auth_source, guest_token, ref_source)
           VALUES (?, ?, ?, 'guest', ?, ?)`
        ).bind(id, tg_id, 'Guest', guestToken, refSource).run();
        const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
        return json({ ...user, guest_token: guestToken }, 201);
      }

      // Merge a guest account into a real Telegram account on first login.
      // Moves guest predictions onto the real account, sets merged_into tombstone.
      if (method === 'POST' && path === '/api/user/merge') {
        const auth = await resolveTgId(request, env);
        if (!auth || auth.authSource === 'guest') return json({ detail: 'Telegram auth required' }, 401);
        const body = await request.json();
        const guestToken = body.guest_token;
        if (!guestToken) return json({ detail: 'guest_token required' }, 400);

        const guest = await env.DB.prepare(
          'SELECT * FROM users WHERE guest_token = ? AND merged_into IS NULL'
        ).bind(guestToken).first();
        if (!guest) return json({ detail: 'Guest not found or already merged' }, 404);

        // Find or create the real user.
        let real = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(auth.tgId).first();
        if (!real) {
          const id = uuid();
          const refSource = guest.ref_source || null;
          await env.DB.prepare(
            `INSERT INTO users (id, tg_id, username, auth_source, ref_source) VALUES (?, ?, ?, ?, ?)`
          ).bind(id, auth.tgId, body.username || `User_${auth.tgId}`, auth.authSource, refSource).run();
          real = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
        }

        // Move predictions: skip conflicts (real account's bet wins).
        const { results: guestPreds } = await env.DB.prepare(
          'SELECT * FROM predictions WHERE user_id = ?'
        ).bind(guest.id).all();

        let moved = 0;
        for (const p of guestPreds) {
          const conflict = await env.DB.prepare(
            'SELECT id FROM predictions WHERE user_id = ? AND match_id = ?'
          ).bind(real.id, p.match_id).first();
          if (conflict) continue;
          await env.DB.prepare(
            'UPDATE predictions SET user_id = ? WHERE id = ?'
          ).bind(real.id, p.id).run();
          moved++;
        }

        // Release 2.1 card picks move too (the real account's pick wins a conflict),
        // and a prize the guest won (nickname player) moves with them: this is the claim.
        const cpMoved = await env.DB.prepare(
          `UPDATE challenge_predictions SET user_id = ?
           WHERE user_id = ? AND challenge_id NOT IN
             (SELECT challenge_id FROM challenge_predictions WHERE user_id = ?)`
        ).bind(real.id, guest.id, real.id).run();
        const prizesMoved = await env.DB.prepare(
          'UPDATE weekly_prizes SET user_id = ? WHERE user_id = ?'
        ).bind(real.id, guest.id).run();

        // League membership moves too, unless the real account is already in one.
        await env.DB.prepare(
          `UPDATE league_members SET user_id = ? WHERE user_id = ?
           AND NOT EXISTS (SELECT 1 FROM league_members WHERE user_id = ?)`
        ).bind(real.id, guest.id, real.id).run();
        await env.DB.prepare('DELETE FROM league_members WHERE user_id = ?').bind(guest.id).run();

        // Tombstone the guest row.
        await env.DB.prepare(
          'UPDATE users SET merged_into = ?, updated_at = datetime("now") WHERE id = ?'
        ).bind(real.id, guest.id).run();

        // Update prediction count on real user.
        if (moved > 0) {
          await env.DB.prepare(
            'UPDATE users SET predictions_count = predictions_count + ?, updated_at = datetime("now") WHERE id = ?'
          ).bind(moved, real.id).run();
        }

        // Champions / Hall of Fame show the picks under the Telegram account at once.
        const changes = (r) => (r.meta ? r.meta.changes : r.changes) || 0;
        if (changes(cpMoved) > 0 || changes(prizesMoved) > 0) {
          try { await rebuildMarts(env); } catch (e) { console.error('marts after merge failed', e); }
        }

        return json({
          ok: true, merged: moved, user: real,
          card_picks: changes(cpMoved), prizes: changes(prizesMoved),
        });
      }

      // A player picks a nickname (release 2.2: Telegram players too, e.g. "Gooner#1").
      // A browser guest with a nickname is ranked for the weekly Stars (see isPrizeEligible).
      // Typed nicknames are Latin only, so every table stays readable and nobody can copy a
      // name with look-alike letters; names that came from Telegram stay as they are.
      // POST /api/user/nickname {"nickname": "..."}
      if (method === 'POST' && path === '/api/user/nickname') {
        const auth = await resolveTgId(request, env);
        if (!auth) return json({ detail: 'Unauthorized' }, 401);
        const body = await request.json().catch(() => ({}));
        const nick = String(body.nickname || '').trim().replace(/\s+/g, ' ');
        if (!/^[A-Za-z0-9_.# -]{3,20}$/.test(nick) || !/[A-Za-z]/.test(nick)) {
          return json({ detail: 'Nickname: 3-20 Latin letters, digits, spaces and _ . - #' }, 400);
        }
        if (/^(guest|betty|admin|bettyscores)$/i.test(nick)) return json({ detail: 'Nickname taken' }, 409);
        const taken = await env.DB.prepare(
          'SELECT id FROM users WHERE lower(username) = lower(?) AND tg_id != ? AND merged_into IS NULL'
        ).bind(nick, auth.tgId).first();
        if (taken) return json({ detail: 'Nickname taken' }, 409);
        await env.DB.prepare(
          'UPDATE users SET username = ?, updated_at = datetime("now") WHERE tg_id = ?'
        ).bind(nick, auth.tgId).run();
        return json({ ok: true, nickname: nick });
      }

      if (method === 'GET' && path === '/api/user/me') {
        const token = await resolveTgIdStr(request, env);
        // No anonymous fallback. This used to return `SELECT * FROM users LIMIT 1`
        // — i.e. some arbitrary real user's record, wallet included — to any caller.
        if (!token) return json({ detail: 'Unauthorized' }, 401);
        const user = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(token).first();
        if (!user) return json({ detail: 'User not found' }, 404);
        return json(user);
      }

      if (method === 'GET' && path.match(/^\/api\/user\/[^/]+$/)) {
        const userId = path.split('/').pop();
        const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
        if (!user) return json({ detail: 'User not found' }, 404);
        return json(user);
      }

      // --- Matches ---
      if (method === 'GET' && path === '/api/matches/active') {
        const { results } = await env.DB.prepare(
          "SELECT * FROM matches WHERE status IN ('upcoming', 'live') ORDER BY date"
        ).all();
        return json(results);
      }

      if (method === 'GET' && path === '/api/matches') {
        const { results } = await env.DB.prepare('SELECT * FROM matches ORDER BY date').all();
        return json(results);
      }

      // --- v2 weeks: the app's fixture source (docs/RELEASE-2.0.md §5.1) ---
      if (method === 'GET' && (path === '/api/weeks/current' || path === '/api/weeks/next')) {
        return json(await getWeek(env, path.endsWith('next') ? 'next' : 'current'));
      }

      if (method === 'GET' && path.match(/^\/api\/matches\/[^/]+$/)) {
        const matchId = path.split('/').pop();
        const match = await env.DB.prepare('SELECT * FROM matches WHERE id = ?').bind(matchId).first();
        if (!match) return json({ detail: 'Match not found' }, 404);
        return json(match);
      }

      // --- Predictions ---
      if (method === 'POST' && path === '/api/predictions') {
        const body = await request.json();
        const { match_id, prediction_type, predicted_score } = body;

        const token = await resolveTgIdStr(request, env);
        if (!token) return json({ detail: 'Auth required' }, 401);

        let user = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(token).first();
        // Self-heal: if the Bearer is a valid Telegram id but registration never
        // landed (cold start / network blip during init), create the row here so
        // the prediction is never silently lost. Mirrors /api/user/register.
        if (!user && /^\d+$/.test(token)) {
          const id = uuid();
          await env.DB.prepare(
            'INSERT OR IGNORE INTO users (id, tg_id, username) VALUES (?, ?, ?)'
          ).bind(id, token, `User_${token}`).run();
          user = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(token).first();
        }
        if (!user) return json({ detail: 'User not found' }, 401);

        const match = await env.DB.prepare('SELECT * FROM matches WHERE id = ?').bind(match_id).first();
        if (!match) return json({ detail: 'Match not found' }, 404);
        if (match.status === 'finished') return json({ detail: 'Cannot predict on finished match' }, 400);

        // Kickoff lockout: reject if match has started (using UTC time field).
        // match.time may be ISO ("2026-06-12T01:00:00Z") or "YYYY-MM-DD HH:MM:SS";
        // normalize to a valid UTC instant before comparing.
        if (match.time) {
          let t = match.time.includes('T') ? match.time : match.time.replace(' ', 'T');
          if (!/[Zz]|[+-]\d{2}:?\d{2}$/.test(t)) t += 'Z';
          const kickoff = new Date(t);
          if (!isNaN(kickoff.getTime()) && new Date() >= kickoff) {
            return json({ detail: 'Betting closed — match has started' }, 403);
          }
        }

        const scoreJson = predicted_score ? JSON.stringify(predicted_score) : null;

        // Upsert: update if exists, insert if new
        const existing = await env.DB.prepare(
          'SELECT * FROM predictions WHERE user_id = ? AND match_id = ?'
        ).bind(user.id, match_id).first();

        if (existing) {
          await env.DB.prepare(
            'UPDATE predictions SET prediction_type = ?, predicted_score = ?, updated_at = datetime("now") WHERE id = ?'
          ).bind(prediction_type, scoreJson, existing.id).run();

          const updated = await env.DB.prepare('SELECT * FROM predictions WHERE id = ?').bind(existing.id).first();
          if (updated && updated.predicted_score) {
            try { updated.predicted_score = JSON.parse(updated.predicted_score); } catch {}
          }
          return json(updated, 200);
        }

        const id = uuid();
        await env.DB.prepare(
          'INSERT INTO predictions (id, user_id, match_id, prediction_type, predicted_score) VALUES (?, ?, ?, ?, ?)'
        ).bind(id, user.id, match_id, prediction_type, scoreJson).run();

        await env.DB.prepare(
          'UPDATE users SET predictions_count = predictions_count + 1, updated_at = datetime("now") WHERE id = ?'
        ).bind(user.id).run();

        const prediction = await env.DB.prepare('SELECT * FROM predictions WHERE id = ?').bind(id).first();
        if (prediction && prediction.predicted_score) {
          try { prediction.predicted_score = JSON.parse(prediction.predicted_score); } catch {}
        }
        return json(prediction, 201);
      }

      if (method === 'GET' && path === '/api/predictions/me') {
        const token = await resolveTgIdStr(request, env);
        // No anonymous LIMIT 1 fallback — that leaked an arbitrary user's
        // predictions to any caller (same bug as the old /api/user/me).
        if (!token) return json({ detail: 'Unauthorized' }, 401);
        const user = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(token).first();
        if (!user) return json({ detail: 'User not found' }, 401);

        const { results } = await env.DB.prepare(
          'SELECT * FROM predictions WHERE user_id = ? ORDER BY created_at DESC'
        ).bind(user.id).all();
        return json(parseScores(results));
      }

      if (method === 'GET' && path.match(/^\/api\/predictions\/user\/[^/]+$/)) {
        const userId = path.split('/').pop();
        const { results } = await env.DB.prepare(
          'SELECT * FROM predictions WHERE user_id = ? ORDER BY created_at DESC'
        ).bind(userId).all();
        return json(parseScores(results));
      }

      if (method === 'GET' && path.match(/^\/api\/predictions\/match\/[^/]+$/)) {
        const matchId = path.split('/').pop();
        const { results } = await env.DB.prepare(
          'SELECT * FROM predictions WHERE match_id = ?'
        ).bind(matchId).all();
        return json(parseScores(results));
      }

      // --- Leagues: a channel's own table (migration 0009) ---
      // POST /api/league/join {"league": "master"}  join with the link startapp=league_<id>
      // One league per player: joining another league while in one returns 409.
      if (method === 'POST' && path === '/api/league/join') {
        const token = await resolveTgIdStr(request, env);
        if (!token) return json({ detail: 'Unauthorized' }, 401);
        const user = await env.DB.prepare('SELECT id, username, auth_source FROM users WHERE tg_id = ?').bind(token).first();
        if (!user) return json({ detail: 'User not found' }, 404);
        // 31 Dec: a browser guest joins a league only with a name, so tables never show "Guest".
        if (user.auth_source === 'guest' && (!user.username || user.username === 'Guest')) {
          return json({ detail: 'Pick your name first', code: 'need_name' }, 400);
        }
        const body = await request.json().catch(() => ({}));
        const leagueId = String(body.league || '').trim().toLowerCase();
        if (!/^[a-z0-9_-]{2,32}$/.test(leagueId)) return json({ detail: 'Invalid league' }, 400);
        const league = await env.DB.prepare('SELECT * FROM leagues WHERE id = ?').bind(leagueId).first();
        if (!league) return json({ detail: 'League not found' }, 404);
        const current = await env.DB.prepare('SELECT league_id FROM league_members WHERE user_id = ?').bind(user.id).first();
        if (current && current.league_id !== leagueId) {
          return json({ detail: 'Already in another league', league_id: current.league_id }, 409);
        }
        if (!current) {
          await env.DB.prepare('INSERT OR IGNORE INTO league_members (user_id, league_id) VALUES (?, ?)')
            .bind(user.id, leagueId).run();
        }
        return json({ ok: true, league_id: leagueId, name: league.name, joined: !current });
      }

      // --- Leagues list (30 Nov): every player sees every league and its table; joining is by invitation ---
      // GET /api/leagues  every league with its size and the caller's status in it.
      if (method === 'GET' && path === '/api/leagues') {
        const me = await leagueCaller(request, env);
        if (!me) return json({ detail: 'Unauthorized' }, 401);
        const { results } = await env.DB.prepare(
          `SELECT l.*,
                  (SELECT COUNT(*) FROM league_members lm JOIN users u ON u.id = lm.user_id AND u.merged_into IS NULL AND NOT (u.auth_source = 'guest' AND (u.username IS NULL OR u.username = 'Guest'))
                    WHERE lm.league_id = l.id) AS members
           FROM leagues l ORDER BY l.created_at`
        ).all();
        const mine = await leagueMine(env, me.id);
        return json({
          my_league: mine.league_id,
          leagues: results.map((l) => ({
            id: l.id, name: l.name, season_start_week: l.season_start_week, members: l.members,
            my_status: leagueStatus(mine, l.id), is_admin: !!l.admin_user_id && l.admin_user_id === me.id,
          })),
        });
      }

      // GET /api/leagues/<id>  the league and its table, open to every player, plus the caller's status.
      const leagueDetail = path.match(/^\/api\/leagues\/([a-z0-9_-]{2,32})$/);
      if (method === 'GET' && leagueDetail) {
        const me = await leagueCaller(request, env);
        if (!me) return json({ detail: 'Unauthorized' }, 401);
        const league = await env.DB.prepare('SELECT * FROM leagues WHERE id = ?').bind(leagueDetail[1]).first();
        if (!league) return json({ detail: 'League not found' }, 404);
        const table = await leagueTable(env, league, me.id);
        const mine = await leagueMine(env, me.id);
        const admin = league.admin_user_id
          ? await env.DB.prepare('SELECT username FROM users WHERE id = ?').bind(league.admin_user_id).first()
          : null;
        return json({
          league: { id: league.id, name: league.name, season_start_week: league.season_start_week,
                    members: table.length, admin_name: admin ? admin.username : null },
          table,
          my_status: leagueStatus(mine, league.id),
          my_league: mine.league_id,
          is_admin: !!league.admin_user_id && league.admin_user_id === me.id,
        });
      }

      // GET /api/league/me  the player's league and its season table (all members ranked).
      if (method === 'GET' && path === '/api/league/me') {
        const token = await resolveTgIdStr(request, env);
        if (!token) return json({ detail: 'Unauthorized' }, 401);
        const user = await env.DB.prepare('SELECT id FROM users WHERE tg_id = ?').bind(token).first();
        if (!user) return json({ detail: 'User not found' }, 404);
        const league = await env.DB.prepare(
          `SELECT l.* FROM league_members lm JOIN leagues l ON l.id = lm.league_id WHERE lm.user_id = ?`
        ).bind(user.id).first();
        if (!league) return json({ league: null, table: [] });
        // Season totals from the weekly marts; members with no scored week yet show zeros.
        // Ties: more exact scores, then more correct results, then who joined first.
        const { results } = await env.DB.prepare(
          `SELECT lm.user_id, u.username, u.fav_team, u.is_premium, lm.joined_at,
                  (SELECT COUNT(DISTINCT c.week_id) FROM challenge_predictions cp JOIN challenges c ON c.id = cp.challenge_id
                    WHERE cp.user_id = lm.user_id AND c.week_id >= l_start.w) AS weeks_played,
                  COALESCE(SUM(gc.total_points), 0) AS points,
                  COALESCE(SUM(gc.correct_outcomes), 0) AS correct_results,
                  COALESCE(SUM(gc.correct_scores), 0) AS exact_scores
           FROM league_members lm
           JOIN users u ON u.id = lm.user_id AND u.merged_into IS NULL AND NOT (u.auth_source = 'guest' AND (u.username IS NULL OR u.username = 'Guest'))
           CROSS JOIN (SELECT ? AS w) l_start
           LEFT JOIN gold_champions gc ON gc.user_id = lm.user_id AND gc.week_id >= l_start.w
           WHERE lm.league_id = ?
           GROUP BY lm.user_id
           ORDER BY points DESC, exact_scores DESC, correct_results DESC, lm.joined_at ASC`
        ).bind(league.season_start_week, league.id).all();
        return json({
          league: { id: league.id, name: league.name, season_start_week: league.season_start_week,
                    members: results.length },
          table: results.map((r, i) => ({
            rank: i + 1, user_id: r.user_id, username: r.username, fav_team: r.fav_team || null,
            is_premium: r.is_premium === 1, weeks_played: r.weeks_played, points: r.points,
            correct_results: r.correct_results, exact_scores: r.exact_scores,
            is_me: r.user_id === user.id,
          })),
        });
      }

      // --- Leaderboard (all-time, served from gold_leaderboard mart) ---
      if (method === 'GET' && (path === '/api/leaderboard' || path === '/api/leaderboard/overall')) {
        const { results } = await env.DB.prepare(
          `SELECT gl.*, COALESCE(u.username, gl.username) AS username, COALESCE(wp.total_stars, 0) AS stars_earned,
                  COALESCE(u.is_premium, gl.is_premium) AS is_premium,
                  COALESCE(u.fav_team, gl.fav_team) AS fav_team, lg.name AS league_name
           FROM gold_leaderboard gl
           LEFT JOIN users u ON u.id = gl.user_id
           LEFT JOIN league_members lm ON lm.user_id = gl.user_id
           LEFT JOIN leagues lg ON lg.id = lm.league_id
           LEFT JOIN (SELECT user_id, SUM(stars) AS total_stars FROM weekly_prizes GROUP BY user_id) wp
             ON gl.user_id = wp.user_id
           ORDER BY COALESCE(wp.total_stars, 0) DESC, gl.total_points DESC, gl.username ASC`
        ).all();
        const leaderboard = results.map((l, i) => ({
          rank: i + 1,
          user_id: l.user_id,
          username: l.username,
          points: l.total_points,
          correct_predictions: l.correct_outcomes,
          correct_scores: l.correct_scores,
          weeks_won: l.weeks_won,
          weeks_played: l.weeks_played,
          stars_earned: l.stars_earned,
          grams: l.weeks_won,
          is_premium: l.is_premium === 1,
          fav_team: l.fav_team || null,
          league_name: l.league_name || null,
        }));
        return json(leaderboard);
      }

      // --- Champions (official weekly results, served from gold_champions mart) ---
      // GET /api/champions          → latest week's results
      // GET /api/champions?week=... → a specific week_id (e.g. 2026_24)
      if (method === 'GET' && path === '/api/champions') {
        const weekParam = url.searchParams.get('week');
        // ?live=1: this week's table while it is played (scored nightly at 00:00 Belgrade).
        const live = url.searchParams.get('live') === '1';
        let week = live ? weekBounds(new Date()).week_id : weekParam;
        let liveInfo = null;
        if (live) {
          liveInfo = await env.DB.prepare(
            `SELECT COUNT(*) AS total, SUM(correct_answer IS NOT NULL) AS scored, MAX(resolved_at) AS updated_at
             FROM challenges WHERE week_id = ?`
          ).bind(week).first();
        }
        if (!week) {
          // Latest finished week: skip weeks that still have unresolved challenges.
          const row = await env.DB.prepare(
            `SELECT MAX(week_id) w FROM gold_champions
             WHERE week_id NOT IN (SELECT week_id FROM challenges WHERE correct_answer IS NULL)`
          ).first();
          week = row ? row.w : null;
        }
        if (!week) return json({ week_id: null, results: [] });
        const { results } = await env.DB.prepare(
          `SELECT gc.*, COALESCE(u.username, gc.username) AS username, u.fav_team AS fav_team, lg.name AS league_name FROM gold_champions gc
           LEFT JOIN users u ON u.id = gc.user_id
           LEFT JOIN league_members lm ON lm.user_id = gc.user_id
           LEFT JOIN leagues lg ON lg.id = lm.league_id
           WHERE gc.week_id = ? ORDER BY gc.rank IS NULL, gc.rank`
        ).bind(week).all();
        // Stars = prizes actually awarded for this week, not a guess from rank.
        const { results: prizes } = await env.DB.prepare(
          'SELECT user_id, SUM(stars) stars FROM weekly_prizes WHERE week_id = ? GROUP BY user_id'
        ).bind(week).all();
        const starsByUser = Object.fromEntries(prizes.map(p => [p.user_id, p.stars]));
        return json({
          week_id: week,
          ...(live ? { live: true, scored: (liveInfo && liveInfo.scored) || 0, total: (liveInfo && liveInfo.total) || 0, updated_at: (liveInfo && liveInfo.updated_at) || null } : {}),
          results: results.map(c => ({
            rank: c.rank, user_id: c.user_id, username: c.username, week_id: c.week_id,
            points: c.total_points, correct_predictions: c.correct_outcomes,
            correct_scores: c.correct_scores, matches_predicted: c.matches_predicted,
            stars_earned: starsByUser[c.user_id] || 0, ton_earned: 0,
            league_name: c.league_name || null, fav_team: c.fav_team || null,
          })),
        });
      }

      // --- Rewards ---
      if (method === 'GET' && path.match(/^\/api\/rewards\/[^/]+$/)) {
        const userId = path.split('/').pop();
        const { results: rewards } = await env.DB.prepare(
          'SELECT * FROM rewards WHERE user_id = ?'
        ).bind(userId).all();

        let totalPoints = 0, claimedTon = 0, pendingTon = 0;
        for (const r of rewards) {
          totalPoints += r.points || 0;
          if (r.status === 'claimed') claimedTon += r.ton_amount || 0;
          else pendingTon += r.ton_amount || 0;
        }

        return json({ user_id: userId, total_points: totalPoints, claimed_ton: claimedTon, pending_ton: pendingTon, rewards });
      }

      if (method === 'POST' && path === '/api/rewards/claim') {
        const token = await resolveTgIdStr(request, env);
        // No anonymous LIMIT 1 fallback — this claims (mutates) rewards, so it
        // must act only on the authenticated user.
        if (!token) return json({ detail: 'Unauthorized' }, 401);
        const user = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(token).first();
        if (!user) return json({ detail: 'User not found' }, 401);

        const { results: pending } = await env.DB.prepare(
          "SELECT * FROM rewards WHERE user_id = ? AND status = 'pending'"
        ).bind(user.id).all();

        let totalTon = 0;
        for (const r of pending) {
          totalTon += r.ton_amount || 0;
          await env.DB.prepare(
            "UPDATE rewards SET status = 'claimed', claimed_at = datetime('now') WHERE id = ?"
          ).bind(r.id).run();
        }

        return json({ message: `Claimed ${pending.length} rewards`, total_ton: totalTon });
      }

      // --- Admin: manual trigger of the weekly Users sync ---
      // Call: curl -X POST https://<worker>/api/admin/sync-users \
      //        -H "Authorization: Bearer $ADMIN_TOKEN"
      if (method === 'POST' && path === '/api/admin/sync-users') {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const result = await syncUsersToSheet(env);
        return json(result);
      }

      // --- Admin: Leagues, League Members, Payment Log, Avatar Purchases tabs (?dry=1: rows only) ---
      if (method === 'POST' && path === '/api/admin/sync-leagues-payments') {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        return json(await syncLeaguesPaymentsToSheet(env, { dryRun: url.searchParams.get('dry') === '1' }));
      }

      // --- Admin: mirror predictions D1 → "Bets" tab ---
      if (method === 'POST' && path === '/api/admin/sync-bets') {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        return json(await syncBetsToSheet(env));
      }

      // --- Admin: rebuild silver + gold marts from bronze ---
      // Call: curl -X POST https://<worker>/api/admin/rebuild -H "Authorization: Bearer $ADMIN_TOKEN"
      if (method === 'POST' && path === '/api/admin/rebuild') {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        return json(await rebuildMarts(env));
      }

      // --- Admin: results — ingest from FIFA to bronze, reconcile to matches ---
      // ?apply=1 writes result changes (else dry). After apply, rebuild marts.
      if (method === 'POST' && (path === '/api/admin/results' || path === '/api/admin/espn')) {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const apply = url.searchParams.get('apply') === '1';
        const ingest = await ingestFifaResults(env);
        const reconcile = await reconcileResults(env, { apply });
        const rebuild = apply && reconcile.changed ? await rebuildMarts(env) : null;
        return json({ ingest, reconcile, rebuild });
      }

      // --- Admin: mirror gold marts → sheet (Champions + Leaderboard tabs) ---
      if (method === 'POST' && path === '/api/admin/export-marts') {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        return json(await exportMartsToSheet(env));
      }

      // --- Admin: sync manual adjustments from sheet → bronze, then rebuild ---
      // ?dry=1 parses + returns without writing. Bearer ADMIN_TOKEN.
      if (method === 'POST' && path === '/api/admin/sync-adjustments') {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const dryRun = url.searchParams.get('dry') === '1';
        const sync = await syncAdjustmentsFromSheet(env, { dryRun });
        if (dryRun) return json(sync);
        const rebuild = await rebuildMarts(env);
        return json({ sync, rebuild });
      }

      // --- Admin: v2 fixture pipeline (docs/RELEASE-2.0.md §5.1) ---
      // Pull leagues → bronze_fixtures, then rewrite the Candidates tab.
      //   ?days=N     how far ahead to pull (default 21)
      //   ?week=ID    which week the Candidates tab is filled for (default: next)
      //   ?sheet=0    skip the sheet write (bronze only)
      if (method === 'POST' && path === '/api/admin/ingest-fixtures') {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const days = Number(url.searchParams.get('days')) || 21;
        const ingest = await ingestFixtures(env, { days });
        const candidates = url.searchParams.get('sheet') === '0'
          ? null
          : await refreshCandidatesTab(env, { weekId: url.searchParams.get('week') || undefined });
        return json({ ingest, candidates });
      }

      // Delete sheet tabs by name.
      //   POST body: { tabs: ["Quiz", "Adjustments", ...] }
      if (method === 'POST' && path === '/api/admin/delete-tabs') {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const { tabs } = await request.json();
        if (!tabs?.length) return json({ detail: 'No tabs' }, 400);
        const sa = JSON.parse(env.GOOGLE_SA_JSON);
        const gToken = await getGoogleAccessToken(sa);
        const sid = env.SHEETS_SPREADSHEET_ID;
        const meta = await sheetsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${sid}?fields=sheets.properties`, gToken, 'GET');
        const deleted = [];
        for (const name of tabs) {
          const sheet = meta.sheets.find(s => s.properties.title === name);
          if (!sheet) continue;
          await sheetsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${sid}:batchUpdate`, gToken, 'POST',
            { requests: [{ deleteSheet: { sheetId: sheet.properties.sheetId } }] });
          deleted.push(name);
        }
        return json({ ok: true, deleted });
      }

      // Write picks to the Fixtures sheet tab (so admin can monitor in Sheets).
      //   POST body: { picks: [{ week_id, source_id, league, kickoff_utc, home_team, away_team }, ...] }
      if (method === 'POST' && path === '/api/admin/write-fixtures') {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const { picks } = await request.json();
        if (!picks?.length) return json({ detail: 'No picks' }, 400);
        const sa = JSON.parse(env.GOOGLE_SA_JSON);
        const gToken = await getGoogleAccessToken(sa);
        const sid = env.SHEETS_SPREADSHEET_ID;
        await ensureSheetTab(sid, gToken, 'Fixtures', CANDIDATES_HEADER);
        await sheetsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${sid}/values/Fixtures!A:Z:clear`, gToken, 'POST', {});
        const rows = [CANDIDATES_HEADER, ...picks.map(p => [p.week_id, p.source_id, p.league, p.kickoff_utc, p.home_team, p.away_team])];
        await sheetsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${sid}/values/Fixtures!A1?valueInputOption=RAW`, gToken, 'PUT',
          { range: 'Fixtures!A1', majorDimension: 'ROWS', values: rows });
        return json({ ok: true, written: picks.length });
      }

      // Publish the curated Fixtures tab into `matches`.
      //   ?dry=1      validate + return the proposed week without writing
      //   ?week=ID    override the target week (default: the sheet's own Week ID)
      // Returns 422 when a guard refuses — the previous week stays live.
      if (method === 'POST' && path === '/api/admin/publish-week') {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const result = await publishWeekFromSheet(env, {
          weekId: url.searchParams.get('week') || undefined,
          dryRun: url.searchParams.get('dry') === '1',
        });
        return json(result, result.ok ? 200 : 422);
      }

      // --- Admin: manually close a week and award prizes ---
      if (method === 'POST' && path === '/api/admin/close-week') {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const weekId = url.searchParams.get('week') || weekBounds(new Date()).week_id;
        return json(await closeWeek(env, weekId));
      }

      // --- Admin: mark a weekly prize as paid ---
      // POST /api/admin/prizes/:week/paid?rank=1
      if (method === 'POST' && path.match(/^\/api\/admin\/prizes\/[^/]+\/paid$/)) {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const parts = path.split('/');
        const prizeWeek = parts[4];
        const rank = Number(url.searchParams.get('rank'));
        if (!rank) return json({ detail: 'rank query param required' }, 400);
        const result = await env.DB.prepare(
          "UPDATE weekly_prizes SET status = 'paid', paid_at = datetime('now') WHERE week_id = ? AND rank = ?"
        ).bind(prizeWeek, rank).run();
        return json({ ok: true, week_id: prizeWeek, rank, changed: result.meta ? result.meta.changes : result.changes });
      }

      // --- Admin: send one message from the bot to one player (prize notices) ---
      // POST /api/admin/notify  {"tg_id": "123", "text": "...", "button": "Open Betty", "photo": "https://..."}
      // "button" is optional: adds one button under the message that opens the Mini App.
      // "photo" is optional: sends the picture with the text as its caption (max 1024 chars).
      // tg_id may also be "@channelname" when the bot is an admin of that channel.
      if (method === 'POST' && path === '/api/admin/notify') {
        const token = getToken(request);
        if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const body = await request.json().catch(() => ({}));
        const tgId = String(body.tg_id || '');
        const text = String(body.text || '');
        const button = String(body.button || '').slice(0, 40);
        const photo = String(body.photo || '');
        const isChannel = /^@[A-Za-z0-9_]{5,32}$/.test(tgId);
        if (!(isChannel || /^\d{5,15}$/.test(tgId)) || !text || text.length > (photo ? 1024 : 2000)) {
          return json({ detail: 'tg_id (digits or @channel) and text (1-2000 chars, 1024 with photo) required' }, 400);
        }
        if (photo && !photo.startsWith('https://')) return json({ detail: 'photo must be an https URL' }, 400);
        // Optional app_url (private chats only): open a test copy of the app, e.g. a pages.dev preview.
        const appUrl = String(body.app_url || '');
        if (appUrl && !/^https:\/\/([a-z0-9-]+\.)*(betty-scores-app\.pages\.dev|bettyscores\.com)(\/|$)/.test(appUrl)) {
          return json({ detail: 'app_url must be a betty-scores-app.pages.dev or bettyscores.com address' }, 400);
        }
        const msg = photo ? { chat_id: tgId, photo, caption: text } : { chat_id: tgId, text };
        if (button) {
          // web_app buttons only work in private chats; a channel gets a plain link to the Mini App.
          msg.reply_markup = {
            inline_keyboard: [[isChannel
              ? { text: button, url: 'https://t.me/bettyscores_bot/app' }
              : { text: button, web_app: { url: appUrl || 'https://app.bettyscores.com' } }]],
          };
        }
        const tg = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${photo ? 'sendPhoto' : 'sendMessage'}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(msg),
        });
        const res = await tg.json().catch(() => ({}));
        return res.ok
          ? json({ ok: true, tg_id: tgId, message_id: res.result.message_id })
          : json({ ok: false, tg_id: tgId, telegram: res.description || `HTTP ${tg.status}` }, 502);
      }

      // --- Public: get prizes for a week ---
      if (method === 'GET' && path === '/api/prizes') {
        const weekId = url.searchParams.get('week');
        const q = weekId
          ? env.DB.prepare('SELECT * FROM weekly_prizes WHERE week_id = ? ORDER BY rank').bind(weekId)
          : env.DB.prepare('SELECT * FROM weekly_prizes ORDER BY stars DESC, week_id DESC, rank');
        const { results } = await q.all();
        return json(results);
      }

      // --- Telegram ---
      if (method === 'POST' && path === '/api/telegram/web-app-data') {
        const body = await request.json();
        if (!body.init_data) return json({ detail: 'init_data required' }, 400);
        return json({ success: true, message: 'Data received' });
      }

      if (method === 'GET' && path === '/api/telegram/bot-info') {
        return json({ mini_app_url: 'https://betty-tg-app.netlify.app', status: 'active' });
      }

      // POST /api/user/fav-team — Premium-only. Sets users.fav_team to a valid
      // 3-letter team code. The team code must be in the allowed WC participants list.
      if (method === 'POST' && path === '/api/user/fav-team') {
        const token = await resolveTgIdStr(request, env);
        if (!token) return json({ detail: 'Unauthorized' }, 401);
        const user = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(token).first();
        if (!user) return json({ detail: 'User not found' }, 401);
        // Avatars cost 50 Stars (owner, 27 Nov): only players who paid may pick one.
        if (user.is_premium !== 1) return json({ detail: 'Premium required' }, 403);
        const body = await request.json();
        const code = (body && body.team_code) ? String(body.team_code).toUpperCase() : '';
        if (!ALLOWED_TEAMS.has(code)) return json({ detail: 'Invalid team_code' }, 400);
        await env.DB.prepare(
          'UPDATE users SET fav_team = ?, updated_at = datetime("now") WHERE id = ?'
        ).bind(code, user.id).run();
        return json({ ok: true, fav_team: code });
      }

      // --- Payments (Telegram Stars) ---
      // POST /api/payments/create-stars-invoice → returns { invoice_url }
      // Auth: same tg_id Bearer token as other user endpoints.
      if (method === 'POST' && path === '/api/payments/create-stars-invoice') {
        const token = await resolveTgIdStr(request, env);
        if (!token) return json({ detail: 'Unauthorized' }, 401);
        const user = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(token).first();
        if (!user) return json({ detail: 'User not found' }, 401);
        if (user.is_premium === 1) return json({ detail: 'Already premium' }, 409);
        if (!env.BOT_TOKEN) return json({ detail: 'Payments not configured' }, 503);

        // Pick first, pay after (22 Dec): the app sends the crest the player chose. It rides in
        // the payload, so the webhook sets it on payment and payment_log shows what was wanted.
        const reqBody = await request.json().catch(() => ({}));
        const wanted = reqBody && reqBody.team_code ? String(reqBody.team_code).toUpperCase() : '';
        const pick = ALLOWED_TEAMS.has(wanted) ? AVATARS.find(a => a.code === wanted) : null;
        const payload = `premium_${user.tg_id}_${Date.now()}${pick ? '_' + pick.code : ''}`;
        const invoice = {
          title: pick ? `Betty avatar: ${pick.name}`.slice(0, 32) : 'Betty avatar',
          description: pick
            ? `${pick.name} next to your name in Betty Scores: the Hall of Fame, leaderboards and your leagues. One-time purchase, yours for good.`
            : 'Your nation or club crest next to your name in Betty Scores. One-time purchase, yours for good.',
          payload,
          currency: 'XTR',
          prices: [{ label: 'Avatar', amount: 50 }],
        };
        // Telegram shows a picture in the payment window; it takes JPG/PNG only (not the SVG flags).
        if (pick && /\.(png|jpe?g)$/i.test(pick.src)) {
          invoice.photo_url = `https://app.bettyscores.com${pick.src}`;
          invoice.photo_width = 512;
          invoice.photo_height = 512;
        }
        const tgRes = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/createInvoiceLink`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(invoice),
        });
        const tgJson = await tgRes.json();
        if (!tgJson.ok) return json({ detail: 'Failed to create invoice', tg: tgJson.description }, 502);
        await logPayment(env, user.id, user.tg_id, payload, 'opened', 50);
        return json({ invoice_url: tgJson.result, payload });
      }

      // POST /api/payments/status {"payload": "...", "status": "cancelled" | "failed" | "paid"}
      // The app reports how the payment window closed (Telegram tells only the app about a cancel).
      if (method === 'POST' && path === '/api/payments/status') {
        const token = await resolveTgIdStr(request, env);
        if (!token) return json({ detail: 'Unauthorized' }, 401);
        const user = await env.DB.prepare('SELECT id, tg_id FROM users WHERE tg_id = ?').bind(token).first();
        if (!user) return json({ detail: 'User not found' }, 404);
        const body = await request.json().catch(() => ({}));
        const payload = String(body.payload || '');
        const status = String(body.status || '');
        if (!['cancelled', 'failed', 'paid', 'pending'].includes(status)) return json({ detail: 'Invalid status' }, 400);
        // only the player's own invoices: the payload carries their tg_id
        if (!payload.startsWith(`premium_${user.tg_id}_`)) return json({ detail: 'Invalid payload' }, 400);
        await logPayment(env, user.id, user.tg_id, payload, `app_${status}`, null);
        return json({ ok: true });
      }

      // POST /tg/webhook → Telegram bot update handler.
      // Validates X-Telegram-Bot-Api-Secret-Token header matches env.WEBHOOK_SECRET.
      // Handles: pre_checkout_query (auto-approve), successful_payment (mark premium).
      if (method === 'POST' && path === '/tg/webhook') {
        const secret = request.headers.get('X-Telegram-Bot-Api-Secret-Token');
        if (!env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) {
          return json({ detail: 'Forbidden' }, 403);
        }
        const update = await request.json();

        // /start command → welcome message with button to open the mini app.
        if (update.message && update.message.text && update.message.text.startsWith('/start')) {
          const chatId = update.message.chat.id;
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: 'Welcome to Betty Scores!\n\nPredict exact scores for 10 top football matches every week and compete for Stars prizes.\n\nTap the button below to start playing.',
              reply_markup: {
                inline_keyboard: [[
                  { text: 'Open Betty Scores', web_app: { url: 'https://app.bettyscores.com' } }
                ]]
              }
            }),
          });
          return json({ ok: true });
        }

        if (update.pre_checkout_query) {
          const q = update.pre_checkout_query;
          await logPayment(env, null, String(q.from && q.from.id), q.invoice_payload, 'checkout', q.total_amount);
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/answerPreCheckoutQuery`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pre_checkout_query_id: q.id, ok: true }),
          });
          return json({ ok: true });
        }

        const sp = update.message && update.message.successful_payment;
        if (sp && sp.currency === 'XTR') {
          const tgId = String(update.message.from.id);
          const user = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(tgId).first();
          if (user) {
            // The crest chosen before paying is the last part of the payload (pick first, pay after).
            // premium_<tg_id>_<ms>_<code>; codes can hold '_' themselves (EPL_ARS).
            const code = String(sp.invoice_payload || '').split('_').slice(3).join('_');
            const picked = ALLOWED_TEAMS.has(code) ? code : null;
            await env.DB.prepare(
              'UPDATE users SET is_premium = 1, fav_team = COALESCE(?, fav_team), updated_at = datetime("now") WHERE id = ?'
            ).bind(picked, user.id).run();
            await env.DB.prepare(
              `INSERT OR IGNORE INTO premium_purchases
                 (user_id, tg_id, stars_amount, telegram_payment_charge_id, invoice_payload)
               VALUES (?, ?, ?, ?, ?)`
            ).bind(user.id, tgId, sp.total_amount, sp.telegram_payment_charge_id, sp.invoice_payload).run();
          }
          await logPayment(env, user ? user.id : null, tgId, sp.invoice_payload, 'paid', sp.total_amount);
          return json({ ok: true });
        }

        return json({ ok: true });
      }

      // --- v2.1 Challenges (RELEASE-2.1.md §1) ---

      // GET /api/challenges/current — this week's challenges + caller's predictions.
      if (method === 'GET' && path === '/api/challenges/current') {
        const bounds = await servingWeek(env);
        const { results: challenges } = await env.DB.prepare(
          'SELECT * FROM challenges WHERE week_id = ? ORDER BY created_at'
        ).bind(bounds.week_id).all();

        // Attach the caller's predictions if authenticated.
        let myPredictions = {};
        const token = await resolveTgIdStr(request, env).catch(() => null);
        if (token) {
          const user = await env.DB.prepare('SELECT id FROM users WHERE tg_id = ?').bind(token).first();
          if (user) {
            const { results: preds } = await env.DB.prepare(
              'SELECT challenge_id, answer, points_earned FROM challenge_predictions WHERE user_id = ?'
            ).bind(user.id).all();
            for (const p of preds) myPredictions[p.challenge_id] = p;
          }
        }

        // Enrich challenges with match data (crests, team names) when linked.
        const matchIds = challenges.map(c => c.match_id).filter(Boolean);
        const matchMap = {};
        if (matchIds.length) {
          const { results: ms } = await env.DB.prepare(
            `SELECT id, home_team, away_team, crest_home, crest_away, code_home, code_away, league, time, match_date_utc
             FROM matches WHERE id IN (${matchIds.map(() => '?').join(',')})`
          ).bind(...matchIds).all();
          for (const m of ms) matchMap[m.id] = m;
        }

        // Each challenge locks at its own kickoff (challenge.kickoff_utc, else
        // the linked match). Cards are ordered by kickoff so locked ones sit
        // first and the client can default to the first open card.
        const nowMs = Date.now();
        // Release 2.2: the 90-minute score, 120 minutes after kickoff (official result first).
        if (ctx && challenges.some(c => liveDue(c, nowMs))) ctx.waitUntil(refreshLiveResults(env).catch(e => console.error('live results failed', e)));
        const liveMap = {};
        if (challenges.length) {
          const { results: lv } = await env.DB.prepare(
            `SELECT * FROM challenge_live WHERE challenge_id IN (${challenges.map(() => '?').join(',')})`
          ).bind(...challenges.map(c => c.id)).all().catch(() => ({ results: [] }));
          for (const r of lv) liveMap[r.challenge_id] = r;
        }
        const competitions = await Promise.all(challenges.map(c => espnCompetition(c.source_id)));
        const enriched = challenges.map((c, i) => {
          const m = c.match_id ? matchMap[c.match_id] : null;
          const kickoff = challengeKickoff(c, m);
          const home = c.home_team || (m && m.home_team) || null;
          const away = c.away_team || (m && m.away_team) || null;
          const live = liveMap[c.id];
          const shown = kickoff && nowMs >= kickoff.getTime() + LIVE_AFTER_MS;
          const resultScore = c.correct_answer || (shown && live && live.final ? live.score : null);
          const mine = myPredictions[c.id] || null;
          return {
            ...c,
            options: JSON.parse(c.options),
            my_prediction: mine,
            competition: competitions[i],
            result: resultScore ? {
              score: resultScore, official: !!c.correct_answer,
              my_points: mine ? (c.correct_answer ? (mine.points_earned || 0) : pointsFor(c, mine.answer, resultScore)) : null,
            } : null,
            kickoff_utc: kickoff ? kickoff.toISOString() : null,
            locked: !!kickoff && nowMs >= kickoff.getTime(),
            fixture: home && away ? `${home} vs ${away}` : null,
            match: m ? {
              home_team: m.home_team, away_team: m.away_team,
              crest_home: m.crest_home, crest_away: m.crest_away,
              code_home: m.code_home, code_away: m.code_away,
              league: m.league,
            } : null,
          };
        });
        enriched.sort((a, b) => {
          const ka = a.kickoff_utc || '9999', kb = b.kickoff_utc || '9999';
          return ka === kb ? String(a.created_at).localeCompare(String(b.created_at)) : ka.localeCompare(kb);
        });

        return json({
          week_id: bounds.week_id,
          starts_at: bounds.starts_at,
          ends_at: bounds.ends_at,
          server_time: new Date(nowMs).toISOString(),
          challenges: enriched,
        });
      }

      // POST /api/challenges/:id/predict — submit or update an answer.
      // Body: { answer: "Yes" | "Over" | "Home" | "2:1" | ... }
      if (method === 'POST' && path.match(/^\/api\/challenges\/[^/]+\/predict$/)) {
        const challengeId = path.split('/')[3];
        const token = await resolveTgIdStr(request, env);
        if (!token) return json({ detail: 'Unauthorized' }, 401);
        const user = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(token).first();
        if (!user) return json({ detail: 'User not found' }, 401);

        const challenge = await env.DB.prepare('SELECT * FROM challenges WHERE id = ?').bind(challengeId).first();
        if (!challenge) return json({ detail: 'Challenge not found' }, 404);
        if (challenge.correct_answer) return json({ detail: 'Challenge already resolved' }, 400);

        // Lockout at kickoff: the challenge's own kickoff_utc wins; a linked
        // match is the fallback for rows published before migration 0008.
        const lockMatch = challenge.match_id
          ? await env.DB.prepare('SELECT time, match_date_utc FROM matches WHERE id = ?').bind(challenge.match_id).first()
          : null;
        const kickoff = challengeKickoff(challenge, lockMatch);
        if (kickoff && Date.now() >= kickoff.getTime()) {
          return json({ detail: 'Betting closed — match has started', locked: true }, 403);
        }

        const body = await request.json();
        const answer = body.answer;
        if (!answer) return json({ detail: 'answer required' }, 400);

        // Validate answer against allowed options (for non-exact-score types).
        const options = JSON.parse(challenge.options);
        if (options[0] !== 'reels' && !options.includes(answer)) {
          return json({ detail: `answer must be one of: ${options.join(', ')}` }, 400);
        }

        // Upsert.
        const existing = await env.DB.prepare(
          'SELECT id FROM challenge_predictions WHERE user_id = ? AND challenge_id = ?'
        ).bind(user.id, challengeId).first();

        if (existing) {
          await env.DB.prepare(
            'UPDATE challenge_predictions SET answer = ?, created_at = datetime("now") WHERE id = ?'
          ).bind(answer, existing.id).run();
        } else {
          await env.DB.prepare(
            'INSERT INTO challenge_predictions (id, user_id, challenge_id, answer) VALUES (?, ?, ?, ?)'
          ).bind(uuid(), user.id, challengeId, answer).run();
        }

        return json({ ok: true, challenge_id: challengeId, answer });
      }

      // --- Admin: publish challenges from the Release2.1 sheet tab → D1 ---
      // GET  /api/admin/sheet/release21          → all rows of the Release2.1 tab (with row numbers)
      // POST /api/admin/sheet/release21 {"rows": [[Week_start, #, Fixture, Challenge, Points,
      //      Picture_name, Kickoff UTC, Source ID], ...]}  → appends rows after the last one.
      // Only this tab is reachable, so the routes can't touch Users/Bets/Prizes mirrors.
      if (path === '/api/admin/sheet/release21' && (method === 'GET' || method === 'POST')) {
        const adminToken = getToken(request);
        if (!env.ADMIN_TOKEN || adminToken !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const sa = JSON.parse(env.GOOGLE_SA_JSON);
        const gToken = await getGoogleAccessToken(sa);
        const sid = env.SHEETS_SPREADSHEET_ID;
        if (method === 'GET') {
          const res = await sheetsFetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${sid}/values/${encodeURIComponent(RELEASE21_TAB + '!A1:H')}`, gToken, 'GET');
          return json({ rows: (res.values || []).map((r, i) => [i + 1, ...r]) });
        }
        const body = await request.json().catch(() => ({}));
        const rows = Array.isArray(body.rows) ? body.rows : [];
        const ok = rows.length > 0 && rows.length <= 12 && rows.every((r) =>
          Array.isArray(r) && r.length === RELEASE21_HEADER.length &&
          /^(\d{4}_\d{2}|\d{4}-\d{2}-\d{2})$/.test(String(r[0])) && /^\d{6,12}$/.test(String(r[7])));
        if (!ok) return json({ detail: 'rows: 1-12 rows of 8 cells, Week_start like 2026-11-09 or 2026_46, Source ID digits' }, 400);
        const res = await sheetsFetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${sid}/values/${encodeURIComponent(RELEASE21_TAB + '!A:H')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
          // # and Points as numbers (like the hand-typed rows); the rest as text.
          gToken, 'POST', { values: rows.map((r) => r.map((c, i) => (i === 1 || i === 4 ? Number(c) : String(c)))) });
        return json({ ok: true, updated_range: res.updates && res.updates.updatedRange, rows: rows.length });
      }

      // POST /api/admin/publish-challenges?dry=1&week=2026_37
      //   force=1  replace a week that already has predictions (deletes them)
      if (method === 'POST' && path === '/api/admin/publish-challenges') {
        const adminToken = getToken(request);
        if (!env.ADMIN_TOKEN || adminToken !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const result = await publishChallengesFromSheet(env, {
          weekId: url.searchParams.get('week') || undefined,
          dryRun: url.searchParams.get('dry') === '1',
          force: url.searchParams.get('force') === '1',
        });
        return json(result, result.ok ? 200 : 422);
      }

      // --- Admin: resolve challenges — set correct answers and award points ---
      // POST /api/admin/resolve-challenges?week=2026_37
      // Body: { answers: { "<challenge_id>": "Yes", ... } }
      if (method === 'POST' && path === '/api/admin/resolve-challenges') {
        const adminToken = getToken(request);
        if (!env.ADMIN_TOKEN || adminToken !== env.ADMIN_TOKEN) {
          return json({ detail: 'Unauthorized' }, 401);
        }
        const body = await request.json();
        const answers = body.answers;
        if (!answers || typeof answers !== 'object') return json({ detail: 'answers object required' }, 400);

        const { resolved, scored } = await resolveAnswers(env, answers);

        // Results in → count the Stars right away: once every card of the week
        // has its answer and the last match is over, close the week now.
        let close = null;
        const weekId = url.searchParams.get('week');
        if (weekId) {
          const st = await env.DB.prepare(
            `SELECT COUNT(*) AS n, SUM(correct_answer IS NULL) AS open, MAX(kickoff_utc) AS last_ko
             FROM challenges WHERE week_id = ?`
          ).bind(weekId).first();
          const over = st && st.last_ko && Date.parse(st.last_ko) + 2 * 3600 * 1000 < Date.now();
          if (st && st.n > 0 && !st.open && over) close = await closeWeek(env, weekId);
          else if (st && st.n > 0) close = { ok: false, waiting: true, unresolved: st.open || 0, matches_over: !!over };
        }

        return json({ ok: true, resolved, scored, close });
      }

      return json({ detail: 'Not found' }, 404);

    } catch (err) {
      return json({ detail: err.message || 'Internal server error' }, 500);
    }
  },
};

// Admin routes only: compared against env.ADMIN_TOKEN, which is a real secret.
// Never use this to establish a *user* identity — see resolveTgId below.
function getToken(request) {
  const auth = request.headers.get('Authorization');
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7);
  return null;
}

// --- Telegram Mini App authentication ---------------------------------------
// Until 2026-07-14 user identity came from `Authorization: Bearer <tg_id>` — a
// raw, unsigned Telegram id. Anyone could act as anyone by sending their number:
// forge predictions, or repoint a winner's ton_wallet and steal the TON payout.
//
// Identity now comes from Telegram's signed initData (`Authorization: tma <initData>`),
// verified per Telegram's spec:
//   secret_key = HMAC_SHA256(key="WebAppData", msg=BOT_TOKEN)
//   expected   = hex(HMAC_SHA256(key=secret_key, msg=data_check_string))
// The bot token never leaves the worker, so initData cannot be forged client-side.
const INITDATA_MAX_AGE_S = 24 * 60 * 60;

async function hmacSha256(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    'raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)));
}

const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

// Constant-time compare, so a wrong hash can't be brute-forced byte-by-byte.
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyInitData(initData, botToken) {
  if (!initData || !botToken) return null;
  let params;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return null;
  }
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const entries = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const secret = await hmacSha256(new TextEncoder().encode('WebAppData'), botToken);

  // Telegram's newer payloads carry an extra Ed25519 `signature` field, and
  // clients disagree on whether it belongs in the HMAC's data_check_string.
  // Accept either form: both are HMACs keyed by the bot token, so neither is
  // forgeable without it, and tolerating both avoids locking users out.
  const candidates = [
    entries,
    entries.filter(([k]) => k !== 'signature'),
  ].map((e) => e.map(([k, v]) => `${k}=${v}`).join('\n'));

  let ok = false;
  for (const dcs of candidates) {
    const expected = toHex(await hmacSha256(secret, dcs));
    if (timingSafeEqual(expected, hash)) { ok = true; break; }
  }
  if (!ok) return null;

  // Reject replays of an old launch string.
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Math.floor(Date.now() / 1000) - authDate > INITDATA_MAX_AGE_S) return null;

  try {
    const user = JSON.parse(params.get('user') || '{}');
    return user && user.id ? String(user.id) : null;
  } catch {
    return null;
  }
}

// Telegram Login Widget verification (§5.3). Different key derivation from
// initData: secret = SHA256(bot_token), data-check-string = sorted `k=v\n`.
async function verifyLoginWidget(payload, botToken) {
  if (!payload || !botToken) return null;
  let params;
  try {
    params = typeof payload === 'string' ? JSON.parse(payload) : payload;
  } catch { return null; }

  const hash = params.hash;
  if (!hash) return null;

  // Build data-check-string: sorted k=v joined by \n, excluding hash.
  const entries = Object.keys(params)
    .filter(k => k !== 'hash')
    .sort()
    .map(k => `${k}=${params[k]}`);
  const dcs = entries.join('\n');

  // Login Widget secret = SHA256(bot_token), not HMAC('WebAppData', bot_token).
  const secretRaw = await crypto.subtle.digest(
    'SHA-256', new TextEncoder().encode(botToken));
  const expected = toHex(await hmacSha256(new Uint8Array(secretRaw), dcs));

  if (!timingSafeEqual(expected, hash)) return null;

  // Reject stale auth: 24h window.
  const authDate = Number(params.auth_date || 0);
  if (!authDate || Math.floor(Date.now() / 1000) - authDate > INITDATA_MAX_AGE_S) return null;

  return params.id ? String(params.id) : null;
}

// The authenticated identity for user-scoped routes.
// Returns { tgId, authSource } or null.
//   tma <initData>     → miniapp
//   tgauth <json>      → widget (Telegram Login Widget)
//   guest <token>       → guest (server-issued opaque token)
//   Bearer <tg_id>     → legacy (rollout only)
// --- Facebook / Google login helpers (31 Dec 2026) ---
// Sites allowed to receive the login (redirect_uri = <site>/auth/<provider>).
const SOCIAL_REDIRECTS = ['https://app.bettyscores.com/auth', 'https://dev.betty-scores-app.pages.dev/auth'];

// Name shown in tables: first name + last initial ("Anna K."), as the account has it.
function socialPublicName(first, last, full) {
  first = String(first || '').trim();
  last = String(last || '').trim();
  let n = first ? (last ? `${first} ${Array.from(last)[0]}.` : first) : String(full || '').trim();
  n = n.replace(/\s+/g, ' ');
  if (Array.from(n).length > 24) n = Array.from(n).slice(0, 24).join('');
  return n || 'Player';
}

async function socialProfile(env, provider, code, redirectUri) {
  if (provider === 'facebook') {
    if (!env.FACEBOOK_APP_ID || !env.FACEBOOK_APP_SECRET) throw new Error('facebook not configured');
    const q = new URLSearchParams({ client_id: env.FACEBOOK_APP_ID, client_secret: env.FACEBOOK_APP_SECRET,
                                    redirect_uri: redirectUri, code });
    const tok = await (await fetch(`https://graph.facebook.com/v21.0/oauth/access_token?${q}`)).json();
    if (!tok.access_token) throw new Error('facebook token: ' + JSON.stringify(tok.error || tok));
    const me = await (await fetch(
      `https://graph.facebook.com/v21.0/me?fields=id,name,first_name,last_name,picture.type(large)&access_token=${encodeURIComponent(tok.access_token)}`
    )).json();
    if (!me.id) throw new Error('facebook me: ' + JSON.stringify(me.error || me));
    return { uid: String(me.id), fullName: me.name || null,
             publicName: socialPublicName(me.first_name, me.last_name, me.name),
             picture: (me.picture && me.picture.data && !me.picture.data.is_silhouette && me.picture.data.url) || null };
  }
  if (provider === 'google') {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new Error('google not configured');
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
                                  redirect_uri: redirectUri, code, grant_type: 'authorization_code' }),
    });
    const tok = await res.json();
    if (!tok.id_token) throw new Error('google token: ' + JSON.stringify(tok.error || tok));
    // The id_token came straight from Google over TLS (code exchange), so its payload is trusted.
    const b64 = tok.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - b64.length % 4) % 4));
    const c = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
    if (c.aud !== env.GOOGLE_CLIENT_ID || !c.sub) throw new Error('google claims');
    return { uid: String(c.sub), fullName: c.name || null,
             publicName: socialPublicName(c.given_name, c.family_name, c.name), picture: c.picture || null };
  }
  throw new Error('unknown provider');
}

async function resolveTgId(request, env) {
  const auth = request.headers.get('Authorization') || '';

  if (auth.startsWith('tma ')) {
    const tgId = await verifyInitData(auth.slice(4), env.BOT_TOKEN);
    return tgId ? { tgId, authSource: 'miniapp' } : null;
  }

  if (auth.startsWith('tgauth ')) {
    const tgId = await verifyLoginWidget(auth.slice(7), env.BOT_TOKEN);
    return tgId ? { tgId, authSource: 'widget' } : null;
  }

  if (auth.startsWith('guest ')) {
    const token = auth.slice(6);
    if (!token) return null;
    const user = await env.DB.prepare(
      'SELECT tg_id FROM users WHERE guest_token = ? AND merged_into IS NULL'
    ).bind(token).first();
    return user ? { tgId: user.tg_id, authSource: 'guest' } : null;
  }

  // Rollout only: clients running the pre-fix bundle still send `Bearer <tg_id>`.
  if (env.ALLOW_LEGACY_AUTH === '1' && auth.startsWith('Bearer ')) {
    const t = auth.slice(7);
    return /^\d+$/.test(t) ? { tgId: t, authSource: 'miniapp' } : null;
  }
  return null;
}

// Convenience: most call sites only need the tg_id string.
async function resolveAuth(request, env) {
  return await resolveTgId(request, env);
}
// --- Leagues list helpers (30 Nov; release 2.3 adds requests and admins) ---
async function leagueCaller(request, env) {
  const token = await resolveTgIdStr(request, env);
  if (!token) return null;
  return env.DB.prepare('SELECT id, tg_id, username FROM users WHERE tg_id = ?').bind(token).first();
}

// The caller's league (one per player) and the leagues they asked to join (table from release 2.3).
async function leagueMine(env, userId) {
  const m = await env.DB.prepare('SELECT league_id FROM league_members WHERE user_id = ?').bind(userId).first();
  let pending = [];
  try {
    const { results } = await env.DB.prepare(
      `SELECT league_id FROM league_requests WHERE user_id = ? AND status = 'pending'`
    ).bind(userId).all();
    pending = results.map((r) => r.league_id);
  } catch (e) { /* league_requests arrives with release 2.3 */ }
  return { league_id: m ? m.league_id : null, pending };
}

// member / other_league / pending / none
function leagueStatus(mine, leagueId) {
  if (mine.league_id === leagueId) return 'member';
  if (mine.league_id) return 'other_league';
  if (mine.pending.includes(leagueId)) return 'pending';
  return 'none';
}

// Season table: members ranked by points from season_start_week on (same as /api/league/me).
async function leagueTable(env, league, meId) {
  const { results } = await env.DB.prepare(
    `SELECT lm.user_id, u.username, u.fav_team, u.is_premium, lm.joined_at,
            (SELECT COUNT(DISTINCT c.week_id) FROM challenge_predictions cp JOIN challenges c ON c.id = cp.challenge_id
                    WHERE cp.user_id = lm.user_id AND c.week_id >= l_start.w) AS weeks_played,
            COALESCE(SUM(gc.total_points), 0) AS points,
            COALESCE(SUM(gc.correct_outcomes), 0) AS correct_results,
            COALESCE(SUM(gc.correct_scores), 0) AS exact_scores
     FROM league_members lm
     JOIN users u ON u.id = lm.user_id AND u.merged_into IS NULL AND NOT (u.auth_source = 'guest' AND (u.username IS NULL OR u.username = 'Guest'))
     CROSS JOIN (SELECT ? AS w) l_start
           LEFT JOIN gold_champions gc ON gc.user_id = lm.user_id AND gc.week_id >= l_start.w
     WHERE lm.league_id = ?
     GROUP BY lm.user_id
     ORDER BY points DESC, exact_scores DESC, correct_results DESC, lm.joined_at ASC`
  ).bind(league.season_start_week, league.id).all();
  return results.map((r, i) => ({
    rank: i + 1, user_id: r.user_id, username: r.username, fav_team: r.fav_team || null,
    is_premium: r.is_premium === 1, weeks_played: r.weeks_played, points: r.points,
    correct_results: r.correct_results, exact_scores: r.exact_scores, is_me: r.user_id === meId,
  }));
}

async function resolveTgIdStr(request, env) {
  const r = await resolveTgId(request, env);
  return r ? r.tgId : null;
}

function parseScores(results) {
  return results.map(r => {
    if (r.predicted_score && typeof r.predicted_score === 'string') {
      try { r.predicted_score = JSON.parse(r.predicted_score); } catch {}
    }
    return r;
  });
}

// ---------------------------------------------------------------------------
// Google Sheets sync: users D1 → "Users" tab. Invoked weekly (Fri 06:00 UTC)
// and via POST /api/admin/sync-users. Requires secrets:
//   GOOGLE_SA_JSON         — service-account JSON (entire file contents)
//   SHEETS_SPREADSHEET_ID  — target spreadsheet id
// ---------------------------------------------------------------------------

const USERS_HEADER = [
  'id', 'tg_id', 'username', 'is_premium', 'points', 'predictions_count',
  'tours_played', 'ton_wallet', 'ton_consent', 'ton_earned', 'ton_distributed',
  'created_at', 'updated_at',
];

// Read manual score adjustments from the "Adjustments" tab and load them into
// bronze_adjustments (full replace — the sheet tab is the source of truth).
// Tab columns: Week ID | Username | Points Delta | Reason
// Username is resolved to users.id (case-insensitive). Returns parsed + skipped.
async function syncAdjustmentsFromSheet(env, { dryRun = false } = {}) {
  if (!env.GOOGLE_SA_JSON || !env.SHEETS_SPREADSHEET_ID) {
    throw new Error('Missing GOOGLE_SA_JSON or SHEETS_SPREADSHEET_ID secret');
  }
  const sa = JSON.parse(env.GOOGLE_SA_JSON);
  const token = await getGoogleAccessToken(sa);
  const sid = env.SHEETS_SPREADSHEET_ID;

  const res = await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sid}/values/Adjustments!A2:D`,
    token, 'GET'
  );
  const rows = res.values || [];

  const { results: users } = await env.DB.prepare('SELECT id, username FROM users').all();
  const byName = {};
  for (const u of users) if (u.username) byName[u.username.toLowerCase()] = u.id;

  const parsed = [];
  const skipped = [];
  for (const r of rows) {
    const week_id = (r[0] || '').trim();
    const username = (r[1] || '').trim();
    const delta = Number(r[2]);
    const reason = (r[3] || '').trim() || null;
    if (!week_id || !username || !Number.isFinite(delta) || delta === 0) {
      if (week_id || username) skipped.push({ week_id, username, why: 'missing/zero fields' });
      continue;
    }
    const user_id = byName[username.toLowerCase()];
    if (!user_id) { skipped.push({ week_id, username, why: 'unknown username' }); continue; }
    parsed.push({ week_id, user_id, username, points_delta: delta, reason });
  }

  if (dryRun) return { ok: true, dry: true, parsed, skipped };

  const { results: current } = await env.DB.prepare(
    'SELECT week_id, user_id, points_delta, reason FROM bronze_adjustments'
  ).all();
  const rowKey = row => JSON.stringify([
    row.week_id,
    row.user_id,
    Number(row.points_delta),
    row.reason == null ? null : row.reason,
  ]);
  const currentKeys = current.map(rowKey).sort();
  const parsedKeys = parsed.map(rowKey).sort();
  if (currentKeys.length === parsedKeys.length &&
      currentKeys.every((key, index) => key === parsedKeys[index])) {
    return { ok: true, written: 0, unchanged: true, skipped };
  }

  const stmts = [env.DB.prepare('DELETE FROM bronze_adjustments')];
  for (const a of parsed) stmts.push(env.DB.prepare(
    'INSERT INTO bronze_adjustments (id, week_id, user_id, points_delta, reason) VALUES (?,?,?,?,?)'
  ).bind(uuid(), a.week_id, a.user_id, a.points_delta, a.reason));
  await env.DB.batch(stmts);

  return { ok: true, written: parsed.length, unchanged: false, skipped };
}

async function syncUsersToSheet(env) {
  if (!env.GOOGLE_SA_JSON || !env.SHEETS_SPREADSHEET_ID) {
    throw new Error('Missing GOOGLE_SA_JSON or SHEETS_SPREADSHEET_ID secret');
  }
  const sa = JSON.parse(env.GOOGLE_SA_JSON);
  const { results: users } = await env.DB.prepare('SELECT * FROM users').all();

  const rows = [USERS_HEADER];
  for (const u of users) {
    rows.push(USERS_HEADER.map(k => u[k] == null ? '' : String(u[k])));
  }

  const accessToken = await getGoogleAccessToken(sa);
  const sid = env.SHEETS_SPREADSHEET_ID;

  await appendSheetSnapshot(env, 'Users', USERS_HEADER, rows.slice(1));

  return { ok: true, synced: users.length, at: new Date().toISOString() };
}

// Google Sheets sync: predictions D1 → "Bets" tab. Invoked from the weekly
// Friday close-out. Column order is the pre-existing contract of the Bets tab —
// do not reorder without updating the sheet header to match.
const BETS_HEADER = [
  'id', 'user_id', 'tg_id', 'username', 'match_id', 'home_team', 'away_team',
  'match_time', 'prediction_type', 'predicted_score', 'created_at', 'updated_at',
];

async function syncBetsToSheet(env) {
  if (!env.GOOGLE_SA_JSON || !env.SHEETS_SPREADSHEET_ID) {
    throw new Error('Missing GOOGLE_SA_JSON or SHEETS_SPREADSHEET_ID secret');
  }
  const sa = JSON.parse(env.GOOGLE_SA_JSON);

  // Full snapshot, oldest-first. Join carries the human-readable fixture columns
  // the tab expects; predictions alone only have match_id.
  const { results: bets } = await env.DB.prepare(`
    SELECT p.id, p.user_id, u.tg_id, u.username, p.match_id,
           m.home_team, m.away_team, m.time AS match_time,
           p.prediction_type, p.predicted_score, p.created_at, p.updated_at
    FROM predictions p
    LEFT JOIN users u ON u.id = p.user_id
    LEFT JOIN matches m ON m.id = p.match_id
    ORDER BY p.created_at
  `).all();

  const rows = [BETS_HEADER];
  for (const b of bets) {
    rows.push(BETS_HEADER.map(k => b[k] == null ? '' : String(b[k])));
  }

  const accessToken = await getGoogleAccessToken(sa);
  const sid = env.SHEETS_SPREADSHEET_ID;

  await appendSheetSnapshot(env, 'Bets', BETS_HEADER, rows.slice(1));

  return { ok: true, synced: bets.length, at: new Date().toISOString() };
}

// ---------------------------------------------------------------------------
// Transform: rebuild silver star schema + gold marts from bronze.
// Idempotent, deterministic, full rebuild. Bronze = users/predictions/matches
// (operational tables) + bronze_adjustments.
// ---------------------------------------------------------------------------
async function rebuildMarts(env) {
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);

  const [{ results: users }, { results: predictions }, { results: matches }, { results: adjustments }, { results: challengePredictions }] =
    await Promise.all([
      env.DB.prepare('SELECT * FROM users WHERE merged_into IS NULL').all(),
      env.DB.prepare('SELECT * FROM predictions').all(),
      env.DB.prepare('SELECT * FROM matches').all(),
      env.DB.prepare('SELECT * FROM bronze_adjustments').all(),
      env.DB.prepare(`
        SELECT cp.user_id, cp.points_earned, cp.created_at, c.week_id, c.type
        FROM challenge_predictions cp
        JOIN challenges c ON c.id = cp.challenge_id
        WHERE cp.points_earned IS NOT NULL
      `).all(),
    ]);

  const matchById = {};
  for (const m of matches) matchById[m.id] = m;

  // ---- silver dimensions ----
  const dimUser = users.map(u => ({
    user_id: u.id, tg_id: u.tg_id, username: u.username || `User_${u.tg_id}`,
    is_premium: u.is_premium ? 1 : 0, fav_team: u.fav_team || null,
    is_internal: INTERNAL_TG_IDS.has(String(u.tg_id)) ? 1 : 0,
  }));
  const userById = {};
  for (const d of dimUser) userById[d.user_id] = d;

  const weekIds = [...new Set(matches.map(m => m.week_id).filter(Boolean))];
  const dimWeek = weekIds.map(w => ({ week_id: w, label: 'Week ' + w.split('_')[1], weekstart: null }));

  const teams = [...new Set(matches.flatMap(m => [m.home_team, m.away_team]).filter(Boolean))];
  const dimTeam = teams.map(t => ({ team: t, code: null }));

  // ---- silver facts ----
  const factBet = predictions.map(p => {
    let s = p.predicted_score;
    if (typeof s === 'string') { try { s = JSON.parse(s); } catch { s = {}; } }
    const m = matchById[p.match_id];
    return {
      user_id: p.user_id, match_id: p.match_id, week_id: m ? m.week_id : null,
      pred_outcome: p.prediction_type,
      pred_home: s && s.home != null ? Number(s.home) : null,
      pred_away: s && s.away != null ? Number(s.away) : null,
      updated_at: p.updated_at || p.created_at || null,
    };
  });

  const factResult = matches
    .filter(m => m.home_score != null && m.away_score != null)
    .map(m => ({
      match_id: m.id, week_id: m.week_id, home_team: m.home_team, away_team: m.away_team,
      home_score: m.home_score, away_score: m.away_score,
      outcome: m.result || (m.home_score > m.away_score ? '1' : m.home_score < m.away_score ? '2' : 'X'),
      is_final: m.status === 'finished' || m.is_active === 3 ? 1 : 0,
    }));
  const resultByMatch = {};
  for (const r of factResult) resultByMatch[r.match_id] = r;

  const factScore = [];
  for (const b of factBet) {
    const r = resultByMatch[b.match_id];
    if (!r || !r.is_final) continue;
    const { points, correctOutcome, correctScore } =
      scoreBet(b.pred_outcome, b.pred_home, b.pred_away, r.outcome, r.home_score, r.away_score);
    factScore.push({
      user_id: b.user_id, match_id: b.match_id, week_id: b.week_id,
      points_base: points, is_correct_outcome: correctOutcome, is_correct_score: correctScore,
    });
  }

  // ---- gold: champions (user × week), internal users excluded ----
  const adjByKey = {}; // `${week}|${user}` → delta sum
  for (const a of adjustments) {
    const k = `${a.week_id}|${a.user_id}`;
    adjByKey[k] = (adjByKey[k] || 0) + (Number(a.points_delta) || 0);
  }

  // Weekly champions: legacy match points plus Release 2.1 challenge points.
  // Internal accounts and nameless guests are left out, so neither can be
  // ranked or awarded a prize. A guest with a nickname (YouTube/Facebook
  // players, since 30 Oct 2026) is ranked; Stars are paid once they claim
  // the prize by opening Betty in Telegram (the merge moves picks and prize).
  const champAgg = {}; // key week|user
  const champRow = (weekId, userId) => {
    const u = userById[userId];
    if (!u || !weekId || !isPrizeEligible(u)) return null;
    const k = `${weekId}|${userId}`;
    if (!champAgg[k]) champAgg[k] = {
      week_id: weekId, user_id: userId, username: u.username,
      total_points: 0, correct_outcomes: 0, correct_scores: 0, matches_predicted: 0,
      last_bet_at: null,
    };
    return champAgg[k];
  };
  for (const s of factScore) {
    const c = champRow(s.week_id, s.user_id);
    if (!c) continue;
    c.total_points += s.points_base;
    c.correct_outcomes += s.is_correct_outcome;
    c.correct_scores += s.is_correct_score;
    c.matches_predicted += 1;
  }
  for (const cp of challengePredictions) {
    const c = champRow(cp.week_id, cp.user_id);
    if (!c) continue;
    const pts = Number(cp.points_earned) || 0;
    c.total_points += pts;
    // counts for the Results / Exact score columns (30 Nov): an exact score (3 points) counts once as
    // an exact score, a correct result (1 point) as a result, so Points = Results + 3 x Exact score
    if (cp.type === 'exact_score' && pts >= 3) c.correct_scores += 1;
    else if (pts > 0) c.correct_outcomes += 1;
    c.matches_predicted += 1;
    // tie-break: the earlier last pick wins, across bets and challenge picks alike
    if (cp.created_at && (!c.last_bet_at || cp.created_at > c.last_bet_at)) c.last_bet_at = cp.created_at;
  }
  // last_bet_at = MAX(updated_at) per user/week (tiebreak: earliest wins)
  for (const b of factBet) {
    const k = `${b.week_id}|${b.user_id}`;
    if (!champAgg[k] || !b.updated_at) continue;
    if (!champAgg[k].last_bet_at || b.updated_at > champAgg[k].last_bet_at) champAgg[k].last_bet_at = b.updated_at;
  }

  const champions = Object.values(champAgg).map(c => {
    const adj = adjByKey[`${c.week_id}|${c.user_id}`] || 0;
    return { ...c, adjustment_points: adj, total_points: c.total_points + adj };
  });
  // rank within each week
  const byWeek = {};
  for (const c of champions) (byWeek[c.week_id] ||= []).push(c);
  for (const w of Object.keys(byWeek)) {
    byWeek[w].sort((a, b) =>
      b.total_points - a.total_points ||
      String(a.last_bet_at || '9999').localeCompare(String(b.last_bet_at || '9999')));
    byWeek[w].forEach((c, i) => { c.rank = i + 1; });
  }

  // ---- gold: leaderboard (user, all-time) ----
  const lbAgg = {};
  for (const c of champions) {
    const u = userById[c.user_id];
    if (!lbAgg[c.user_id]) lbAgg[c.user_id] = {
      user_id: c.user_id, username: c.username,
      is_premium: u ? u.is_premium : 0, fav_team: u ? u.fav_team : null,
      total_points: 0, correct_outcomes: 0, correct_scores: 0, weeks_played: 0, weeks_won: 0,
    };
    const l = lbAgg[c.user_id];
    l.total_points += c.total_points;
    l.correct_outcomes += c.correct_outcomes;
    l.correct_scores += c.correct_scores;
    l.weeks_played += 1;
    if (c.rank === 1) l.weeks_won += 1;
  }

  // Challenge points are part of the 2.1 leaderboard. Registered users already
  // have them through their weekly champion rows above; nameless guests and
  // internal accounts have no champion rows, so their challenge points are
  // added here (as before this fix). Their weeks played = distinct weeks with a pick.
  const guestWeeks = {};
  for (const prediction of challengePredictions) {
    const u = userById[prediction.user_id];
    if (!u || isPrizeEligible(u)) continue;
    if (!lbAgg[prediction.user_id]) lbAgg[prediction.user_id] = {
      user_id: prediction.user_id,
      username: u.username,
      is_premium: u.is_premium,
      fav_team: u.fav_team,
      total_points: 0,
      correct_outcomes: 0,
      correct_scores: 0,
      weeks_played: 0,
      weeks_won: 0,
    };
    lbAgg[prediction.user_id].total_points += Number(prediction.points_earned) || 0;
    (guestWeeks[prediction.user_id] ||= new Set()).add(prediction.week_id);
  }
  for (const [userId, weeks] of Object.entries(guestWeeks)) lbAgg[userId].weeks_played = weeks.size;

  // ---- write all layers atomically (delete + insert) ----
  const stmts = [];
  const wipe = t => stmts.push(env.DB.prepare(`DELETE FROM ${t}`));
  ['silver_dim_user', 'silver_dim_week', 'silver_dim_team', 'silver_fact_bet',
   'silver_fact_result', 'silver_fact_score', 'gold_champions', 'gold_leaderboard'].forEach(wipe);

  for (const d of dimUser) stmts.push(env.DB.prepare(
    'INSERT INTO silver_dim_user (user_id,tg_id,username,is_premium,fav_team,is_internal) VALUES (?,?,?,?,?,?)')
    .bind(d.user_id, d.tg_id, d.username, d.is_premium, d.fav_team, d.is_internal));
  for (const d of dimWeek) stmts.push(env.DB.prepare(
    'INSERT INTO silver_dim_week (week_id,label,weekstart) VALUES (?,?,?)').bind(d.week_id, d.label, d.weekstart));
  for (const d of dimTeam) stmts.push(env.DB.prepare(
    'INSERT INTO silver_dim_team (team,code) VALUES (?,?)').bind(d.team, d.code));
  for (const b of factBet) stmts.push(env.DB.prepare(
    'INSERT INTO silver_fact_bet (user_id,match_id,week_id,pred_outcome,pred_home,pred_away,updated_at) VALUES (?,?,?,?,?,?,?)')
    .bind(b.user_id, b.match_id, b.week_id, b.pred_outcome, b.pred_home, b.pred_away, b.updated_at));
  for (const r of factResult) stmts.push(env.DB.prepare(
    'INSERT INTO silver_fact_result (match_id,week_id,home_team,away_team,home_score,away_score,outcome,is_final) VALUES (?,?,?,?,?,?,?,?)')
    .bind(r.match_id, r.week_id, r.home_team, r.away_team, r.home_score, r.away_score, r.outcome, r.is_final));
  for (const s of factScore) stmts.push(env.DB.prepare(
    'INSERT INTO silver_fact_score (user_id,match_id,week_id,points_base,is_correct_outcome,is_correct_score) VALUES (?,?,?,?,?,?)')
    .bind(s.user_id, s.match_id, s.week_id, s.points_base, s.is_correct_outcome, s.is_correct_score));
  for (const c of champions) stmts.push(env.DB.prepare(
    'INSERT INTO gold_champions (week_id,user_id,username,total_points,correct_outcomes,correct_scores,matches_predicted,adjustment_points,last_bet_at,rank,computed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .bind(c.week_id, c.user_id, c.username, c.total_points, c.correct_outcomes, c.correct_scores, c.matches_predicted, c.adjustment_points, c.last_bet_at, c.rank, now));
  for (const l of Object.values(lbAgg)) stmts.push(env.DB.prepare(
    'INSERT INTO gold_leaderboard (user_id,username,is_premium,fav_team,total_points,correct_outcomes,correct_scores,weeks_played,weeks_won,computed_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(l.user_id, l.username, l.is_premium, l.fav_team, l.total_points, l.correct_outcomes, l.correct_scores, l.weeks_played, l.weeks_won, now));

  await env.DB.batch(stmts);
  return { ok: true, at: now, champions: champions.length, leaderboard: Object.keys(lbAgg).length, scored_bets: factScore.length };
}

async function getMartsSourceSignature(env) {
  const [
    users,
    predictions,
    matches,
    adjustments,
    challengePredictions,
    challenges,
  ] = await Promise.all([
    env.DB.prepare(
      'SELECT COUNT(*) AS count, MAX(updated_at) AS latest FROM users WHERE merged_into IS NULL'
    ).first(),
    env.DB.prepare(
      'SELECT COUNT(*) AS count, MAX(updated_at) AS latest, COALESCE(SUM(points_earned), 0) AS points FROM predictions'
    ).first(),
    env.DB.prepare(
      'SELECT COUNT(*) AS count, MAX(updated_at) AS latest, COALESCE(SUM(home_score), 0) AS home_score, COALESCE(SUM(away_score), 0) AS away_score FROM matches'
    ).first(),
    env.DB.prepare(
      'SELECT COUNT(*) AS count, MAX(created_at) AS latest, COALESCE(SUM(points_delta), 0) AS points FROM bronze_adjustments'
    ).first(),
    env.DB.prepare(
      'SELECT COUNT(*) AS count, MAX(created_at) AS latest, COALESCE(SUM(points_earned), 0) AS points FROM challenge_predictions'
    ).first(),
    env.DB.prepare(
      'SELECT COUNT(*) AS count, MAX(resolved_at) AS latest FROM challenges'
    ).first(),
  ]);

  return JSON.stringify({ users, predictions, matches, adjustments, challengePredictions, challenges });
}

async function rebuildMartsIfChanged(env) {
  const signature = await getMartsSourceSignature(env);
  const state = await env.DB.prepare(
    "SELECT value FROM worker_state WHERE key = 'marts_source_signature'"
  ).first();

  if (state && state.value === signature) {
    return { ok: true, skipped: true, reason: 'source data unchanged' };
  }

  const result = await rebuildMarts(env);
  await env.DB.prepare(
    `INSERT INTO worker_state (key, value, updated_at)
     VALUES ('marts_source_signature', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).bind(signature).run();

  return { ...result, skipped: false };
}

// Normalize a team name for cross-source matching: strip accents + punctuation,
// lowercase, then alias known divergences (FIFA "Cabo Verde" → our "Cape Verde").
function normTeam(name) {
  const base = String(name || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]/g, '');
  const alias = {
    unitedstates: 'usa', korearepublic: 'southkorea', czechrepublic: 'czechia',
    bosniaandherzegovina: 'bosniaherzegovina', caboverde: 'capeverde',
  };
  return alias[base] || base;
}

// FIFA World Cup 2026 (api.fifa.com): competition 17, season 285023.
const FIFA_COMPETITION = '17';
const FIFA_SEASON = '285023';

// Ingest FIFA World Cup results into bronze_match_results (source='fifa').
// One call returns the whole calendar; MatchStatus 0 = played/finished.
async function ingestFifaResults(env) {
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const url = `https://api.fifa.com/api/v3/calendar/matches?idCompetition=${FIFA_COMPETITION}&idSeason=${FIFA_SEASON}&count=500&language=en`;
  const r = await fetch(url, { headers: { 'User-Agent': 'betty-predictor' } });
  if (!r.ok) throw new Error(`FIFA API ${r.status}`);
  const data = await r.json();
  const games = data.Results || [];

  let landed = 0;
  const stmts = [];
  for (const g of games) {
    const home = ((g.Home || {}).TeamName || [{}])[0].Description;
    const away = ((g.Away || {}).TeamName || [{}])[0].Description;
    if (!home || !away) continue;
    const finished = g.MatchStatus === 0;
    stmts.push(env.DB.prepare(
      'INSERT OR REPLACE INTO bronze_match_results (source,source_id,date_utc,home_team,away_team,home_score,away_score,status,fetched_at) VALUES (?,?,?,?,?,?,?,?,?)'
    ).bind('fifa', String(g.IdMatch), g.Date, home, away,
      g.HomeTeamScore != null ? Number(g.HomeTeamScore) : null,
      g.AwayTeamScore != null ? Number(g.AwayTeamScore) : null,
      finished ? 'finished' : 'scheduled', now));
    landed++;
  }
  if (stmts.length) await env.DB.batch(stmts);
  return { ok: true, source: 'fifa', total: games.length, landed };
}

// Reconcile finished bronze_match_results against our matches by team identity +
// date window. DRY by default: returns proposed changes. apply=true writes them.
async function reconcileResults(env, { apply = false } = {}) {
  const [{ results: feed }, { results: matches }] = await Promise.all([
    env.DB.prepare("SELECT * FROM bronze_match_results WHERE status = 'finished'").all(),
    env.DB.prepare('SELECT * FROM matches').all(),
  ]);

  // index feed games by unordered normalized team-pair
  const feedByPair = {};
  for (const g of feed) {
    const a = normTeam(g.home_team), b = normTeam(g.away_team);
    const key = [a, b].sort().join('|');
    feedByPair[key] = {
      date: g.date_utc, scores: { [a]: g.home_score, [b]: g.away_score },
    };
  }

  const DAY = 86400000;
  const proposals = [];
  for (const m of matches) {
    const h = normTeam(m.home_team), aw = normTeam(m.away_team);
    const g = feedByPair[[h, aw].sort().join('|')];
    if (!g) continue;
    // date sanity: within ±1.5 days (timezone tolerance)
    if (m.match_date_utc && g.date) {
      const dt = Math.abs(new Date(m.match_date_utc).getTime() - new Date(g.date).getTime());
      if (dt > 1.5 * DAY) continue;
    }
    const hs = g.scores[h], as = g.scores[aw];
    if (hs == null || as == null) continue;
    const result = hs > as ? '1' : hs < as ? '2' : 'X';
    const changed = m.home_score !== hs || m.away_score !== as || m.result !== result;
    proposals.push({
      match_id: m.id, teams: `${m.home_team} v ${m.away_team}`,
      current: { home: m.home_score, away: m.away_score, result: m.result },
      proposed: { home: hs, away: as, result }, changed,
    });
  }

  const toApply = proposals.filter(p => p.changed);
  if (apply && toApply.length) {
    const stmts = toApply.map(p => env.DB.prepare(
      "UPDATE matches SET home_score=?, away_score=?, result=?, status='finished', is_active=3, updated_at=datetime('now') WHERE id=?"
    ).bind(p.proposed.home, p.proposed.away, p.proposed.result, p.match_id));
    await env.DB.batch(stmts);
  }
  return { ok: true, apply, matched: proposals.length, changed: toApply.length, proposals };
}

// ---------------------------------------------------------------------------
// v2.0 fixture pipeline (docs/RELEASE-2.0.md §5.1)
//
//   ESPN scoreboard  →  bronze_fixtures  →  sheet "Candidates" (SINK)
//                                                    ↓  a human picks 10
//                                           sheet "Fixtures" (SOURCE)
//                                                    ↓  Mon 00:00 cron
//                                            matches + weeks  →  /api/weeks/*
//
// The sheet curates; D1 serves. The app never calls Google at runtime.
// ---------------------------------------------------------------------------

const FIXTURE_SOURCE = 'espn';

// Every slug below was probed against the live scoreboard endpoint on
// 2026-07-26 and returned a league object plus real events in an in-season
// window. Slugs that look plausible but do NOT exist and were rejected:
// `sau.1` (the Saudi league is `ksa.1`), `ger.w.1` / `mex.w.1` (ESPN publishes
// no Frauen-Bundesliga or Liga MX Femenil scoreboard), `ukr.1`, `kor.1`.
// Re-probe before adding: a bad slug returns 200 with an empty body, so a typo
// degrades silently into "that league just has no games".
//
// Budget (2026-10-08): the Worker is on Workers Free — 50 outgoing requests
// per invocation. ingestFixtures makes one request per league per calendar
// month in its window (usually 2), and the same daily cron also calls Google
// Sheets. Keep LEAGUES × 2 well under 50, so the list is limited to what Betty
// actually plays: UK clubs, the European cups and national teams. The wider
// July list (Americas, Asia, other European leagues, women's) is in git history.
const LEAGUES = [
  'eng.1', 'eng.2', 'sco.1', 'eng.league_cup',
  'uefa.champions', 'uefa.europa', 'uefa.europa.conf',
  'fifa.world', 'uefa.nations', 'uefa.euro',
];

// ISO-8601 week id, 'YYYY_WW' — the convention already carried by
// matches.week_id and gold_champions.week_id ('2026_28' etc).
function isoWeekId(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  // Thursday of the current ISO week determines the year and week number.
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}_${String(week).padStart(2, '0')}`;
}

// Monday 00:00:00Z → Sunday 23:59:59Z containing `date`.
function weekBounds(date) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() || 7) - 1));
  const end = new Date(start.getTime() + 7 * 86400000 - 1000);
  return { week_id: isoWeekId(start), starts_at: start.toISOString(), ends_at: end.toISOString() };
}

function weekBoundsFor(weekId, from = new Date()) {
  // Walk out from `from` rather than parsing the id: ±8 weeks covers every
  // caller (current, next, and a hand-typed id in the sheet).
  for (let i = -8; i <= 8; i++) {
    const b = weekBounds(new Date(from.getTime() + i * 7 * 86400000));
    if (b.week_id === weekId) return b;
  }
  return null;
}

// Pull scheduled fixtures for every league into bronze_fixtures.
// Modelled on ingestFifaResults: land raw, transform later.
//
// ESPN stopped answering date ranges (`dates=YYYYMMDD-YYYYMMDD` returns zero
// events for any range — bronze went silently stale from 2026-07-31). Month
// queries (`dates=YYYYMM`) still work, so fetch each month the window touches
// and keep only events inside it. `limit` lifts ESPN's default 100-event cap.
// The window starts LOOKBACK_DAYS back so recent results still land in
// bronze_match_results for reconcileResults().
async function ingestFixtures(env, { days = 21, leagues = LEAGUES } = {}) {
  const LOOKBACK_DAYS = 3;
  const now = new Date();
  const fetchedAt = now.toISOString().replace('T', ' ').slice(0, 19);
  const from = new Date(now.getTime() - LOOKBACK_DAYS * 86400000);
  const to = new Date(now.getTime() + days * 86400000);
  const range = `${from.toISOString().slice(0, 10)}..${to.toISOString().slice(0, 10)}`;
  const months = [];
  for (let d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1)); d <= to;
    d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    months.push(d.toISOString().slice(0, 7).replace('-', ''));
  }

  const stmts = [];
  const perLeague = {};
  const failed = [];

  for (const league of leagues) {
    const events = new Map();
    let leagueName = null;
    let ok = false;
    for (const month of months) {
      const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/scoreboard?dates=${month}&limit=1000`;
      let data;
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'betty-predictor' } });
        if (!r.ok) throw new Error(`ESPN ${r.status}`);
        data = await r.json();
      } catch (e) {
        // One dead league must not starve the other thirty.
        failed.push({ league, month, why: String(e) });
        continue;
      }
      ok = true;
      leagueName = leagueName || (data.leagues || [{}])[0].name || null;
      for (const ev of data.events || []) {
        const t = Date.parse(ev.date);
        if (t >= from.getTime() && t <= to.getTime()) events.set(String(ev.id), ev);
      }
    }
    if (!ok) continue;
    if (!leagueName) failed.push({ league, why: 'unknown slug — feed returned no league' });

    let n = 0;
    for (const ev of events.values()) {
      const comp = (ev.competitions || [])[0];
      if (!comp) continue;
      const home = (comp.competitors || []).find((c) => c.homeAway === 'home');
      const away = (comp.competitors || []).find((c) => c.homeAway === 'away');
      if (!home || !away) continue;
      const st = ((ev.status || {}).type || {}).name || '';
      const status = st === 'STATUS_FINAL' || st === 'STATUS_FULL_TIME' ? 'finished'
        : st === 'STATUS_IN_PROGRESS' || st === 'STATUS_HALFTIME' ? 'live'
          : 'scheduled';
      stmts.push(env.DB.prepare(
        `INSERT OR REPLACE INTO bronze_fixtures
         (source,source_id,league,league_name,kickoff_utc,home_team,away_team,
          home_code,away_code,home_crest,away_crest,status,fetched_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(
        FIXTURE_SOURCE, String(ev.id), league, leagueName, ev.date,
        home.team.displayName, away.team.displayName,
        home.team.abbreviation || null, away.team.abbreviation || null,
        home.team.logo || null, away.team.logo || null,
        status, fetchedAt
      ));
      // Write finished matches with scores into bronze_match_results
      // so reconcileResults() can pick them up.
      if (status === 'finished' && home.score != null && away.score != null) {
        stmts.push(env.DB.prepare(
          `INSERT OR REPLACE INTO bronze_match_results
           (source,source_id,date_utc,home_team,away_team,home_score,away_score,status,fetched_at)
           VALUES (?,?,?,?,?,?,?,?,?)`
        ).bind(
          FIXTURE_SOURCE, String(ev.id), ev.date,
          home.team.displayName, away.team.displayName,
          Number(home.score), Number(away.score),
          'finished', fetchedAt
        ));
      }
      n++;
    }
    perLeague[league] = n;
  }

  // D1 caps a batch; chunk so a busy 30-league pull still lands.
  for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));

  // Zero events across every league means the feed changed again, not that
  // nobody plays football — say so instead of returning a quiet ok.
  const total = Object.values(perLeague).reduce((a, b) => a + b, 0);
  if (!total) console.error('ingestFixtures: ESPN returned no events for any league', range);
  return { ok: total > 0, source: FIXTURE_SOURCE, range, months, landed: stmts.length, perLeague, failed };
}

// Create a tab if it isn't there yet. Sheets answers a range on a missing tab
// with a 400, so every read and write below would fail until someone added the
// tab by hand — and the Monday cron is exactly when nobody is looking.
// Concurrent callers race harmlessly: the loser's ALREADY_EXISTS is swallowed.
async function ensureSheetTab(sid, token, title, header) {
  try {
    await sheetsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${sid}:batchUpdate`,
      token, 'POST', { requests: [{ addSheet: { properties: { title } } }] });
  } catch (e) {
    if (!/already exists/i.test(String(e))) throw e;
    return false;
  }
  if (header) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${sid}/values/${title}!A1?valueInputOption=RAW`,
      token, 'PUT', { range: `${title}!A1`, majorDimension: 'ROWS', values: [header] });
  }
  return true;
}

const CANDIDATES_HEADER = ['Week ID', 'Source ID', 'League', 'Kickoff UTC', 'Home', 'Away'];
const CHALLENGES_HEADER = ['Week ID', 'Match Source ID', 'Type', 'Question Text', 'Options', 'Points', 'Correct Answer'];
const RELEASE21_HEADER = ['Week_start', '#', 'Fixture', 'Challenge', 'Points', 'Picture_name', 'Kickoff UTC', 'Source ID'];
const RELEASE21_TAB = 'Release2.1';
// Up to 15 cards a week: usually ten; week 50 (Dec 2026) tries 15 as an experiment.
const MAX_CHALLENGES = 15;

// The week the app shows. Normally the calendar week; but once every challenge
// of that week has kicked off and the next week is already published, players
// move on to the next week straight away. Scoring and prizes are unaffected:
// the Monday 00:00 cron still closes the calendar week.
async function servingWeek(env) {
  const bounds = challengeWeekBounds(env);
  if (String(env.DEV_PREVIEW_WEEK || '').trim()) return bounds;
  const { results: chs } = await env.DB.prepare(
    'SELECT kickoff_utc, match_id FROM challenges WHERE week_id = ?').bind(bounds.week_id).all();
  if (!chs.length) return bounds;
  const now = Date.now();
  for (const c of chs) {
    const m = c.match_id
      ? await env.DB.prepare('SELECT time, match_date_utc FROM matches WHERE id = ?').bind(c.match_id).first()
      : null;
    const k = challengeKickoff(c, m);
    if (!k || now < k.getTime()) return bounds;  // something is still open (or has no time)
  }
  const next = weekBounds(new Date(Date.parse(bounds.starts_at) + 7 * 86400000));
  const published = await env.DB.prepare('SELECT COUNT(*) AS n FROM challenges WHERE week_id = ?')
    .bind(next.week_id).first();
  return published && published.n > 0 ? { ...next, early: true } : bounds;
}

function challengeWeekBounds(env) {
  const previewWeek = String(env.DEV_PREVIEW_WEEK || '').trim();
  return previewWeek && weekBoundsFor(previewWeek)
    ? weekBoundsFor(previewWeek)
    : weekBounds(new Date());
}

// Parse a kickoff string as UTC. Accepts ISO ("2026-10-17T11:30:00Z"),
// "2026-10-17 11:30", "2026-10-17T11:30" (no zone → UTC) and date-only
// "2026-10-17" (→ 00:00 UTC, locks at the start of the day). Null if unusable.
function parseKickoffUtc(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  let t = s.includes('T') ? s : s.replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) t += 'T00:00:00';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t)) t += ':00';
  if (!/[Zz]|[+-]\d{2}:?\d{2}$/.test(t)) t += 'Z';
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d;
}

// The moment a challenge locks: its own kickoff_utc, else the linked match.
function challengeKickoff(challenge, match) {
  return parseKickoffUtc(challenge && challenge.kickoff_utc) ||
    (match ? parseKickoffUtc(match.match_date_utc || match.time) : null);
}

// Publish challenges from the "Release2.1" sheet tab → D1.
// Each row: Week_start | # | Fixture | Challenge | Points | Picture_name | Kickoff UTC | Source ID
// (Picture_name, column F, is a human note for the sticker; not read here.)
// Source ID is the ESPN event id; bronze_fixtures is then the source of truth
// for teams and kickoff (the sheet's Kickoff UTC is only a cross-check). Rows
// without a Source ID fall back to the sheet kickoff and the matches table.
// Refuses: a row with no kickoff, kicking off outside the week or already
// started, and replacing a week that has predictions unless `force`.
async function publishChallengesFromSheet(env, { weekId, dryRun = false, force = false } = {}) {
  if (!env.GOOGLE_SA_JSON || !env.SHEETS_SPREADSHEET_ID) {
    throw new Error('Missing GOOGLE_SA_JSON or SHEETS_SPREADSHEET_ID secret');
  }
  const sa = JSON.parse(env.GOOGLE_SA_JSON);
  const token = await getGoogleAccessToken(sa);
  const sid = env.SHEETS_SPREADSHEET_ID;

  const sourceTab = RELEASE21_TAB;
  await ensureSheetTab(sid, token, sourceTab, RELEASE21_HEADER);
  const res = await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sid}/values/${sourceTab}!A2:H`, token, 'GET');
  const allRows = res.values || [];

  const target = weekId || weekBounds(new Date()).week_id;
  const bounds = weekBoundsFor(target);
  if (!bounds) {
    return { ok: false, week_id: target, errors: [`unknown week id ${target}`], published: 0 };
  }

  const rows = allRows.filter((r) => {
    const value = (r[0] || '').trim();
    return value === bounds.week_id || weekIdForSheetValue(value) === bounds.week_id;
  });
  const errors = [];
  const warnings = [];
  const nowMs = Date.now();
  const weekStartMs = Date.parse(bounds.starts_at);
  const weekEndMs = Date.parse(bounds.ends_at);

  if (rows.length < 1) {
    errors.push(`no challenge rows for ${bounds.week_id}`);
  }
  if (rows.length > MAX_CHALLENGES) {
    errors.push(`too many challenges for ${bounds.week_id}: ${rows.length} (max ${MAX_CHALLENGES})`);
  }

  const VALID_TYPES = new Set(['exact_score', 'will_score', 'will_win', 'over_under', 'clean_sheet', 'first_to_score']);
  const challenges = [];
  for (const r of rows) {
    const fixture = (r[2] || '').trim();
    const question = (r[3] || '').trim();
    const points = Number(r[4]) || 0;
    const sheetKickoff = parseKickoffUtc(r[6]);
    const sourceId = String(r[7] || '').trim();
    const type = inferChallengeType(question, points);
    const optionsStr = challengeOptions(type);
    const matchSourceId = fixture;
    const label = `#${(r[1] || '').trim() || '?'} ${fixture}`;

    if (!type || !question || !optionsStr || !points || !fixture) {
      errors.push(`incomplete row: ${JSON.stringify(r)}`);
      continue;
    }
    if (!VALID_TYPES.has(type)) {
      errors.push(`invalid type "${type}" for question "${question}"`);
      continue;
    }
    const expectedPoints = type === 'exact_score' || type === 'first_to_score' ? 3 : 1;
    if (points !== expectedPoints) {
      errors.push(`invalid points ${points} for ${type}; expected ${expectedPoints}`);
      continue;
    }

    let matchId = null;
    let kickoff = sheetKickoff;
    let homeTeam = null;
    let awayTeam = null;
    const parsedLabel = parseFixtureLabel(fixture);
    if (sourceId) {
      // ESPN event id → bronze_fixtures: real teams and kickoff.
      const f = await env.DB.prepare(
        'SELECT * FROM bronze_fixtures WHERE source = ? AND source_id = ?'
      ).bind(FIXTURE_SOURCE, sourceId).first();
      if (!f) {
        errors.push(`${label}: source id ${sourceId} not in bronze_fixtures (run ingest-fixtures first)`);
        continue;
      }
      homeTeam = f.home_team;
      awayTeam = f.away_team;
      kickoff = parseKickoffUtc(f.kickoff_utc);
      if (parsedLabel && !(sameTeam(parsedLabel.home, homeTeam) && sameTeam(parsedLabel.away, awayTeam))) {
        errors.push(`${label}: source id ${sourceId} is ${homeTeam} vs ${awayTeam}`);
        continue;
      }
      if (sheetKickoff && kickoff && sheetKickoff.getTime() !== kickoff.getTime()) {
        warnings.push(`${label}: sheet kickoff ${sheetKickoff.toISOString()} differs from ESPN ` +
          `${kickoff.toISOString()}; using ESPN`);
      }
    } else if (matchSourceId) {
      // Legacy rows (no Source ID): resolve the fixture label against the
      // published schedule by week and normalized team names.
      const match = await env.DB.prepare(
        `SELECT id FROM matches
         WHERE week_id = ? AND (
           id = ? OR source_id = ? OR
           lower(home_team || ' vs ' || away_team) = lower(?)
         ) LIMIT 1`
      ).bind(bounds.week_id, matchSourceId, matchSourceId, matchSourceId).first();
      if (match) matchId = match.id;
      if (!matchId) {
        const parsedFixture = parseFixtureLabel(matchSourceId);
        if (parsedFixture) {
          const candidates = await env.DB.prepare(
            `SELECT id, home_team, away_team FROM matches WHERE week_id = ?`
          ).bind(bounds.week_id).all();
          const found = candidates.results.find((candidate) =>
            normalizeTeam(candidate.home_team) === normalizeTeam(parsedFixture.home) &&
            normalizeTeam(candidate.away_team) === normalizeTeam(parsedFixture.away)
          );
          if (found) matchId = found.id;
        }
      }
      if (!matchId) errors.push(`fixture "${matchSourceId}" not found for ${bounds.week_id}`);
      if (parsedLabel) { homeTeam = parsedLabel.home; awayTeam = parsedLabel.away; }
    }

    // Every challenge must lock at a known moment inside its week.
    if (!kickoff) {
      errors.push(`${label}: no kickoff (fill Kickoff UTC or Source ID)`);
      continue;
    }
    if (kickoff.getTime() < weekStartMs || kickoff.getTime() > weekEndMs) {
      errors.push(`${label}: kickoff ${kickoff.toISOString()} is outside ${bounds.week_id}`);
      continue;
    }
    if (kickoff.getTime() <= nowMs) {
      errors.push(`${label}: already kicked off (${kickoff.toISOString()})`);
      continue;
    }

    const options = optionsStr === 'reels' ? '["reels"]' : JSON.stringify(optionsStr.split(',').map(s => s.trim()));

    challenges.push({
      type, question, options, points, matchId, matchSourceId,
      kickoff_utc: kickoff.toISOString(), home_team: homeTeam, away_team: awayTeam,
      source_id: sourceId || null,
    });
  }

  // Re-publishing replaces the week's challenges and deletes their
  // predictions; never do that to a live week by accident.
  const { results: oldChallenges } = await env.DB.prepare(
    'SELECT id FROM challenges WHERE week_id = ?'
  ).bind(bounds.week_id).all();
  if (oldChallenges.length) {
    const p = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM challenge_predictions
       WHERE challenge_id IN (SELECT id FROM challenges WHERE week_id = ?)`
    ).bind(bounds.week_id).first();
    if (p && p.n > 0) {
      if (force) {
        warnings.push(`force: replacing ${oldChallenges.length} challenges and deleting ${p.n} predictions`);
      } else {
        errors.push(`${bounds.week_id} already has ${p.n} predictions; re-publish with force=1 to replace them`);
      }
    }
  }

  function inferChallengeType(question, points) {
    const text = String(question || '').toLowerCase();
    if (text.includes('exact score')) return 'exact_score';
    if (text.includes('scores first')) return 'first_to_score';
    if (text.includes('over or under')) return 'over_under';
    if (text.includes('clean sheet')) return 'clean_sheet';
    // "Will Chelsea beat Bournemouth?" asks for a match winner, not a scorer.
    if (/\bbeat\b|\bwin\b/.test(text)) return 'will_win';
    if (text.includes('will ')) return 'will_score';
    return points === 3 ? 'exact_score' : 'will_score';
  }

  function challengeOptions(type) {
    if (type === 'exact_score') return 'reels';
    if (type === 'over_under') return 'Over,Under';
    if (type === 'first_to_score') return 'Home,Away,Nobody';
    return 'Yes,No';
  }

  function parseFixtureLabel(label) {
    const match = String(label).match(/^\s*(.+?)\s+vs\s+(.+?)\s*$/i);
    return match ? { home: match[1], away: match[2] } : null;
  }

  function normalizeTeam(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  // Sheet labels may shorten ESPN names ("Brighton" for "Brighton & Hove Albion").
  function sameTeam(a, b) {
    const x = normalizeTeam(a), y = normalizeTeam(b);
    return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
  }

  function weekIdForSheetValue(value) {
    if (!value) return null;
    if (/^\d{4}_\d{2}$/.test(value)) return value;
    const parsed = new Date(value.includes('T') ? value : `${value}T00:00:00Z`);
    return Number.isNaN(parsed.getTime()) ? null : weekBounds(parsed).week_id;
  }

  if (errors.length) {
    console.error('publishChallengesFromSheet REFUSED', bounds.week_id, JSON.stringify(errors));
    return { ok: false, week_id: bounds.week_id, errors, warnings, valid: challenges.length, published: 0 };
  }

  if (dryRun) return { ok: true, dry: true, week_id: bounds.week_id, warnings, challenges };

  // The week row must exist for closeWeek(); create it if missing but never
  // change the status of one that's already there.
  const stmts = [env.DB.prepare(
    `INSERT INTO weeks (week_id, starts_at, ends_at, status, published_at)
     VALUES (?,?,?,'published',datetime('now'))
     ON CONFLICT(week_id) DO NOTHING`
  ).bind(bounds.week_id, bounds.starts_at, bounds.ends_at)];

  // Replace existing challenges for this week, and their predictions so none
  // are orphaned (only reachable here when there are none, or with force).
  for (const old of oldChallenges) {
    stmts.push(env.DB.prepare('DELETE FROM challenge_predictions WHERE challenge_id = ?').bind(old.id));
  }
  stmts.push(env.DB.prepare('DELETE FROM challenges WHERE week_id = ?').bind(bounds.week_id));

  for (const c of challenges) {
    const id = uuid();
    stmts.push(env.DB.prepare(
      `INSERT INTO challenges
       (id, week_id, match_id, type, question, options, points, kickoff_utc, home_team, away_team, source_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, bounds.week_id, c.matchId, c.type, c.question, c.options, c.points,
      c.kickoff_utc, c.home_team, c.away_team, c.source_id));
  }
  await env.DB.batch(stmts);

  return { ok: true, week_id: bounds.week_id, published: challenges.length, warnings, challenges };
}

// Rewrite the "Candidates" tab from bronze for the week being curated.
// SINK — never read back. The human copies rows from here into "Fixtures".
async function refreshCandidatesTab(env, { weekId } = {}) {
  if (!env.GOOGLE_SA_JSON || !env.SHEETS_SPREADSHEET_ID) {
    throw new Error('Missing GOOGLE_SA_JSON or SHEETS_SPREADSHEET_ID secret');
  }
  // Default to the week being curated: the NEXT one, not the live one.
  const bounds = weekId
    ? weekBoundsFor(weekId)
    : weekBounds(new Date(Date.now() + 7 * 86400000));
  if (!bounds) throw new Error(`Unknown week id ${weekId}`);

  const { results } = await env.DB.prepare(
    `SELECT * FROM bronze_fixtures
     WHERE kickoff_utc >= ? AND kickoff_utc <= ? AND status = 'scheduled'
     ORDER BY kickoff_utc, league`
  ).bind(bounds.starts_at, bounds.ends_at).all();

  const rows = [CANDIDATES_HEADER, ...results.map((f) => [
    bounds.week_id, f.source_id, f.league, f.kickoff_utc, f.home_team, f.away_team,
  ].map((v) => (v == null ? '' : String(v))))];

  const sa = JSON.parse(env.GOOGLE_SA_JSON);
  const token = await getGoogleAccessToken(sa);
  const sid = env.SHEETS_SPREADSHEET_ID;
  await ensureSheetTab(sid, token, 'Candidates', CANDIDATES_HEADER);
  // The human's side of the handoff: if Fixtures isn't there, the curator has
  // nowhere to paste the ten picks.
  await ensureSheetTab(sid, token, 'Fixtures', CANDIDATES_HEADER);
  await sheetsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${sid}/values/Candidates!A:Z:clear`,
    token, 'POST', {});
  await sheetsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${sid}/values/Candidates!A1?valueInputOption=RAW`,
    token, 'PUT', { range: 'Candidates!A1', majorDimension: 'ROWS', values: rows });

  return { ok: true, week_id: bounds.week_id, candidates: results.length };
}

const WEEK_SIZE = 10;

// Read the human-curated "Fixtures" tab and publish one week into `matches`.
// Mirrors syncAdjustmentsFromSheet, including its dryRun affordance.
//
// A partial or broken week must NEVER replace a good one — a bad sheet on
// Monday morning would otherwise empty the app for every player. So every
// check runs first, and any failure aborts the whole publish with the previous
// week still live.
async function publishWeekFromSheet(env, { weekId, dryRun = false } = {}) {
  if (!env.GOOGLE_SA_JSON || !env.SHEETS_SPREADSHEET_ID) {
    throw new Error('Missing GOOGLE_SA_JSON or SHEETS_SPREADSHEET_ID secret');
  }
  const sa = JSON.parse(env.GOOGLE_SA_JSON);
  const token = await getGoogleAccessToken(sa);
  const sid = env.SHEETS_SPREADSHEET_ID;

  await ensureSheetTab(sid, token, 'Fixtures', CANDIDATES_HEADER);
  const res = await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sid}/values/Fixtures!A2:F`, token, 'GET');
  const allRows = res.values || [];

  // Which week are we publishing? Explicit arg wins; otherwise the week the
  // sheet is filled for, which on the Monday cron is the one starting now.
  const target = weekId || weekBounds(new Date(Date.now() + 7 * 86400000)).week_id;
  const bounds = weekBoundsFor(target);
  const errors = [];
  if (!bounds) {
    return { ok: false, week_id: target, errors: [`unknown week id ${target}`], published: 0 };
  }

  const rows = allRows.filter((r) => (r[0] || '').trim() === bounds.week_id);

  const { results: bronze } = await env.DB.prepare(
    'SELECT * FROM bronze_fixtures WHERE source = ?').bind(FIXTURE_SOURCE).all();
  const byId = {};
  for (const f of bronze) byId[f.source_id] = f;

  const now = Date.now();
  const seen = new Set();
  const picks = [];
  for (const r of rows) {
    const source_id = (r[1] || '').trim();
    if (!source_id) { errors.push('row with no Source ID'); continue; }
    if (seen.has(source_id)) { errors.push(`duplicate source_id ${source_id}`); continue; }
    seen.add(source_id);
    const f = byId[source_id];
    if (!f) { errors.push(`source_id ${source_id} unknown to bronze_fixtures`); continue; }
    const kickoff = Date.parse(f.kickoff_utc);
    if (!Number.isFinite(kickoff)) { errors.push(`source_id ${source_id} has an unparseable kickoff`); continue; }
    if (kickoff < Date.parse(bounds.starts_at) || kickoff > Date.parse(bounds.ends_at)) {
      errors.push(`source_id ${source_id} kicks off outside ${bounds.week_id} (${f.kickoff_utc})`);
      continue;
    }
    if (kickoff <= now) {
      errors.push(`source_id ${source_id} has already kicked off (${f.kickoff_utc})`);
      continue;
    }
    picks.push(f);
  }

  if (rows.length !== WEEK_SIZE) {
    errors.push(`expected ${WEEK_SIZE} rows for ${bounds.week_id}, sheet has ${rows.length}`);
  }

  if (errors.length) {
    console.error('publishWeekFromSheet REFUSED', bounds.week_id, JSON.stringify(errors));
    return { ok: false, week_id: bounds.week_id, errors, valid: picks.length, published: 0 };
  }

  const proposed = picks
    .sort((a, b) => a.kickoff_utc.localeCompare(b.kickoff_utc))
    .map((f) => ({
      id: `${FIXTURE_SOURCE}-${f.source_id}`,
      home_team: f.home_team, away_team: f.away_team,
      kickoff_utc: f.kickoff_utc, league: f.league, league_name: f.league_name,
      crest_home: f.home_crest, crest_away: f.away_crest,
      code_home: f.home_code, code_away: f.away_code,
    }));

  if (dryRun) return { ok: true, dry: true, week_id: bounds.week_id, matches: proposed };

  const stmts = [
    env.DB.prepare(
      `INSERT INTO weeks (week_id, starts_at, ends_at, status, published_at)
       VALUES (?,?,?,'published',datetime('now'))
       ON CONFLICT(week_id) DO UPDATE SET status='published', published_at=datetime('now')`
    ).bind(bounds.week_id, bounds.starts_at, bounds.ends_at),
    // Re-publishing a week replaces its fixtures, but only that week's — a
    // rerun must not touch the week players are currently betting on.
    env.DB.prepare('DELETE FROM matches WHERE week_id = ?').bind(bounds.week_id),
  ];
  for (const m of proposed) {
    stmts.push(env.DB.prepare(
      `INSERT INTO matches
       (id, home_team, away_team, date, time, match_date_utc, round, week_id,
        league, source, source_id, crest_home, crest_away, code_home, code_away,
        status, is_active)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'upcoming', 1)`
    ).bind(
      m.id, m.home_team, m.away_team, m.kickoff_utc.slice(0, 10), m.kickoff_utc,
      m.kickoff_utc, m.league_name || m.league, bounds.week_id,
      m.league, FIXTURE_SOURCE, m.id.slice(FIXTURE_SOURCE.length + 1),
      m.crest_home, m.crest_away, m.code_home, m.code_away
    ));
  }
  await env.DB.batch(stmts);

  return { ok: true, week_id: bounds.week_id, published: proposed.length, matches: proposed };
}

// Serve the current / next week. `matches` is the only thing the app reads.
async function getWeek(env, which) {
  const base = which === 'next' ? new Date(Date.now() + 7 * 86400000) : new Date();
  const bounds = weekBounds(base);
  const week = await env.DB.prepare('SELECT * FROM weeks WHERE week_id = ?')
    .bind(bounds.week_id).first();
  const { results: matches } = await env.DB.prepare(
    'SELECT * FROM matches WHERE week_id = ? ORDER BY match_date_utc, id'
  ).bind(bounds.week_id).all();
  return {
    week_id: bounds.week_id,
    starts_at: bounds.starts_at,
    ends_at: bounds.ends_at,
    status: week ? week.status : 'draft',
    published_at: week ? week.published_at : null,
    matches,
  };
}

// Close a week: award Stars prizes to 1st and 2nd place, then mark the week
// as closed. Who may win is decided in rebuildMarts (isPrizeEligible): a
// nickname guest can win, and is paid after claiming via Telegram (merge).
// Tie rule: equal points → earlier last-bet timestamp wins.
// Set the correct answers and score every pick: the exact score earns the card's
// points (3), the right result (home win / draw / away win) earns 1.
async function resolveAnswers(env, answers) {
  let resolved = 0, scored = 0;
  for (const [challengeId, correctAnswer] of Object.entries(answers)) {
    const ch = await env.DB.prepare('SELECT * FROM challenges WHERE id = ?').bind(challengeId).first();
    if (!ch) continue;
    await env.DB.prepare(
      "UPDATE challenges SET correct_answer = ?, resolved_at = datetime('now') WHERE id = ?"
    ).bind(correctAnswer, challengeId).run();
    resolved++;
    const { results: preds } = await env.DB.prepare(
      'SELECT * FROM challenge_predictions WHERE challenge_id = ?'
    ).bind(challengeId).all();
    for (const p of preds) {
      const earned = pointsFor(ch, p.answer, correctAnswer);
      await env.DB.prepare('UPDATE challenge_predictions SET points_earned = ? WHERE id = ?').bind(earned, p.id).run();
      if (earned > 0) scored++;
    }
  }
  return { resolved, scored };
}

// Close a finished week by itself (7 Dec 2026): take ESPN's FINAL 90-minute score for
// every open card (the same score the full-time box shows), score the picks, then
// closeWeek awards the Stars. A card with no final score (postponed, ESPN late) stays
// open and closeWeek waits, so prizes are never awarded on missing results.
async function autoCloseWeek(env, weekId) {
  try { await refreshLiveResults(env); } catch (e) { console.error('live results failed', e); }
  const { results: due } = await env.DB.prepare(
    `SELECT c.id, l.score FROM challenges c JOIN challenge_live l ON l.challenge_id = c.id
     WHERE c.week_id = ? AND c.correct_answer IS NULL AND c.type = 'exact_score'
       AND l.final = 1 AND l.score IS NOT NULL`
  ).bind(weekId).all();
  const answers = {};
  for (const r of due) if (/^\d+:\d+$/.test(String(r.score))) answers[r.id] = r.score;
  const res = await resolveAnswers(env, answers);
  const close = await closeWeek(env, weekId);
  return { week_id: weekId, ...res, close };
}

// Live standings (27 Dec): score the cards of a week whose match is over, mid-week, and
// rebuild the marts so the Champions tab can show this week's table. Never closes the week
// and never awards Stars: that stays the Monday job (autoCloseWeek -> closeWeek).
async function scoreFinishedCards(env, weekId) {
  try { await refreshLiveResults(env); } catch (e) { console.error('live results failed', e); }
  const { results: due } = await env.DB.prepare(
    `SELECT c.id, l.score FROM challenges c JOIN challenge_live l ON l.challenge_id = c.id
     WHERE c.week_id = ? AND c.correct_answer IS NULL AND c.type = 'exact_score'
       AND l.final = 1 AND l.score IS NOT NULL`
  ).bind(weekId).all();
  // Rule (owner, 28 Dec): a mid-week update only after the matches have ended. If any card of
  // the week has kicked off and is not final yet, the table does not move tonight; the next
  // midnight takes it. No match the day before means nothing new, so no switch either.
  const playing = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM challenges c LEFT JOIN challenge_live l ON l.challenge_id = c.id
     WHERE c.week_id = ? AND c.correct_answer IS NULL AND c.type = 'exact_score'
       AND c.kickoff_utc IS NOT NULL AND c.kickoff_utc <= ? AND (l.final IS NULL OR l.final = 0)`
  ).bind(weekId, new Date().toISOString()).first();
  if (playing && playing.n > 0) return { week_id: weekId, skipped: 'matches not ended', playing: playing.n };
  const answers = {};
  for (const r of due) if (/^\d+:\d+$/.test(String(r.score))) answers[r.id] = r.score;
  const res = await resolveAnswers(env, answers);
  if (res.resolved > 0) await rebuildMarts(env);
  return { week_id: weekId, ...res };
}

async function closeWeek(env, weekId) {
  const week = await env.DB.prepare('SELECT * FROM weeks WHERE week_id = ?').bind(weekId).first();
  if (!week) return { ok: false, reason: 'week not found' };
  if (week.status === 'closed') return { ok: true, already: true, week_id: weekId };

  // Never award prizes on missing results: a challenge week waits until every
  // card has its answer (resolve-challenges then closes it at once).
  const open = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM challenges WHERE week_id = ? AND correct_answer IS NULL'
  ).bind(weekId).first();
  if (open && open.n > 0) return { ok: false, waiting: true, week_id: weekId, unresolved: open.n };

  // Rebuild marts so champions are current.
  await rebuildMarts(env);

  // Get champions for this week (only prize-eligible users have champion rows).
  const { results: champs } = await env.DB.prepare(
    `SELECT gc.*, u.tg_id FROM gold_champions gc
     JOIN users u ON u.id = gc.user_id
     WHERE gc.week_id = ?
     ORDER BY gc.rank`
  ).bind(weekId).all();

  const prizes = [
    { rank: 1, stars: 100 },
    { rank: 2, stars: 50 },
  ];

  const awarded = [];
  for (const { rank, stars } of prizes) {
    const winner = champs.find(c => c.rank === rank);
    if (!winner) continue;
    await env.DB.prepare(
      `INSERT INTO weekly_prizes (id, week_id, rank, user_id, stars)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(week_id, rank) DO UPDATE SET user_id=excluded.user_id, stars=excluded.stars`
    ).bind(uuid(), weekId, rank, winner.user_id, stars).run();
    awarded.push({ rank, user_id: winner.user_id, username: winner.username, stars });
  }

  await env.DB.prepare(
    "UPDATE weeks SET status = 'closed', published_at = COALESCE(published_at, datetime('now')) WHERE week_id = ?"
  ).bind(weekId).run();

  return { ok: true, week_id: weekId, awarded };
}

// Mirror gold marts → sheet (one-way, read-only export for monitoring).
// Overwrites the Champions + Leaderboard tabs from gold_* on every run.
// These tabs are SINKS — never read back as a source.
const CHAMP_HEADER = ['Week ID', 'User ID', 'Username', 'Total Points', 'Correct Outcomes',
  'Correct Scores', 'Matches Predicted', 'Adjustment Points', 'Last Bet At', 'Rank', 'Computed At'];
const LB_HEADER = ['User ID', 'Username', 'Total Points', 'Correct Outcomes', 'Correct Scores',
  'Weeks Played', 'Weeks Won', 'Computed At'];

async function exportMartsToSheet(env) {
  if (!env.GOOGLE_SA_JSON || !env.SHEETS_SPREADSHEET_ID) {
    throw new Error('Missing GOOGLE_SA_JSON or SHEETS_SPREADSHEET_ID secret');
  }
  const sa = JSON.parse(env.GOOGLE_SA_JSON);
  const token = await getGoogleAccessToken(sa);
  const sid = env.SHEETS_SPREADSHEET_ID;

  const { results: champ } = await env.DB.prepare(
    'SELECT * FROM gold_champions ORDER BY week_id DESC, rank IS NULL, rank').all();
  const { results: lb } = await env.DB.prepare(
    'SELECT * FROM gold_leaderboard ORDER BY total_points DESC, username').all();

  const champRows = [CHAMP_HEADER, ...champ.map(c => [
    c.week_id, c.user_id, c.username, c.total_points, c.correct_outcomes, c.correct_scores,
    c.matches_predicted, c.adjustment_points, c.last_bet_at || '', c.rank, c.computed_at,
  ].map(v => v == null ? '' : String(v)))];
  const lbRows = [LB_HEADER, ...lb.map(l => [
    l.user_id, l.username, l.total_points, l.correct_outcomes, l.correct_scores,
    l.weeks_played, l.weeks_won, l.computed_at,
  ].map(v => v == null ? '' : String(v)))];

  for (const [tab, rows] of [['Champions', champRows], ['Leaderboard', lbRows]]) {
    await appendSheetSnapshot(env, tab, rows[0], rows.slice(1));
  }
  return { ok: true, champions: champ.length, leaderboard: lb.length };
}

// Mirror weekly_prizes → "Prizes" sheet tab (sink).
const PRIZES_HEADER = ['Week ID', 'Rank', 'User ID', 'Username', 'Stars', 'Status', 'Awarded At', 'Paid At', 'Note'];

async function syncPrizesToSheet(env) {
  if (!env.GOOGLE_SA_JSON || !env.SHEETS_SPREADSHEET_ID) {
    throw new Error('Missing GOOGLE_SA_JSON or SHEETS_SPREADSHEET_ID secret');
  }
  const sa = JSON.parse(env.GOOGLE_SA_JSON);
  const token = await getGoogleAccessToken(sa);
  const sid = env.SHEETS_SPREADSHEET_ID;

  const { results: prizes } = await env.DB.prepare(
    `SELECT wp.*, u.username FROM weekly_prizes wp
     LEFT JOIN users u ON u.id = wp.user_id
     ORDER BY wp.week_id DESC, wp.rank`
  ).all();

  const rows = [PRIZES_HEADER, ...prizes.map(p => [
    p.week_id, p.rank, p.user_id, p.username || '', p.stars,
    p.status, p.awarded_at || '', p.paid_at || '', p.note || '',
  ].map(v => v == null ? '' : String(v)))];

  await ensureSheetTab(sid, token, 'Prizes', PRIZES_HEADER);
  await appendSheetSnapshot(env, 'Prizes', PRIZES_HEADER, rows.slice(1));

  return { ok: true, synced: prizes.length, at: new Date().toISOString() };
}

const CHALLENGE_PREDICTIONS_HEADER = [
  'Sync Week', 'Week ID', 'Challenge ID', 'User ID', 'Username', 'Provider',
  'Answer', 'Points Earned', 'Submitted At',
];
const CHALLENGE_RESULTS_HEADER = [
  'Sync Week', 'Week ID', 'Challenge ID', 'Match ID', 'Type', 'Question',
  'Points', 'Correct Answer', 'Resolved At',
];

async function appendSheetSnapshot(env, tab, header, rows) {
  if (!env.GOOGLE_SA_JSON || !env.SHEETS_SPREADSHEET_ID) {
    throw new Error('Missing GOOGLE_SA_JSON or SHEETS_SPREADSHEET_ID secret');
  }
  const sa = JSON.parse(env.GOOGLE_SA_JSON);
  const token = await getGoogleAccessToken(sa);
  const sid = env.SHEETS_SPREADSHEET_ID;
  await ensureSheetTab(sid, token, tab, header);
  if (rows.length) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${sid}/values/${encodeURIComponent(tab + '!A:Z')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      token, 'POST', { majorDimension: 'ROWS', values: rows }
    );
  }
  return { ok: true, tab, appended: rows.length, at: new Date().toISOString() };
}

async function syncChallengePredictionsToSheet(env) {
  const syncWeek = weekBounds(new Date()).week_id;
  const { results } = await env.DB.prepare(
    `SELECT cp.*, c.week_id, u.username, u.provider
     FROM challenge_predictions cp
     JOIN challenges c ON c.id = cp.challenge_id
     LEFT JOIN users u ON u.id = cp.user_id
     ORDER BY c.week_id, cp.created_at, cp.id`
  ).all();
  const rows = results.map(p => [
    syncWeek, p.week_id, p.challenge_id, p.user_id, p.username || '',
    p.provider || '', p.answer, p.points_earned ?? 0, p.created_at || '',
  ].map(v => v == null ? '' : String(v)));
  return appendSheetSnapshot(env, 'Challenge Predictions', CHALLENGE_PREDICTIONS_HEADER, rows);
}

async function syncChallengeResultsToSheet(env) {
  const syncWeek = weekBounds(new Date()).week_id;
  const { results } = await env.DB.prepare(
    `SELECT c.*, m.id AS linked_match_id
     FROM challenges c
     LEFT JOIN matches m ON m.id = c.match_id
     ORDER BY c.week_id, c.id`
  ).all();
  const rows = results.map(c => [
    syncWeek, c.week_id, c.id, c.linked_match_id || '', c.type, c.question,
    c.points, c.correct_answer || '', c.resolved_at || '',
  ].map(v => v == null ? '' : String(v)));
  return appendSheetSnapshot(env, 'Challenge Results', CHALLENGE_RESULTS_HEADER, rows);
}

// Leagues and payments in the Friday sheet copy (owner, 29 Dec 2026). Same style as the other
// tabs: each Friday adds a full copy stamped with its Sync Week. dryRun returns the rows only.
const LEAGUES_HEADER = ['Sync Week', 'League ID', 'Name', 'Season Start Week', 'Members', 'Created At'];
const LEAGUE_MEMBERS_HEADER = ['Sync Week', 'League ID', 'League Name', 'User ID', 'Username', 'TG ID', 'Joined At'];
const PAYMENT_LOG_HEADER = ['Sync Week', 'ID', 'User ID', 'Username', 'TG ID', 'Step', 'Stars', 'Avatar', 'Payload', 'Created At'];
const AVATAR_PURCHASES_HEADER = ['Sync Week', 'ID', 'User ID', 'Username', 'TG ID', 'Stars', 'Avatar', 'Charge ID', 'Payload', 'Purchased At'];

// The avatar code at the end of an invoice payload: premium_<tg>_<ms>[_<code>] (codes may hold "_").
const payloadAvatar = payload => String(payload || '').split('_').slice(3).join('_');

async function syncLeaguesPaymentsToSheet(env, { dryRun = false } = {}) {
  const syncWeek = weekBounds(new Date()).week_id;
  const str = row => row.map(v => v == null ? '' : String(v));
  const { results: leagues } = await env.DB.prepare(
    `SELECT l.*, (SELECT COUNT(*) FROM league_members m WHERE m.league_id = l.id) AS members
     FROM leagues l ORDER BY l.created_at, l.id`).all();
  const { results: members } = await env.DB.prepare(
    `SELECT m.*, l.name AS league_name, u.username, u.tg_id
     FROM league_members m LEFT JOIN leagues l ON l.id = m.league_id LEFT JOIN users u ON u.id = m.user_id
     ORDER BY m.league_id, m.joined_at`).all();
  const { results: plog } = await env.DB.prepare(
    `SELECT p.*, u.username FROM payment_log p LEFT JOIN users u ON u.id = p.user_id ORDER BY p.id`).all();
  const { results: bought } = await env.DB.prepare(
    `SELECT p.*, u.username FROM premium_purchases p LEFT JOIN users u ON u.id = p.user_id ORDER BY p.id`).all();
  const tabs = [
    ['Leagues', LEAGUES_HEADER, leagues.map(l => str([syncWeek, l.id, l.name, l.season_start_week, l.members, l.created_at]))],
    ['League Members', LEAGUE_MEMBERS_HEADER, members.map(m => str([syncWeek, m.league_id, m.league_name, m.user_id, m.username, m.tg_id, m.joined_at]))],
    ['Payment Log', PAYMENT_LOG_HEADER, plog.map(p => str([syncWeek, p.id, p.user_id, p.username, p.tg_id, p.step, p.stars, payloadAvatar(p.payload), p.payload, p.created_at]))],
    ['Avatar Purchases', AVATAR_PURCHASES_HEADER, bought.map(p => str([syncWeek, p.id, p.user_id, p.username, p.tg_id, p.stars_amount, payloadAvatar(p.invoice_payload), p.telegram_payment_charge_id, p.invoice_payload, p.purchased_at]))],
  ];
  if (dryRun) return { ok: true, dry: true, sync_week: syncWeek, tabs: tabs.map(([tab, header, rows]) => ({ tab, header, rows: rows.length, sample: rows.slice(0, 2) })) };
  const out = [];
  for (const [tab, header, rows] of tabs) out.push(await appendSheetSnapshot(env, tab, header, rows));
  return { ok: true, sync_week: syncWeek, tabs: out };
}

async function sheetsFetch(url, token, method, body) {
  const r = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Sheets ${method} ${url} → ${r.status} ${await r.text()}`);
  return r.json();
}

// Build a JWT signed with the SA private key (RS256) and exchange it for an
// OAuth access token scoped to Sheets writes. Uses Web Crypto — no deps.
async function getGoogleAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claim = {
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  };
  const toB64Url = (s) => btoa(s).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const headerEnc = toB64Url(JSON.stringify(header));
  const claimEnc = toB64Url(JSON.stringify(claim));
  const signingInput = `${headerEnc}.${claimEnc}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(signingInput));
  const sig = toB64Url(String.fromCharCode(...new Uint8Array(sigBuf)));
  const jwt = `${signingInput}.${sig}`;

  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!r.ok) throw new Error(`Google token: ${r.status} ${await r.text()}`);
  const { access_token } = await r.json();
  return access_token;
}

function pemToDer(pem) {
  const b64 = pem
    .replace(/-----BEGIN [^-]+-----/, '')
    .replace(/-----END [^-]+-----/, '')
    .replace(/\s+/g, '');
  const bin = atob(b64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf.buffer;
}

// --- Release 2.2: live results (the 90-minute score, 120 minutes after kickoff) ---
const LIVE_AFTER_MS = 120 * 60 * 1000;
const LIVE_WINDOW_MS = 4 * 86400000;   // stop trying four days after kickoff

/** Points for one answer: the card's points for the exact answer; on exact-score cards 1 for the right result. */
function pointsFor(ch, answer, correct) {
  if (answer == null || correct == null) return 0;
  if (String(answer).trim() === String(correct).trim()) return ch.points;
  if (ch.type !== 'exact_score') return 0;
  const sign = (x) => { const m = /^(\d+):(\d+)$/.exec(String(x || '').trim()); return m ? Math.sign(+m[1] - +m[2]) : null; };
  const a = sign(answer), r = sign(correct);
  return a !== null && a === r ? 1 : 0;
}

/** True when an unresolved exact-score card is past kickoff + 120 minutes and inside the window. */
function liveDue(c, nowMs) {
  if (c.correct_answer || !c.source_id || c.type !== 'exact_score') return false;
  const k = parseKickoffUtc(c.kickoff_utc);
  return !!k && nowMs >= k.getTime() + LIVE_AFTER_MS && nowMs <= k.getTime() + LIVE_WINDOW_MS;
}

/** ESPN's score after 90 minutes for one event: first two halves only, so extra time and penalties are left out. */
async function espnScore90(eventId) {
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${encodeURIComponent(eventId)}`);
  if (!r.ok) return null;
  const d = await r.json();
  const comp = d && d.header && d.header.competitions && d.header.competitions[0];
  if (!comp) return null;
  const type = (comp.status && comp.status.type) || {};
  const side = (ha) => (comp.competitors || []).find(t => t.homeAway === ha);
  const goals = (t) => {
    if (!t) return null;
    const ls = t.linescores || [];
    if (ls.length >= 2) return (+ls[0].displayValue || 0) + (+ls[1].displayValue || 0);
    return t.score != null && type.name === 'STATUS_FULL_TIME' ? +t.score : null;
  };
  const h = goals(side('home')), a = goals(side('away'));
  if (h == null || a == null || Number.isNaN(h) || Number.isNaN(a)) return null;
  return { score: `${h}:${a}`, status: type.name || null, final: !!type.completed };
}

/** Fetch the 90-minute score of every card that is due and not yet final. Throttled: one try per card per 5 minutes. */
async function refreshLiveResults(env) {
  const nowMs = Date.now();
  const { results: cands } = await env.DB.prepare(
    `SELECT c.id, c.source_id, c.kickoff_utc, c.type, c.correct_answer, l.final, l.fetched_at
     FROM challenges c LEFT JOIN challenge_live l ON l.challenge_id = c.id
     WHERE c.correct_answer IS NULL AND c.source_id IS NOT NULL AND c.type = 'exact_score'
       AND (l.final IS NULL OR l.final = 0)`
  ).all();
  let fetched = 0;
  for (const c of cands) {
    if (!liveDue(c, nowMs)) continue;
    if (c.fetched_at && nowMs - Date.parse(String(c.fetched_at).replace(' ', 'T') + 'Z') < 5 * 60 * 1000) continue;
    if (fetched >= 12) break;
    fetched++;
    let res = null;
    try { res = await espnScore90(c.source_id); } catch (e) { console.error('espn live', c.source_id, e); }
    await env.DB.prepare(
      `INSERT INTO challenge_live (challenge_id, score, status, final, fetched_at) VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(challenge_id) DO UPDATE SET score = excluded.score, status = excluded.status, final = excluded.final, fetched_at = excluded.fetched_at`
    ).bind(c.id, res ? res.score : null, res ? res.status : null, res && res.final ? 1 : 0).run();
  }
  return { fetched };
}

// --- Competition name for the card's top line (ESPN league name, e.g. "English Premier League") ---
// Cached per isolate and at the edge for a day. The extra "_c=1" keeps this cache entry apart
// from the live-score fetch of the same event, which must never be served from a day-old cache.
const COMPETITION_CACHE = new Map();
async function espnCompetition(eventId) {
  if (!eventId) return null;
  if (COMPETITION_CACHE.has(eventId)) return COMPETITION_CACHE.get(eventId);
  let name = null;
  try {
    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${encodeURIComponent(eventId)}&_c=1`,
      { cf: { cacheTtl: 86400, cacheEverything: true }, signal: AbortSignal.timeout(2500) });
    if (r.ok) {
      const d = await r.json();
      name = (d && d.header && d.header.league && d.header.league.name) || null;
    }
  } catch (e) { /* no name: the card simply shows no top line */ }
  if (name) COMPETITION_CACHE.set(eventId, name);
  return name;
}
