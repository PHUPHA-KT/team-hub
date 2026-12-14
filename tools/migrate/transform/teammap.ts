export type TeamMap = Record<string, string>

/** TEAM_MAP=2:ทีม 2,3:ทีม 2 -> { '2': 'ทีม 2', '3': 'ทีม 2' }. Throws a Thai message on a malformed entry. */
export function parseTeamMap(raw: string | undefined): TeamMap {
  const out: TeamMap = {}
  if (raw === undefined || raw.trim() === '') return out
  for (const part of raw.split(',')) {
    const i = part.indexOf(':')
    const id = i < 0 ? '' : part.slice(0, i).trim()
    const name = i < 0 ? '' : part.slice(i + 1).trim().normalize('NFC')
    if (id === '' || name === '') throw new Error(`TEAM_MAP ไม่ถูกต้อง: "${part.trim()}" (รูปแบบ: 2:ทีม 2,3:ทีม 2)`)
    if (id in out) throw new Error(`TEAM_MAP ไม่ถูกต้อง: id ${id} ซ้ำ`)
    out[id] = name
  }
  return out
}

export const aliasId = (name: string) => `alias:${name}`

export type TeamResolver = {
  /** The payload team id for a legacy team id, or null when the team is unknown and unmapped. */
  resolve(legacyId: string): string | null
  /** Call when a row that resolved through the map is actually emitted. */
  used(legacyId: string): void
  aliases(): { legacyId: string; name: string }[]
  usage(): { legacyId: string; name: string; count: number }[]
}

/** The one place that turns a legacy team id into a payload team id. Real teams always win over the map. */
export function makeTeamResolver(realIds: Iterable<string>, teamMap: TeamMap = {}): TeamResolver {
  const real = new Set(realIds)
  const counts = new Map<string, number>()
  const mapped = (id: string) => !real.has(id) && Object.hasOwn(teamMap, id)
  return {
    resolve: (id) => (real.has(id) ? id : mapped(id) ? aliasId(teamMap[id]!) : null),
    used: (id) => {
      if (mapped(id)) counts.set(id, (counts.get(id) ?? 0) + 1)
    },
    aliases: () => {
      const names = new Set([...counts.keys()].map((id) => teamMap[id]!))
      return [...names].sort().map((name) => ({ legacyId: aliasId(name), name }))
    },
    usage: () => [...counts].map(([legacyId, count]) => ({ legacyId, name: teamMap[legacyId]!, count })).sort((a, b) => a.legacyId.localeCompare(b.legacyId, 'en', { numeric: true })),
  }
}
