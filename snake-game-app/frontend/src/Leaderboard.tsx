import { useEffect, useState } from 'react'

interface ScoreEntry {
  username: string
  score: number
  created_at: string
}

interface LeaderboardProps {
  apiUrl: string
  refreshKey: number
}

export default function Leaderboard({ apiUrl, refreshKey }: LeaderboardProps) {
  const [scores, setScores] = useState<ScoreEntry[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(`${apiUrl}/scores/leaderboard`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load leaderboard (${res.status})`)
        return res.json() as Promise<ScoreEntry[]>
      })
      .then((data) => {
        if (!cancelled) setScores(data)
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load leaderboard')
        }
      })
    return () => {
      cancelled = true
    }
  }, [apiUrl, refreshKey])

  return (
    <aside className="leaderboard">
      <h2>Leaderboard</h2>
      {error && <p className="error">{error}</p>}
      <ol>
        {scores.map((entry, i) => (
          <li key={`${entry.username}-${entry.created_at}-${i}`}>
            <span>{entry.username}</span>
            <span>{entry.score}</span>
          </li>
        ))}
        {scores.length === 0 && !error && <li className="empty">No scores yet</li>}
      </ol>
    </aside>
  )
}
