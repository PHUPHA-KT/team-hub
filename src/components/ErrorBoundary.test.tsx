import { afterEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ErrorBoundary } from './ErrorBoundary'

function Boom(): never {
  throw new Error('boom')
}

afterEach(() => vi.restoreAllMocks())

describe('ErrorBoundary', () => {
  test('a throwing child shows the Thai fallback and logs', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<ErrorBoundary><Boom /></ErrorBoundary>)
    expect(screen.getByText('เกิดข้อผิดพลาด — ลองรีเฟรชหน้า')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'รีเฟรช' })).toBeInTheDocument()
    expect(spy).toHaveBeenCalled()
  })
  test('healthy children render normally', () => {
    render(<ErrorBoundary><p>ok</p></ErrorBoundary>)
    expect(screen.getByText('ok')).toBeInTheDocument()
  })
})
