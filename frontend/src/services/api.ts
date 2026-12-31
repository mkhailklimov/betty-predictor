import axios from 'axios'
import WebApp from '@twa-dev/sdk'
import { User, Match, Prediction, LeaderboardEntry, ChampionsResponse, WeekResponse, ChallengesResponse, LeagueResponse, LeagueListItem, LeagueDetail } from '../types'

// Host-based API routing: prod domain → prod Worker, everything else → dev Worker.
// Lets the `dev` branch's preview URL hit the dev API without a separate env var.
function resolveApiBase(): string {
  if (typeof window === 'undefined') return 'http://localhost:8000'
  const host = window.location.hostname
  if (
    host === 'app.bettyscores.com' ||
    host === 'bettyscores.com' ||
    host === 'www.bettyscores.com'
  ) return 'https://api.bettyscores.com'
  if (host.endsWith('.pages.dev')) return 'https://betty-api-dev.mihel-klimm.workers.dev'
  return import.meta.env.VITE_API_URL || 'http://localhost:8000'
}

const API_BASE = resolveApiBase()

const api = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Auth priority:
//   1. tma <initData>  — inside Telegram Mini App (signed by bot token)
//   2. tgauth <json>   — Telegram Login Widget (browser, signed by bot token)
//   3. guest <token>    — guest session (server-issued opaque token)
//   4. Bearer <tg_id>  — legacy dev fallback (ALLOW_LEGACY_AUTH only)
api.interceptors.request.use((config) => {
  const initData = WebApp.initData || ''
  if (initData) {
    config.headers.Authorization = `tma ${initData}`
  } else {
    const widgetAuth = localStorage.getItem('betty_tgauth')
    const guestToken = localStorage.getItem('betty_guest_token')
    if (widgetAuth) {
      config.headers.Authorization = `tgauth ${widgetAuth}`
    } else if (guestToken) {
      config.headers.Authorization = `guest ${guestToken}`
    } else {
      const token = localStorage.getItem('tg_token')
      if (token) config.headers.Authorization = `Bearer ${token}`
    }
  }
  return config
})

// User API
export const userApi = {
  register: (userData: { tg_id: string; username?: string; first_name?: string; last_name?: string; ref_source?: string }) =>
    api.post<User>('/api/user/register', userData),
  getMe: () => api.get<User>('/api/user/me'),
  getProfile: (userId: string) => api.get<User>(`/api/user/${userId}`),
  saveWallet: (ton_address: string) =>
    api.post<{ ok: boolean }>('/api/user/wallet', { ton_address }),
}

// Guest API
export const guestApi = {
  create: (ref?: string) =>
    api.post<User & { guest_token: string }>(`/api/user/guest${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`),
  merge: (guestToken: string, username?: string) =>
    api.post<{ ok: boolean; merged: number; user: User }>('/api/user/merge', { guest_token: guestToken, username }),
  // A nickname (e.g. a YouTube/Facebook name) puts a browser guest in the race for Stars.
  setNickname: (nickname: string) =>
    api.post<{ ok: boolean; nickname: string }>('/api/user/nickname', { nickname }),
}

// Matches API
export const matchesApi = {
  getActive: () => api.get<Match[]>('/api/matches/active'),
  getAll: () => api.get<Match[]>('/api/matches'),
  getById: (matchId: string) => api.get<Match>(`/api/matches/${matchId}`),
}

// Weeks API — the v2 fixture source. The curation sheet publishes into D1 and
// this serves it; the app never talks to Google.
export const weeksApi = {
  getCurrent: () => api.get<WeekResponse>('/api/weeks/current'),
  getNext: () => api.get<WeekResponse>('/api/weeks/next'),
}

// Predictions API
export const predictionsApi = {
  create: (data: {
    match_id: string
    prediction_type: '1' | 'X' | '2'
    // null = an outcome-only bet (no exact score). The worker stores predicted_score
    // as nullable and scores such a bet on the outcome alone.
    predicted_score?: { home: number; away: number } | null
  }) => api.post<Prediction>('/api/predictions', data),
  getUserPredictions: (userId: string) => api.get<Prediction[]>(`/api/predictions/user/${userId}`),
  getMyPredictions: () => api.get<Prediction[]>('/api/predictions/me'),
  getMatchPredictions: (matchId: string) => api.get<Prediction[]>(`/api/predictions/match/${matchId}`),
}

// Leaderboard API
export const leaderboardApi = {
  getWeekly: (week?: number) =>
    api.get<LeaderboardEntry[]>(week ? `/api/leaderboard?week=${week}` : '/api/leaderboard'),
  getOverall: () => api.get<LeaderboardEntry[]>('/api/leaderboard/overall'),
}

// Champions API — official weekly results from the Betty_Master_Data "Champions" tab.
export const championsApi = {
  getLastRound: (week?: string) =>
    api.get<ChampionsResponse>(week ? `/api/champions?week=${week}` : '/api/champions'),
  // this week's table while it is played, scored nightly at 00:00 Belgrade time
  getLive: () => api.get<ChampionsResponse>('/api/champions?live=1'),
}

// Leagues API: a channel's own table (join link startapp=league_<id>)
export const leagueApi = {
  join: (league: string) =>
    api.post<{ ok: boolean; league_id: string; name: string; joined: boolean }>('/api/league/join', { league }),
  getMine: () => api.get<LeagueResponse>('/api/league/me'),
  list: () => api.get<{ my_league: string | null; leagues: LeagueListItem[] }>('/api/leagues'),
  get: (id: string) => api.get<LeagueDetail>(`/api/leagues/${id}`),
}

// Payments API
export const paymentsApi = {
  // team_code: the crest picked before paying; the server sets it once the payment arrives.
  createStarsInvoice: (team_code?: string) =>
    api.post<{ invoice_url: string; payload: string }>('/api/payments/create-stars-invoice', team_code ? { team_code } : {}),
  // how the payment window closed (payment log, release 2.2)
  reportStatus: (payload: string, status: string) =>
    api.post<{ ok: boolean }>('/api/payments/status', { payload, status }),
  setFavTeam: (team_code: string) =>
    api.post<{ ok: boolean; fav_team: string }>('/api/user/fav-team', { team_code }),
}

// Challenges API (v2.1)
export const challengesApi = {
  getCurrent: () => api.get<ChallengesResponse>('/api/challenges/current'),
  predict: (challengeId: string, answer: string) =>
    api.post<{ ok: boolean; challenge_id: string; answer: string }>(
      `/api/challenges/${challengeId}/predict`, { answer }
    ),
}

// Rewards API
export const rewardsApi = {
  getEarned: (userId: string) => api.get(`/api/rewards/${userId}`),
  claimRewards: () => api.post('/api/rewards/claim', {}),
}

export default api

// Facebook / Google login for browser players (31 Dec 2026)
export const authApi = {
  config: () => api.get<{ facebook_app_id: string | null; google_client_id: string | null }>('/api/auth/config'),
  social: (provider: string, code: string, redirect_uri: string) =>
    api.post<{ ok: boolean; switched: boolean; guest_token: string; username: string; provider: string }>(
      '/api/user/social', { provider, code, redirect_uri }),
}
