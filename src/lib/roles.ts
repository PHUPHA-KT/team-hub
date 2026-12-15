/** 'helper' (ผู้ช่วย): may work on the team's stories but is not one of its workers. */
export type Role = 'lead' | 'member' | 'helper'

export function toRole(r: string): Role {
  return r === 'lead' || r === 'helper' ? r : 'member'
}
