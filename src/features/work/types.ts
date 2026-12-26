export type DayName =
  | 'จันทร์'
  | 'อังคาร'
  | 'พุธ'
  | 'พฤหัสบดี'
  | 'ศุกร์'
  | 'เสาร์'
  | 'อาทิตย์'
  | 'ตามวันที่'
  | 'ไม่ระบุวัน'
  | 'จบแล้ว'
export type Status = 'pending' | 'done' | 'skipped' | 'delayed'
export type DropReason = 'ended' | 'lc' | 'hiatus' | 'finished'

export interface BacklogEp {
  id: string
  ep: string
  epKey: string
  /** null = the story's current owner. */
  ownerPersonId: string | null
}

export interface Story {
  id: string
  teamId: string
  personId: string | null
  code: string
  name: string
  origName: string
  days: DayName[]
  monthDates: number[]
  monthDatesSince: string | null
  link: string
  gdrive: string
  /** Free text shown on the schedule grid; '' = none. */
  note: string
  lastEp: string | null
  coinsPerEp: number | null
  dropped: DropReason | null
  pauseUntil: string | null
  lcCheckedAt: string | null
  lcCheckedBy: string | null
  lcFound: boolean
  seasonCheckedAt: string | null
  seasonCheckedBy: string | null
  /** Live (not done, not deleted) episodes only. */
  backlog: BacklogEp[]
}

/** storyId -> key -> status. Key is the weekday name for weekly stories, the occurrence date YYYY-MM-DD for by-date ones. */
export type StatusMap = Record<string, Record<string, Exclude<Status, 'pending'>>>

export interface DayLink {
  id: string
  day: DayName
  url: string
  label: string
  sort: number
}

export interface ArchiveSet {
  id: string
  savedAt: string
  savedByName: string
  links: { day: DayName; url: string; label: string }[]
}
