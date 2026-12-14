import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  failed: boolean
}

/** Last-resort guard: a render crash shows a Thai fallback instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="mx-auto mt-16 grid max-w-md justify-items-center gap-3 rounded-lg border border-border bg-card p-6 text-center">
        <p className="text-sm text-foreground">เกิดข้อผิดพลาด — ลองรีเฟรชหน้า</p>
        <button
          type="button"
          className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
          onClick={() => window.location.reload()}
        >
          รีเฟรช
        </button>
      </div>
    )
  }
}
