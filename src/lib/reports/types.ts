export interface RStory {
  id: string
  code: string
  name: string
  teamId: string
  personId: string | null
  deletedAt: string | null
}

/** One story_status row. `day` is a Thai weekday name, or a YYYY-MM-DD for by-date stories. */
export interface RStatus {
  storyId: string
  weekStart: string
  day: string
  status: 'done' | 'skipped' | 'delayed'
}

export interface REp {
  id: string
  storyId: string
  ep: string
  /** null = the story's own owner. */
  ownerPersonId: string | null
  addedAt: string | null
  doneAt: string | null
  deletedAt: string | null
}
