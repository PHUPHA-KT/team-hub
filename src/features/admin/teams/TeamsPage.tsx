import { useState } from 'react'
import { useMe } from '@/features/auth/useMe'
import { canEditTeam } from '@/lib/permissions'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { createTeam, softDeleteTeam, updateTeam, useTeams, type Team } from './api'

function orderedMembers(team: Team) {
  const byId = new Map(team.members.map((m) => [m.personId, m]))
  const first = team.splitRotate.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []))
  const rest = team.members.filter((m) => !team.splitRotate.includes(m.personId))
  return [...first, ...rest]
}

function TeamDialog({ team, isAdmin, onClose }: { team: Team | null; isAdmin: boolean; onClose: () => void }) {
  const [name, setName] = useState(team?.name ?? '')
  const [order, setOrder] = useState(() => (team ? orderedMembers(team) : []))
  const [last, setLast] = useState(team?.splitLast ?? '')
  const [busy, setBusy] = useState(false)

  // split_last is fixed and always goes last, so it never appears in the rotation
  const rotation = order.filter((m) => m.personId !== last)

  const move = (i: number, d: -1 | 1) =>
    setOrder((o) => {
      const vis = o.filter((m) => m.personId !== last)
      const a = o.indexOf(vis[i])
      const b = o.indexOf(vis[i + d])
      const next = [...o]
      ;[next[a], next[b]] = [next[b], next[a]]
      return next
    })

  async function save() {
    if (!name.trim()) return
    setBusy(true)
    const ok = team
      ? await updateTeam(team.id, { name: name.trim(), split_rotate: rotation.map((m) => m.personId), split_last: last || null })
      : await createTeam(name)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{team ? 'แก้ไขทีม' : 'เพิ่มทีม'}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="team-name">ชื่อทีม</Label>
            <Input id="team-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          {team && (
            <div className="flex flex-col gap-2">
              <Label>ลำดับแบ่งงาน</Label>
              {rotation.length === 0 && <p className="text-sm text-muted-foreground">ทีมนี้ยังไม่มีสมาชิก</p>}
              <ol className="flex flex-col gap-1">
                {rotation.map((m, i) => (
                  <li key={m.personId} className="flex items-center gap-2 text-sm">
                    <span className="flex-1">{m.name}</span>
                    <Button type="button" variant="outline" size="sm" aria-label={`เลื่อน ${m.name} ขึ้น`} disabled={i === 0} onClick={() => move(i, -1)}>↑</Button>
                    <Button type="button" variant="outline" size="sm" aria-label={`เลื่อน ${m.name} ลง`} disabled={i === rotation.length - 1} onClick={() => move(i, 1)}>↓</Button>
                  </li>
                ))}
              </ol>
              <Label htmlFor="split-last">คนสุดท้ายคงที่</Label>
              <select
                id="split-last"
                className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                value={last}
                onChange={(e) => setLast(e.target.value)}
              >
                <option value="">ไม่กำหนด</option>
                {order.map((m) => (
                  <option key={m.personId} value={m.personId}>{m.name}</option>
                ))}
              </select>
            </div>
          )}
          {team && !isAdmin && <p className="text-xs text-muted-foreground">หัวหน้าทีมแก้ได้เฉพาะชื่อและลำดับแบ่งงาน</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={save} disabled={busy || !name.trim()}>บันทึก</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ConfirmDelete({ team, onClose }: { team: Team; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    const ok = await softDeleteTeam(team.id)
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ลบทีม {team.name}?</DialogTitle>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>ยกเลิก</Button>
          <Button variant="destructive" onClick={go} disabled={busy}>ยืนยันลบ</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function TeamsPage() {
  const { data: me } = useMe()
  const { data: teams, isLoading, error } = useTeams()
  const [editing, setEditing] = useState<Team | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Team | null>(null)

  if (!me) return null
  if (isLoading) return <p className="text-muted-foreground">กำลังโหลด…</p>
  if (error || !teams) return <p className="text-destructive">โหลดข้อมูลทีมไม่สำเร็จ</p>

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">ทีม</h2>
        {me.isAdmin && <Button onClick={() => setEditing('new')}>+ เพิ่มทีม</Button>}
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>ชื่อทีม</TableHead>
            <TableHead>สมาชิก</TableHead>
            <TableHead>หัวหน้า</TableHead>
            <TableHead>ผู้ช่วย</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {teams.map((t) => (
            <TableRow key={t.id}>
              <TableCell>{t.name}</TableCell>
              <TableCell>{t.members.length}</TableCell>
              <TableCell>{t.members.filter((m) => m.role === 'lead').map((m) => m.name).join(', ') || '—'}</TableCell>
              <TableCell>
                {t.helpers.length === 0 ? (
                  <span className="text-muted-foreground">—</span>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {t.helpers.map((h) => (
                      <span key={h.personId} className="flex items-center gap-1 text-sm">
                        {h.name} <Badge variant="outline">ผู้ช่วย</Badge>
                      </span>
                    ))}
                  </div>
                )}
              </TableCell>
              <TableCell>
                <div className="flex justify-end gap-2">
                  {canEditTeam(me, t.id) && <Button variant="outline" size="sm" onClick={() => setEditing(t)}>แก้ไข</Button>}
                  {me.isAdmin && <Button variant="outline" size="sm" onClick={() => setDeleting(t)}>ลบ</Button>}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="text-xs text-muted-foreground">ผู้ช่วย: ติ๊กงานและเคลียร์ตอนค้างของทีมนี้ได้ แต่ไม่มีชื่อเป็นคนทำในทีม</p>
      {editing && <TeamDialog team={editing === 'new' ? null : editing} isAdmin={me.isAdmin} onClose={() => setEditing(null)} />}
      {deleting && <ConfirmDelete team={deleting} onClose={() => setDeleting(null)} />}
    </div>
  )
}
