import React from 'react'
import { authApi } from '../services/api'
import '../styles/SocialLogin.css'

// Facebook / Google login for browser players (31 Dec 2026). Redirect flow, no pop-ups,
// so it also works inside the Facebook and YouTube app browsers. The provider sends the
// player back to <site>/auth/<provider>; SocialCallback finishes the login there.
const STATE_KEY = 'betty_social_state'

type Provider = 'facebook' | 'google'
let configCache: Promise<{ facebook_app_id: string | null; google_client_id: string | null }> | null = null
const loadConfig = () => {
  if (!configCache) configCache = authApi.config().then((r) => r.data).catch(() => ({ facebook_app_id: null, google_client_id: null }))
  return configCache
}

const redirectUri = (p: Provider) => `${window.location.origin}/auth/${p}`

function startLogin(p: Provider, clientId: string, league: string | null) {
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36)
  try { localStorage.setItem(STATE_KEY, JSON.stringify({ state, provider: p, league })) } catch {}
  const q = new URLSearchParams(
    p === 'facebook'
      ? { client_id: clientId, redirect_uri: redirectUri(p), state, response_type: 'code', scope: 'public_profile' }
      : { client_id: clientId, redirect_uri: redirectUri(p), state, response_type: 'code', scope: 'openid profile', prompt: 'select_account' }
  )
  window.location.href = p === 'facebook'
    ? `https://www.facebook.com/v21.0/dialog/oauth?${q}`
    : `https://accounts.google.com/o/oauth2/v2/auth?${q}`
}

const FbIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#fff" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H7.9v3h2.6V21h3z"/></svg>
)
const GoogleIcon = () => (
  <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.8 6.1C12.3 13.6 17.7 9.5 24 9.5z"/>
    <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.5 5.8c4.4-4 6.8-10 6.8-17.2z"/>
    <path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.8-6.1z"/>
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.7-4.1-13.6-9.8l-7.8 6.1C6.6 42.6 14.6 48 24 48z"/>
  </svg>
)

export const SocialLoginButtons: React.FC<{ league?: string | null }> = ({ league = null }) => {
  const [cfg, setCfg] = React.useState<{ facebook_app_id: string | null; google_client_id: string | null } | null>(null)
  React.useEffect(() => { loadConfig().then(setCfg) }, [])
  if (!cfg || (!cfg.facebook_app_id && !cfg.google_client_id)) return null
  return (
    <div className="social-login">
      {cfg.facebook_app_id && (
        <button type="button" className="social-login__btn social-login__btn--fb"
          onClick={() => startLogin('facebook', cfg.facebook_app_id!, league)}>
          <FbIcon /> Continue with Facebook
        </button>
      )}
      {cfg.google_client_id && (
        <button type="button" className="social-login__btn social-login__btn--google"
          onClick={() => startLogin('google', cfg.google_client_id!, league)}>
          <GoogleIcon /> Continue with Google
        </button>
      )}
      <div className="social-login__or">or type a name</div>
    </div>
  )
}

export const isSocialCallback = () => /^\/auth\/(facebook|google)\/?$/.test(window.location.pathname)

// Shown at <site>/auth/<provider>: finishes the login, then reloads the site (with the league link).
export const SocialCallback: React.FC = () => {
  const [error, setError] = React.useState<string | null>(null)
  React.useEffect(() => {
    let stopped = false
    const provider = window.location.pathname.split('/')[2] as Provider
    const params = new URLSearchParams(window.location.search)
    let saved: { state?: string; provider?: string; league?: string | null } = {}
    try { saved = JSON.parse(localStorage.getItem(STATE_KEY) || '{}') } catch {}
    const back = saved.league ? `/?league=${encodeURIComponent(saved.league)}` : '/'
    if (params.get('error') || !params.get('code')) { setError('Login was cancelled.'); return }
    if (!saved.state || saved.state !== params.get('state') || saved.provider !== provider) {
      setError('Login expired, please try again.'); return
    }
    const finish = async (attempt: number) => {
      if (stopped) return
      if (!localStorage.getItem('betty_guest_token')) { // the guest session is made by the page, wait for it
        if (attempt < 20) setTimeout(() => finish(attempt + 1), 500)
        else setError('Could not start your session, please try again.')
        return
      }
      try {
        const { data } = await authApi.social(provider, params.get('code')!, redirectUri(provider))
        try {
          localStorage.setItem('betty_guest_token', data.guest_token)
          localStorage.setItem('betty_guest_nickname', data.username)
          localStorage.removeItem(STATE_KEY)
        } catch {}
        window.location.replace(back)
      } catch (e: any) {
        setError(e?.response?.data?.detail || 'Login failed, please try again.')
      }
    }
    finish(0)
    return () => { stopped = true }
  }, [])
  let back = '/'
  try { const s = JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); if (s.league) back = `/?league=${encodeURIComponent(s.league)}` } catch {}
  return (
    <div className="nick-bar nick-bar--done">
      {error ? (<>{error} <a className="social-login__back" href={back}>Back to Betty</a></>) : 'Signing you in...'}
    </div>
  )
}
