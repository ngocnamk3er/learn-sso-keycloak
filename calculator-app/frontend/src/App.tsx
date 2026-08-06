import { useState } from 'react'
import keycloak from './keycloak'
import TokenPanel from './TokenPanel'
import './App.css'

const API_URL = import.meta.env.VITE_API_URL as string

type Operation = 'add' | 'subtract' | 'multiply' | 'divide'

function App() {
  const [a, setA] = useState('0')
  const [b, setB] = useState('0')
  const [operation, setOperation] = useState<Operation>('add')
  const [result, setResult] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const username = keycloak.tokenParsed?.preferred_username as string | undefined

  async function calculate() {
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      await keycloak.updateToken(10)
      const response = await fetch(`${API_URL}/calculate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${keycloak.token}`,
        },
        body: JSON.stringify({ a: Number(a), b: Number(b), operation }),
      })
      if (!response.ok) {
        const body = await response.json().catch(() => ({}))
        throw new Error(body.detail ?? `Request failed with status ${response.status}`)
      }
      const data = await response.json()
      setResult(data.result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Calculator</h1>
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

      <main className="calculator">
        <div className="field-row">
          <input
            type="number"
            value={a}
            onChange={(e) => setA(e.target.value)}
            aria-label="First number"
          />
          <select value={operation} onChange={(e) => setOperation(e.target.value as Operation)}>
            <option value="add">+</option>
            <option value="subtract">−</option>
            <option value="multiply">×</option>
            <option value="divide">÷</option>
          </select>
          <input
            type="number"
            value={b}
            onChange={(e) => setB(e.target.value)}
            aria-label="Second number"
          />
        </div>

        <button className="calculate-btn" onClick={calculate} disabled={loading}>
          {loading ? 'Calculating…' : '='}
        </button>

        {result !== null && <p className="result">Result: {result}</p>}
        {error && <p className="error">{error}</p>}
      </main>

      <TokenPanel />
    </div>
  )
}

export default App
