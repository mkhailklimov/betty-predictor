import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { paymentsApi } from '../services/api'
import { AVATAR_LIST, getAvatar } from '../data/avatars'
import '../styles/FlagPickerModal.css'

type Tab = 'nation' | 'epl' | 'club'

interface Props {
  current?: string | null
  onPicked: (code: string) => void
  onClose: () => void
  // Pick first, pay after (22 Dec): a player without an avatar chooses a crest, sees it,
  // then pays. The tile only marks the choice; onBuy opens the Stars payment.
  onBuy?: (code: string) => void
  buyBusy?: boolean
  buyError?: string | null
}

export const FlagPickerModal: React.FC<Props> = ({ current, onPicked, onClose, onBuy, buyBusy, buyError }) => {
  const [chosen, setChosen] = useState<string | null>(null)
  const chosenAvatar = getAvatar(chosen)
  const [picking, setPicking] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>(() => { const g = getAvatar(current)?.group; return g && g !== 'special' ? g : 'nation' })
  const [query, setQuery] = useState('')

  const q = query.trim().toLowerCase()
  const shown = AVATAR_LIST.filter(
    (a) => a.group === tab && (!q || a.name.toLowerCase().includes(q) || a.code.toLowerCase().includes(q))
  )

  const select = async (code: string) => {
    if (onBuy) { setChosen(code); return }
    setPicking(code)
    setError(null)
    try {
      await paymentsApi.setFavTeam(code)
      onPicked(code)
    } catch (e: unknown) {
      console.error('setFavTeam failed:', e)
      setError("Couldn't save. Try again.")
      setPicking(null)
    }
  }

  // Rendered on <body>: inside the page it sat under the bottom menu, which hid the pay bar.
  return createPortal(
    <div className="flag-modal__backdrop" onClick={onClose}>
      <div className="flag-modal" onClick={(e) => e.stopPropagation()}>
        <div className="flag-modal__header">
          <h2>Pick your avatar</h2>
          <button className="flag-modal__close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <p className="flag-modal__hint">
          {onBuy
            ? 'Tap a crest to try it on. It appears next to your name in the Hall of Fame and your leagues.'
            : 'Your avatar appears next to your name in the Hall of Fame.'}
        </p>
        <div className="flag-modal__tabs">
          <button
            className={`flag-modal__tab ${tab === 'nation' ? 'flag-modal__tab--active' : ''}`}
            onClick={() => setTab('nation')}
          >
            Nations
          </button>
          <button
            className={`flag-modal__tab ${tab === 'epl' ? 'flag-modal__tab--active' : ''}`}
            onClick={() => setTab('epl')}
          >
            Premier League
          </button>
          <button
            className={`flag-modal__tab ${tab === 'club' ? 'flag-modal__tab--active' : ''}`}
            onClick={() => setTab('club')}
          >
            Europe
          </button>
        </div>
        {tab === 'nation' && (
          <input
            className="flag-modal__search"
            type="search"
            placeholder="Search country"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        <div className="flag-modal__grid">
          {shown.map((a) => {
            const isCurrent = a.code === (onBuy ? chosen : current)
            const isLoading = picking === a.code
            return (
              <button
                key={a.code}
                className={`flag-tile ${isCurrent ? 'flag-tile--current' : ''}`}
                onClick={() => select(a.code)}
                disabled={picking !== null || !!buyBusy}
                title={a.name}
              >
                <img src={a.src} alt={a.name} loading="lazy" />
                <span className="flag-tile__code">{isLoading ? '…' : a.name}</span>
              </button>
            )
          })}
          {shown.length === 0 && <p className="flag-modal__empty">No match</p>}
        </div>
        {error && <p className="flag-modal__error">{error}</p>}
        {onBuy && (
          <div className="flag-modal__buy">
            {chosenAvatar ? (
              <>
                <img className="flag-modal__buy-crest" src={chosenAvatar.src} alt={chosenAvatar.name} />
                <div className="flag-modal__buy-text">
                  <span className="flag-modal__buy-name">{chosenAvatar.name}</span>
                  <span className="flag-modal__buy-note">One-time, yours for good</span>
                </div>
                <button className="flag-modal__buy-btn" onClick={() => onBuy(chosenAvatar.code)} disabled={!!buyBusy}>
                  {buyBusy ? 'Opening...' : 'Get it for 50 Stars'}
                </button>
              </>
            ) : (
              <span className="flag-modal__buy-note">Choose a crest above</span>
            )}
          </div>
        )}
        {onBuy && buyError && <p className="flag-modal__error">{buyError}</p>}
      </div>
    </div>,
    document.body,
  )
}
