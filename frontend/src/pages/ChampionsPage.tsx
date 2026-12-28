import React, { useEffect, useState } from 'react'
import { championsApi } from '../services/api'
import { ChampionEntry, ChampionsResponse } from '../types'
import '../styles/ChampionsPage.css'

type View = 'last' | 'live'

export const ChampionsPage: React.FC = () => {
  const [last, setLast] = useState<ChampionsResponse | null>(null)
  const [live, setLive] = useState<ChampionsResponse | null>(null)
  const [view, setView] = useState<View>('last')
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const loadResults = async () => {
      try {
        setIsLoading(true)
        const [lastRes, liveRes] = await Promise.allSettled([championsApi.getLastRound(), championsApi.getLive()])
        if (lastRes.status === 'fulfilled') setLast(lastRes.value.data)
        if (liveRes.status === 'fulfilled') {
          setLive(liveRes.value.data)
          // Live mode (27 Dec): once a match of this week is scored, open on this week's table.
          const lastWeek = lastRes.status === 'fulfilled' ? lastRes.value.data.week_id : null
          if ((liveRes.value.data.scored || 0) > 0 && liveRes.value.data.week_id !== lastWeek) setView('live')
        }
      } catch (error) {
        console.error('Error loading results:', error)
      } finally {
        setIsLoading(false)
      }
    }
    loadResults()
  }, [])

  const isLive = view === 'live'
  const data = isLive ? live : last
  // nothing scored yet this week: a table of zeros says nothing, show the empty note instead
  const results: ChampionEntry[] = isLive && !(live?.scored) ? [] : data?.results || []
  const weekId = data?.week_id || null

  if (isLoading) {
    return (
      <div className="champions-page loading">
        <div className="spinner"></div>
      </div>
    )
  }

  return (
    <div className="champions-page">
      <div className="page-header">
        <h1>{isLive ? 'This Week, Live' : 'Last Round Results'}</h1>
        {weekId && (
          <p className="page-subtitle">
            Week {weekId.replace('_', ' · ')}
            {isLive && ` · ${live?.scored || 0} of ${live?.total || 0} matches scored`}
          </p>
        )}
      </div>

      <div className="champ-toggle" role="tablist">
        <button role="tab" aria-selected={!isLive} className={`champ-toggle__btn ${!isLive ? 'champ-toggle__btn--on' : ''}`} onClick={() => setView('last')}>
          Last round
        </button>
        <button role="tab" aria-selected={isLive} className={`champ-toggle__btn ${isLive ? 'champ-toggle__btn--on' : ''}`} onClick={() => setView('live')}>
          <span className="champ-toggle__dot" aria-hidden="true" /> This week
        </button>
      </div>
      {isLive && (
        <p className="champ-live-note">The table updates at 00:00 CET after a match day, once all of that day's matches have ended. Stars are awarded when the week closes on Monday.</p>
      )}

      {results.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">&#127942;</div>
          <p className="empty-title">{isLive ? 'No matches scored yet' : 'No results yet'}</p>
          <p className="empty-text">
            {isLive
              ? 'The live table starts at 00:00 CET after the first match day of the week, once its matches have ended.'
              : 'Weekly results appear here once the round\'s matches are played and scored.'}
          </p>
        </div>
      ) : (
        <div className="results-table">
          <div className="table-header">
            <div className="col rank">#</div>
            <div className="col player">Player</div>
            <div className="col num">Results</div>
            <div className="col num">Exact score</div>
            <div className="col num">Points</div>
            {!isLive && <div className="col num stars-col">&#11088;</div>}
          </div>
          <div className="table-body">
            {results.map((entry) => (
              <div key={entry.user_id} className={`table-row ${entry.rank <= 3 ? 'top-' + entry.rank : ''}`}>
                <div className="col rank">
                  {entry.rank === 1 && <span className="medal">&#129351;</span>}
                  {entry.rank === 2 && <span className="medal">&#129352;</span>}
                  {entry.rank === 3 && <span className="medal">&#129353;</span>}
                  {entry.rank > 3 && <span className="rank-num">{entry.rank}</span>}
                </div>
                <div className="col player">
                  {entry.username}
                  {entry.league_name && <span className="league-tag">{entry.league_name}</span>}
                </div>
                <div className="col num">{entry.correct_predictions}</div>
                <div className="col num">{entry.correct_scores}</div>
                <div className="col num total">{entry.points}</div>
                {!isLive && <div className="col num stars-col stars-bold">{(entry as any).stars_earned || 0}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
