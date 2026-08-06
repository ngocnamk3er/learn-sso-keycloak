import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import keycloak from './keycloak'

function renderError(message: string) {
  createRoot(document.getElementById('root')!).render(
    <div style={{ padding: '2rem', fontFamily: 'sans-serif' }}>
      <h1>Authentication error</h1>
      <p>{message}</p>
    </div>,
  )
}

keycloak
  .init({
    onLoad: 'login-required',
    pkceMethod: 'S256',
  })
  .then((authenticated) => {
    if (!authenticated) {
      renderError('Not authenticated.')
      return
    }

    // Keep the access token fresh; if the refresh token itself has expired, re-login.
    setInterval(() => {
      keycloak.updateToken(30).catch(() => keycloak.login())
    }, 20000)

    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
  .catch((error: unknown) => {
    renderError(`Failed to initialize Keycloak: ${String(error)}`)
  })
