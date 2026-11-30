import React from 'react'
import '../styles/App.css'

type Page = 'champions' | 'matches' | 'leaderboard' | 'league' | 'rules'

interface NavigationProps {
  currentPage: Page
  onPageChange: (page: Page) => void
}

export const Navigation: React.FC<NavigationProps> = ({ currentPage, onPageChange }) => {
  return (
    <nav className="navigation">
      <button
        className={`nav-button ${currentPage === 'matches' ? 'active' : ''}`}
        onClick={() => onPageChange('matches')}
      >
        <span className="icon">&#9917;</span>
        <span className="label">Play</span>
      </button>
      <button
        className={`nav-button ${currentPage === 'champions' ? 'active' : ''}`}
        onClick={() => onPageChange('champions')}
      >
        <span className="icon">&#127942;</span>
        <span className="label">Champions</span>
      </button>
      <button
        className={`nav-button ${currentPage === 'leaderboard' ? 'active' : ''}`}
        onClick={() => onPageChange('leaderboard')}
      >
        <span className="icon">&#11088;</span>
        <span className="label">Hall of Fame</span>
      </button>
      <button
        className={`nav-button ${currentPage === 'league' ? 'active' : ''}`}
        onClick={() => onPageChange('league')}
      >
        <span className="icon">&#128737;&#65039;</span>
        <span className="label">Leagues</span>
      </button>
      <button
        className={`nav-button ${currentPage === 'rules' ? 'active' : ''}`}
        onClick={() => onPageChange('rules')}
      >
        <span className="icon">&#128214;</span>
        <span className="label">Rules</span>
      </button>
    </nav>
  )
}
