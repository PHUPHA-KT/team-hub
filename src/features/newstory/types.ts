import type { DayName } from '@/features/work/types'
import type { SplitMode } from '@/lib/newstory/split'
import type { ScheduleStatus } from '@/lib/newstory/schedule'

export interface NewStorySplit {
  from: number
  to: number
  order: string[]
  /** Missing in older and imported splits: zigzag. */
  mode: SplitMode
  at: string
  by: string
}

export interface NewStory {
  id: string
  teamId: string
  code: string
  link: string
  gdrive: string
  /** Download link for the story's files (file host); '' when none. */
  dlLink: string
  days: DayName[]
  monthDates: number[]
  split: NewStorySplit | null
  /** Null when the promoted story was deleted, so the card counts as unpromoted. */
  promotedStoryId: string | null
  promotedCode: string | null
  fromScheduleId: string | null
  doneAt: string | null
  createdAt: string
  deletedAt: string | null
  chainId: string
  /** personId -> ticked_at */
  ticks: Record<string, string>
}

export type NewStoryInput = Pick<NewStory, 'teamId' | 'code' | 'link' | 'gdrive' | 'dlLink' | 'days' | 'monthDates'>

export interface ScheduleEntry {
  id: string
  teamId: string | null
  code: string
  openDate: string | null
  firstDate: string | null
  personId: string | null
  link: string
  note: string
  status: ScheduleStatus
  sentToNew: boolean
  chainId: string
}

export type ScheduleInput = Pick<ScheduleEntry, 'teamId' | 'code' | 'openDate' | 'firstDate' | 'personId' | 'link' | 'note' | 'status'>

export interface SerialInfo {
  series: string
  maxSerial: number
  reserved: number[]
}

export interface CodeConflict {
  kind: 'story' | 'new' | 'schedule'
  code: string
  teamName: string | null
}

export interface TrayItem {
  id: string
  code: string
  teamId: string
  teamName: string | null
  days: DayName[]
  monthDates: number[]
}
