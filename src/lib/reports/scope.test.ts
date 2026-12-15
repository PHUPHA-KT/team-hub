import { describe, expect, test } from 'vitest'
import { meOf } from '@/features/newstory/fixtures'
import { reportTeamIds } from './scope'

const lead = meOf({ role: 'lead', teams: [{ teamId: 't1', teamName: 'ทีม1', sort: 1, role: 'lead' }, { teamId: 't2', teamName: 'ทีม2', sort: 2, role: 'member' }, { teamId: 't3', teamName: 'ทีม3', sort: 3, role: 'lead' }] })

describe('reportTeamIds', () => {
  test('admin and backup see every team unless the picker narrows it', () => {
    expect(reportTeamIds(meOf({ role: null, isAdmin: true }), null)).toBeNull()
    expect(reportTeamIds(meOf({ role: null, isBackup: true }), null)).toBeNull()
    expect(reportTeamIds(meOf({ role: null, isAdmin: true }), 't9')).toEqual(['t9'])
  })
  test('a lead gets only the teams they lead', () => {
    expect(reportTeamIds(lead, null)).toEqual(['t1', 't3'])
  })
  test('the picker narrows a lead to one led team but cannot widen it', () => {
    expect(reportTeamIds(lead, 't3')).toEqual(['t3'])
    expect(reportTeamIds(lead, 't2')).toEqual(['t1', 't3'])
    expect(reportTeamIds(lead, 'other')).toEqual(['t1', 't3'])
  })
})
