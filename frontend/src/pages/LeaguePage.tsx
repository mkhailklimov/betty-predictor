import React, { useEffect, useState } from 'react'
import WebApp from '@twa-dev/sdk'
import { leagueApi } from '../services/api'
import { LeagueDetail, LeagueListItem, LeagueRow } from '../types'
import { getAvatar } from '../data/avatars'
import '../styles/LeaderboardPage.css'
import '../styles/LeaguePage.css'

const BOT_APP_URL = 'https://t.me/bettyscores_bot/app'
const TOP_N = 20
const CREST_VERSION = '2026-11-26b'

// Week ids are ISO weeks ("2026_49"): Monday of that week, e.g. "Mon 30 Nov".
export function weekStartLabel(weekId: string): string {
  const [y, w] = weekId.split('_').map(Number)
  if (!y || !w) return weekId
  const jan4 = new Date(Date.UTC(y, 0, 4))
  const monday = new Date(jan4)
  monday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + (w - 1) * 7)
  return monday.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}

function seasonStarted(weekId: string): boolean {
  const [y, w] = weekId.split('_').map(Number)
  const jan4 = Date.UTC(y, 0, 4)
  const day = (new Date(jan4).getUTCDay() + 6) % 7
  return Date.now() >= jan4 + ((w - 1) * 7 - day) * 86400000
}

// The league's crest, if it has one: public/leagues/<id>.png (hidden when missing).
const Crest: React.FC<{ id: string; className: string }> = ({ id, className }) => (
  <img
    className={className}
    src={`/leagues/${id}.png?v=${CREST_VERSION}`}
    alt=""
    onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden' }}
  />
)

const players = (n: number) => `${n} ${n === 1 ? 'player' : 'players'}`

// Leagues tab (30 Nov): every player sees every league and its table; joining is by invitation.
export const LeaguePage: React.FC = () => {
  const [leagues, setLeagues] = useState<LeagueListItem[] | null>(null)
  const [openId, setOpenId] = useState<string | null>(() => {
    // set by App after a player joined with a league link
    try {
      const id = sessionStorage.getItem('betty_open_league')
      if (id) sessionStorage.removeItem('betty_open_league')
      return id
    } catch {
      return null
    }
  })
  const [detail, setDetail] = useState<LeagueDetail | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    leagueApi.list()
      .then(({ data }) => setLeagues(data.leagues))
      .catch((e) => {
        console.error('Error loading leagues:', e)
        setError(true)
        setLeagues([])
      })
  }, [])

  useEffect(() => {
    if (!openId) { setDetail(null); return }
    setDetail(null)
    leagueApi.get(openId)
      .then(({ data }) => setDetail(data))
      .catch((e) => {
        console.error('Error loading league:', e)
        setOpenId(null)
      })
  }, [openId])

  const spinner = (
    <div className="leaderboard-page loading">
      <div className="spinner"></div>
    </div>
  )

  // ----- one league: crest, table, invitation -----
  if (openId) {
    if (!detail) return spinner
    const { league, table } = detail
    const visible = table.slice(0, TOP_N)
    const myRow = table.slice(TOP_N).find((r) => r.is_me)
    const started = seasonStarted(league.season_start_week)
    const startLabel = weekStartLabel(league.season_start_week)

    const invite = () => {
      const link = `${BOT_APP_URL}?startapp=league_${league.id}`
      const text = `Join me in the ${league.name} on Betty Scores: predict the scores, climb our table and win Telegram Stars.`
      const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`
      try {
        WebApp.openTelegramLink(share)
      } catch {
        window.open(share, '_blank')
      }
    }

    const renderRow = (r: LeagueRow) => {
      const avatar = getAvatar(r.fav_team)
      return (
        <div key={r.user_id} className={`table-row ${r.rank <= 3 && r.points > 0 ? 'top-' + r.rank : ''} ${r.is_me ? 'is-me' : ''}`}>
          <div className="col rank"><span className="rank-num">{r.rank}</span></div>
          <div className="col player">
            {avatar && <img className="row-flag" src={avatar.src} alt={avatar.name} />}
            {r.username}
          </div>
          <div className="col lg-num">{r.weeks_played}</div>
          <div className="col lg-num">{r.correct_results}</div>
          <div className="col lg-num lg-exact">{r.exact_scores}</div>
          <div className="col lg-pts">{r.points}</div>
        </div>
      )
    }

    return (
      <div className="leaderboard-page league-page">
        <button className="league-back" onClick={() => setOpenId(null)}>&larr; All leagues</button>
        <div className="page-header">
          <Crest id={league.id} className="league-crest" />
          <h1>{league.name}</h1>
          <p className="league-sub">
            {players(league.members)}
            {' · '}
            {started ? `Season from ${startLabel}` : `Season starts ${startLabel}`}
          </p>
        </div>

        {!started && detail.my_status === 'member' && (
          <p className="league-note">
            Points from the week of {startLabel} count for the league. Invite your friends before the start.
          </p>
        )}

        <div className="leaderboard-table league-table">
          <div className="table-header">
            <div className="col rank">#</div>
            <div className="col player">Player</div>
            <div className="col lg-num">Week</div>
            <div className="col lg-num">Results</div>
            <div className="col lg-num lg-exact">Exact score</div>
            <div className="col lg-pts">Points</div>
          </div>
          <div className="table-body">
            {visible.map(renderRow)}
            {myRow && (
              <>
                <div className="table-gap">&middot;&middot;&middot;</div>
                {renderRow(myRow)}
              </>
            )}
          </div>
        </div>

        <p className="league-legend">
          Week = weeks played, Results = correct results (1 point), Exact score = exact scores (3 points).
          League players still play for the weekly 100 and 50 Stars with everyone.
        </p>

        {detail.my_status === 'member' ? (
          <div className="premium-zone">
            <button className="premium-btn" onClick={invite}>Invite friends to the league</button>
          </div>
        ) : (
          <p className="league-note league-join-note">
            {detail.my_status === 'other_league'
              ? 'You already play in another league. One league per player.'
              : `Joining is by invitation: ask ${league.admin_name || 'the league admin'} or a league player for the league link.`}
          </p>
        )}
      </div>
    )
  }

  // ----- all leagues -----
  if (!leagues) return spinner

  return (
    <div className="leaderboard-page league-page">
      <div className="page-header">
        <h1>Leagues</h1>
        <p className="league-sub">Tables of channels and groups. Same matches, same weekly Stars.</p>
      </div>

      {leagues.length === 0 ? (
        <div className="empty-state">
          <p className="empty-title">{error ? 'Could not load the leagues' : 'No leagues yet'}</p>
          <p className="empty-text">{error ? 'Please try again in a moment.' : 'The first league opens soon.'}</p>
        </div>
      ) : (
        <div className="league-list">
          {leagues.map((l) => (
            <button key={l.id} className="league-card" onClick={() => setOpenId(l.id)}>
              <Crest id={l.id} className="league-card__crest" />
              <span className="league-card__text">
                <span className="league-card__name">{l.name}</span>
                <span className="league-card__meta">
                  {players(l.members)}
                  {l.my_status === 'member' && <span className="league-card__mine">Your league</span>}
                </span>
              </span>
              <span className="league-card__arrow">&rsaquo;</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
