import { expect, it } from 'vitest'
import { byTeamOrder } from './teamOrder'

const names = (l: { sort: number; name: string }[]) => [...l].sort(byTeamOrder).map((t) => t.name)

it('orders teams with the same sort by name, ignoring spaces', () => {
  expect(names([{ sort: 0, name: 'ทีม 10' }, { sort: 0, name: 'ทีม 2' }, { sort: 0, name: 'ทีม 3' }, { sort: 0, name: 'ทีม1' }])).toEqual(['ทีม1', 'ทีม 2', 'ทีม 3', 'ทีม 10'])
})
it('an explicit sort wins over the name', () => {
  expect(names([{ sort: 2, name: 'ก' }, { sort: 1, name: 'ข' }])).toEqual(['ข', 'ก'])
})
