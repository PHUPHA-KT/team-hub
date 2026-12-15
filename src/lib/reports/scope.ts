import type { Me } from '@/features/auth/useMe'

/**
 * Which teams a report may cover: `null` = every team (admin, backup), otherwise the teams the viewer leads.
 * RLS lets any lead read every team's work rows, so the page narrows to the viewer's own teams itself.
 * The top-bar team picker narrows further, but never beyond what the viewer may see.
 */
export function reportTeamIds(me: Me, viewTeamId: string | null): string[] | null {
  const allowed = me.isAdmin || me.isBackup ? null : me.teams.filter((t) => t.role === 'lead').map((t) => t.teamId)
  if (viewTeamId && (allowed === null || allowed.includes(viewTeamId))) return [viewTeamId]
  return allowed
}
