export type LegacySource = {
  appdata: Record<string, unknown> // parsed appdata blob (collections are arrays)
  splitNext: Record<string, number> // team legacy id -> index ('1' for key split_next)
  scheduleNote: string | null
  lastResetWeek: string | null // YYYY-MM-DD
  format: 'raw' | 'export'
}

export type ImportPayload = {
  version: 1
  teams: { legacyId: string; name: string; sort: number; members: string[]; splitRotate: string[]; splitLast: string | null; splitNext: number }[]
  people: { name: string }[]
  stories: { legacyId: string; teamLegacyId: string; person: string | null; code: string; name: string; origName: string; link: string; gdrive: string; days: string[]; monthDates: number[]; monthDatesSince: string | null; lastEp: string | null; coinsPerEp: number | null; dropped: string | null; pauseUntil: string | null; lcCheckedAt: string | null; lcCheckedBy: string | null; lcFound: boolean; seasonCheckedAt: string | null; seasonCheckedBy: string | null; chainId: string }[]
  storyStatus: { storyLegacyId: string; weekStart: string; day: string; status: 'done' | 'skipped' | 'delayed' }[]
  backlog: { storyLegacyId: string; ep: string; owner: string | null }[]
  schedule: { legacyId: string; code: string; openDate: string | null; firstDate: string | null; person: string | null; status: string; link: string; note: string; sentToNew: boolean; chainId: string }[]
  newStories: { legacyId: string; teamLegacyId: string; code: string; link: string; gdrive: string; days: string[]; monthDates: number[]; createdAt: string | null; split: { from: number; to: number; order: string[]; at: string | null; by: string | null } | null; promotedStoryLegacyId: string | null; fromScheduleLegacyId: string | null; doneAt: string | null; chainId: string }[]
  ticks: { newStoryLegacyId: string; person: string; tickedAt: string }[]
  teamNotes: { teamLegacyId: string; text: string }[]
  dayLinks: { day: string; url: string; label: string; sort: number }[]
  dayLinksArchive: { savedAt: string; savedByName: string; links: { day: string; url: string; label: string }[] }[]
  expenses: { legacyId: string; platform: string; amount: number; date: string | null; note: string; coins: number | null; reimbursed: boolean }[]
  coinUsage: { legacyId: string; teamLegacyId: string; platform: string; coins: number; eps: string[]; storyLegacyId: string | null; date: string; note: string; byPerson: string | null; createdAt: string | null }[]
  teamAliases: { legacyId: string; name: string }[]
  income: { legacyId: string; teamLegacyId: string; storyLegacyId: string; month: string; amount: number; createdAt: string | null }[]
}

export type ImportReport = {
  counts: Record<string, number>
  warnings: string[]
  renamedCodes: { legacyId: string; from: string; to: string }[]
  skipped: { kind: string; legacyId: string; reason: string }[]
  unmatchedNames: { field: string; name: string; count: number }[]
  teamMapped: { legacyId: string; name: string; count: number }[]
}
