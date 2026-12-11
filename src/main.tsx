import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './app/App'
import { AppProviders } from './app/AppProviders'
import { ErrorBoundary } from './components/shell/ErrorBoundary'
import { requestPersistentStorage } from './features/backup'
import './styles/global.css'
import { installErrorLogger } from './components/diagnostics/errorLog'
import { watchHardwareKeyboard } from './lib/hardwareKeyboard'

watchHardwareKeyboard()

installErrorLogger()

void requestPersistentStorage()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Outermost safety net; pages are additionally wrapped per route inside the Layout. */}
    <ErrorBoundary>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <AppProviders>
          <App />
        </AppProviders>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
)
