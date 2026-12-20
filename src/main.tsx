import { createRoot } from 'react-dom/client'
import { Component, type ReactNode } from 'react'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/jetbrains-mono'
import './base.css'
import App from './App'

class ErrorBoundary extends Component<{ children: ReactNode }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <main className="gr-center">
        <h1>That recap couldn’t open.</h1>
        <p>Refresh the page to load the latest version.</p>
        <a className="gr-action" href={import.meta.env.BASE_URL}>
          Return to GitRecapped
        </a>
      </main>
    ) : (
      this.props.children
    )
  }
}
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
)
