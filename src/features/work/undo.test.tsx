import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { toast } from 'sonner'
import { UndoProvider, useUndo } from './undo'

let api: ReturnType<typeof useUndo>
function Grab() {
  api = useUndo()
  return null
}
const setup = () => render(<UndoProvider><Grab /></UndoProvider>)

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('undo', () => {
  test('offer then click calls undo once and confirms', async () => {
    const undo = vi.fn().mockResolvedValue(true)
    setup()
    act(() => api.offer('ลบแล้ว', undo))
    expect(screen.getByText('ลบแล้ว')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByText('เลิกทำ')) })
    expect(undo).toHaveBeenCalledTimes(1)
    expect(toast.success).toHaveBeenCalledWith('เลิกทำแล้ว')
    expect(screen.queryByText('เลิกทำ')).toBeNull()
  })

  test('button is gone after 5 seconds', () => {
    setup()
    act(() => api.offer('x', vi.fn()))
    act(() => { vi.advanceTimersByTime(4999) })
    expect(screen.queryByText('เลิกทำ')).not.toBeNull()
    act(() => { vi.advanceTimersByTime(2) })
    expect(screen.queryByText('เลิกทำ')).toBeNull()
  })

  test('a second offer replaces the first and restarts the clock', async () => {
    const first = vi.fn().mockResolvedValue(true)
    const second = vi.fn().mockResolvedValue(true)
    setup()
    act(() => api.offer('one', first))
    act(() => { vi.advanceTimersByTime(3000) })
    act(() => api.offer('two', second))
    expect(screen.queryByText('one')).toBeNull()
    expect(screen.getAllByText('เลิกทำ')).toHaveLength(1)
    act(() => { vi.advanceTimersByTime(3000) })
    expect(screen.queryByText('two')).not.toBeNull()
    await act(async () => { fireEvent.click(screen.getByText('เลิกทำ')) })
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })
})
