import { Component } from 'react'

// If a page breaks, the header and footer stay and the visitor can carry on.
export default class ErrorBoundary extends Component {
  state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  componentDidCatch(error) {
    console.error(error)
  }

  render() {
    if (!this.state.broken) return this.props.children
    return (
      <div className="wrap note-page">
        <h1>This page didn’t load</h1>
        <p>Reloading usually fixes it.</p>
        <button type="button" className="btn" onClick={() => window.location.reload()}>
          Reload the page
        </button>
      </div>
    )
  }
}
