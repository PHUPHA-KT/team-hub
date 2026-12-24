const key = (name: string) => name.replace(/\s+/g, '')

/** `sort` first; teams that share one go by name, numbers in order and spaces ignored ("ทีม1" before "ทีม 2"). */
export function byTeamOrder(a: { sort: number; name: string }, b: { sort: number; name: string }): number {
  return a.sort - b.sort || key(a.name).localeCompare(key(b.name), 'th', { numeric: true })
}
