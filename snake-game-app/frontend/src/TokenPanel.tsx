import { useEffect, useState } from 'react'
import keycloak from './keycloak'

function formatCountdown(exp: number | undefined): string {
  if (typeof exp !== 'number') return '—'
  const remaining = Math.round(exp - Date.now() / 1000)
  if (remaining <= 0) return 'expired'
  const m = Math.floor(remaining / 60)
  const s = remaining % 60
  return `${m}m ${s}s`
}

async function copyToClipboard(text: string | undefined) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // clipboard permission denied — ignore
  }
}

interface TokenBlockProps {
  label: string
  token: string | undefined
  parsed: Record<string, unknown> | undefined
}

function TokenBlock({ label, token, parsed }: TokenBlockProps) {
  const expiresIn = formatCountdown(parsed?.exp as number | undefined)

  return (
    <div className="token-block">
      <div className="token-block-header">
        <span className="token-label">{label}</span>
        <span className="token-expiry">expires in {expiresIn}</span>
        <button className="token-copy" onClick={() => copyToClipboard(token)}>
          Copy
        </button>
      </div>
      <div className="token-raw">{token ?? '(none)'}</div>
      <pre className="token-claims">{JSON.stringify(parsed, null, 2)}</pre>
    </div>
  )
}

export default function TokenPanel() {
  const [open, setOpen] = useState(false)
  const [, forceTick] = useState(0)

  // re-render every second so the "expires in" countdown stays live,
  // and to pick up new token values after a background refresh
  useEffect(() => {
    const id = setInterval(() => forceTick((n) => n + 1), 1000)
    return () => clearInterval(id)
  }, [])

  return (
    <div className="token-panel">
      <button className="token-toggle" onClick={() => setOpen((v) => !v)}>
        {open ? 'Hide tokens ▲' : 'Show tokens ▼'}
      </button>
      {open && (
        <div className="token-body">
          <TokenBlock label="Access token" token={keycloak.token} parsed={keycloak.tokenParsed} />
          <TokenBlock
            label="Refresh token"
            token={keycloak.refreshToken}
            parsed={keycloak.refreshTokenParsed}
          />
        </div>
      )}
    </div>
  )
}
