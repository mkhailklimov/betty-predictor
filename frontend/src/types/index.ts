export interface User {
  id: string
  tg_id: string
  username?: string
  is_premium?: boolean | number
  fav_team?: string | null
  points: number
  predictions_count: number
}

export interface Match {
  id: string
  home_team: string
  away_team: string
  date: string
  time?: string
  round?: string
  status: 'upcoming' | 'live' | 'finished'
  home_score?: number
  away_score?: number
}

// A row of the v2 `matches` table as served by /api/weeks/*. Superset of Match:
// the provenance and art columns migration 0004 added.
export interface ApiMatch extends Match {
  week_id?: string
  match_date_utc?: string
  league?: string
  source?: string
  source_id?: string
  crest_home?: string | null
  crest_away?: string | null
  code_home?: string | null
  code_away?: string | null
}

export interface WeekResponse {
  week_id: string
  starts_at: string
  ends_at: string
  status: 'draft' | 'published' | 'closed'
  published_at: string | null
  matches: ApiMatch[]
}

export interface Prediction {
  id: string
  user_id: string
  match_id: string
  prediction_type: '1' | 'X' | '2'
  predicted_score?: {
    home: number
    away: number
  }
  created_at: string
  match?: Match
}

export interface LeaderboardEntry {
  rank: number
  user_id: string
  username: string
  points: number
  correct_predictions: number
  correct_scores: number
  weeks_won?: number
  weeks_played?: number
  stars_earned?: number
  grams?: number
  is_premium?: boolean
  fav_team?: string | null
  league_name?: string | null
}

export interface ChampionEntry {
  rank: number
  user_id: string
  username: string
  points: number
  correct_predictions: number
  correct_scores: number
  matches_predicted: number
  week_id: string
  ton_earned: number
  league_name?: string | null
}

export interface League {
  id: string
  name: string
  season_start_week: string
  members: number
}

export interface LeagueRow {
  rank: number
  user_id: string
  username: string
  fav_team: string | null
  is_premium: boolean
  weeks_played: number
  points: number
  correct_results: number
  exact_scores: number
  is_me: boolean
}

export interface LeagueResponse {
  league: League | null
  table: LeagueRow[]
}

// Leagues list (30 Nov): every player sees every league; joining is by invitation.
export type LeagueStatus = 'member' | 'other_league' | 'pending' | 'none'

export interface LeagueListItem extends League {
  my_status: LeagueStatus
  is_admin: boolean
}

export interface LeagueDetail {
  league: League & { admin_name: string | null }
  table: LeagueRow[]
  my_status: LeagueStatus
  my_league: string | null
  is_admin: boolean
}

export interface ChampionsResponse {
  week_id: string | null
  results: ChampionEntry[]
  // live view only (?live=1)
  live?: boolean
  scored?: number
  total?: number
  updated_at?: string | null
}

export interface WeeklyReward {
  user_id: string
  week: number
  points: number
  ton_amount: number
  status: 'pending' | 'claimed'
  claimed_at?: string
}

// v2.1 Challenges
export type ChallengeType = 'exact_score' | 'will_score' | 'will_win' | 'over_under' | 'clean_sheet' | 'first_to_score'

export interface Challenge {
  id: string
  week_id: string
  match_id: string | null
  type: ChallengeType
  question: string
  options: string[]  // ["Yes","No"] or ["Over","Under"] or ["reels"]
  points: number
  correct_answer: string | null
  resolved_at: string | null
  created_at: string
  my_prediction: { challenge_id: string; answer: string; points_earned: number } | null
  /** Release 2.2: the 90-minute score, 120 minutes after kickoff (official once the week is scored). */
  result?: { score: string; official: boolean; my_points: number | null } | null
  /** UTC kickoff; predictions close at this moment. Null for legacy rows with no time. */
  kickoff_utc: string | null
  /** Server's view of the lock at response time; the client re-checks on a timer. */
  locked: boolean
  /** "Home vs Away" label, independent of a linked match row. */
  fixture: string | null
  /** Competition name from ESPN, e.g. "English Premier League" (card top line). */
  competition?: string | null
  home_team?: string | null
  away_team?: string | null
  /** ESPN event id for challenges published from bronze_fixtures (week 42 on). */
  source_id?: string | null
  match: {
    home_team: string
    away_team: string
    crest_home: string | null
    crest_away: string | null
    code_home: string | null
    code_away: string | null
    league: string | null
  } | null
}

export interface ChallengesResponse {
  week_id: string
  starts_at: string
  ends_at: string
  /** Server clock at response time, used to correct a skewed device clock. */
  server_time?: string
  challenges: Challenge[]
}
