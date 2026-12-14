import { describe, expect, test } from 'vitest'
import { render } from '@testing-library/react'
import { SourceBadge } from './SourceBadge'

describe('SourceBadge', () => {
  test.each(['https://__proto__/x', 'https://constructor/x', 'https://toString/x'])('renders without throwing for %s', (link) => {
    const { container } = render(<SourceBadge link={link} />)
    expect(container.textContent).toBeTruthy()
  })
  test('known host shows its code', () => {
    const { container } = render(<SourceBadge link="https://www.lezhin.com/x" />)
    expect(container.textContent).toBe('LZ')
  })
})
