import { useCallback, useState } from 'react'
import keycloak from './keycloak'
import SnakeGame from './SnakeGame'
import Leaderboard from './Leaderboard'
import TokenPanel from './TokenPanel'
import './App.css'

const API_URL = import.meta.env.VITE_API_URL as string

function App() {
  const [submitMessage, setSubmitMessage] = useState<string | null>(null)
  const [leaderboardVersion, setLeaderboardVersion] = useState(0)

  const username = keycloak.tokenParsed?.preferred_username as string | undefined

  const handleGameOver = useCallback(async (score: number) => {
    setSubmitMessage(null)
    try {
      await keycloak.updateToken(10)
      const response = await fetch(`${API_URL}/scores`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${keycloak.token}`,
        },
        body: JSON.stringify({ score }),
      })
      if (!response.ok) throw new Error(`Failed to submit score (${response.status})`)
      setSubmitMessage(`Score ${score} saved!`)
      setLeaderboardVersion((v) => v + 1)
    } catch (err) {
      setSubmitMessage(err instanceof Error ? err.message : 'Failed to submit score')
    }
  }, [])

  return (
    <div className="app">
      <header className="app-header">
        <h1>Snake</h1>
        <div className="user-bar">
          <span>
            Signed in as <strong>{username}</strong>
          </span>
          <button onClick={() => keycloak.login({ action: 'UPDATE_PASSWORD' })}>
            Change password
          </button>
          <button onClick={() => keycloak.logout({ redirectUri: window.location.origin })}>
            Log out
          </button>
        </div>
      </header>

      <main className="layout">
        <SnakeGame onGameOver={handleGameOver} />
        <Leaderboard apiUrl={API_URL} refreshKey={leaderboardVersion} />
      </main>

      {submitMessage && <p className="submit-message">{submitMessage}</p>}

      <TokenPanel />
    </div>
  )
}

export default App
