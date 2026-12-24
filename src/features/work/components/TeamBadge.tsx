/** White text on each: at least 4.5:1. */
const COLORS = ['#1d4ed8', '#a21caf', '#b45309', '#0f766e', '#be123c', '#4d7c0f', '#6d28d9', '#475569']

/** The team's name in its own colour. A colour follows the team's place in the list, so it is the same on every page. */
export function TeamBadge({ teams, teamId }: { teams: readonly { id: string; name: string }[]; teamId: string }) {
  const i = teams.findIndex((t) => t.id === teamId)
  if (i < 0) return null
  return (
    <span className="whitespace-nowrap rounded px-1.5 py-0.5 font-sans text-xs font-semibold text-white" style={{ background: COLORS[i % COLORS.length] }}>
      {teams[i]!.name}
    </span>
  )
}
