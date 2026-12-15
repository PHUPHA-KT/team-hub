import { useState } from 'react'
import { useMe, type Me, type Role } from '@/features/auth/useMe'
import { isLeadOf } from '@/lib/permissions'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useTeams } from '../teams/api'
import { addMember, createPerson, removeMember, renamePerson, setRole, softDeletePerson, usePeople, type PersonRow } from './api'

const selectClass = 'h-8 rounded-md border border-input bg-background px-2 text-sm'
const roleLabel = (r: Role) => (r === 'lead' ? 'หัวหน้า' : r === 'helper' ? 'ผู้ช่วย' : 'สมาชิก')
const roleVariant = (r: Role) => (r === 'lead' ? 'default' : r === 'helper' ? 'outline' : 'secondary')
const HELPER_HINT = 'ผู้ช่วย: ติ๊กงานและเคลียร์ตอนค้างของทีมนี้ได้ แต่ไม่มีชื่อเป็นคนทำในทีม'

/** Admin picks any role; a lead may add a member or a helper (never another lead). */
function RoleOptions({ withLead }: { withLead: boolean }) {
  return (
    <>
      {withLead && <option value="lead">หัวหน้า</option>}
      <option value="member">สมาชิก</option>
      <option value="helper">ผู้ช่วย</option>
    </>
  )
}

function NameDialog({ person, onClose }: { person: PersonRow | null; onClose: () => void }) {
  const [name, setName] = useState(person?.name ?? '')
  const [busy, setBusy] = useState(false)
  async function save() {
    if (!name.trim()) return
    setBusy(true)
    const ok = person ? await renamePerson(person.id, name) : await createPerson(name)
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{person ? 'แก้ชื่อ' : 'เพิ่มคน'}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-1">
          <Label htmlFor="person-name">ชื่อ</Label>
          <Input id="person-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={save} disabled={busy || !name.trim()}>บันทึก</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AddToTeamDialog({ me, people, teams, onClose }: {
  me: Me
  people: PersonRow[]
  teams: { id: string; name: string }[]
  onClose: () => void
}) {
  const [teamId, setTeamId] = useState(teams[0]?.id ?? '')
  const [personId, setPersonId] = useState('')
  const [role, setRoleState] = useState<Role>('member')
  const [busy, setBusy] = useState(false)

  // A lead may only add people who are in no team; an admin may add anyone not already in this team.
  const candidates = people.filter((p) => (me.isAdmin ? !p.teams.some((t) => t.teamId === teamId) : p.teams.length === 0))

  async function save() {
    if (!teamId || !personId) return
    setBusy(true)
    const ok = await addMember(teamId, personId, me.isAdmin || role !== 'lead' ? role : 'member')
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>เพิ่มเข้าทีม</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="add-team">ทีม</Label>
            <select id="add-team" className={selectClass} value={teamId} onChange={(e) => { setTeamId(e.target.value); setPersonId('') }}>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="add-person">คน</Label>
            <select id="add-person" className={selectClass} value={personId} onChange={(e) => setPersonId(e.target.value)}>
              <option value="">เลือกคน</option>
              {candidates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="add-role">บทบาท</Label>
            <select id="add-role" className={selectClass} value={role} onChange={(e) => setRoleState(e.target.value as Role)}>
              <RoleOptions withLead={me.isAdmin} />
            </select>
            <p className="text-xs text-muted-foreground">{HELPER_HINT}</p>
          </div>
          {candidates.length === 0 && <p className="text-sm text-muted-foreground">ไม่มีคนที่เพิ่มได้</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={save} disabled={busy || !teamId || !personId}>เพิ่ม</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ConfirmRemove({ target, onClose }: { target: { person: PersonRow; teamId: string; teamName: string }; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    const ok = await removeMember(target.teamId, target.person.id)
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>เอา {target.person.name} ออกจาก{target.teamName}?</DialogTitle>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>ยกเลิก</Button>
          <Button variant="destructive" onClick={go} disabled={busy}>เอาออก</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ConfirmDelete({ person, onClose }: { person: PersonRow; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    const ok = await softDeletePerson(person.id)
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ลบ {person.name}?</DialogTitle>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>ยกเลิก</Button>
          <Button variant="destructive" onClick={go} disabled={busy}>ยืนยันลบ</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PeoplePage() {
  const { data: me } = useMe()
  const { data: people, isLoading, error } = usePeople()
  const { data: teams } = useTeams()
  const [filter, setFilter] = useState('')
  const [dialog, setDialog] = useState<'new' | 'add' | PersonRow | null>(null)
  const [deleting, setDeleting] = useState<PersonRow | null>(null)
  const [removing, setRemoving] = useState<{ person: PersonRow; teamId: string; teamName: string } | null>(null)

  if (!me) return null
  if (isLoading) return <p className="text-muted-foreground">กำลังโหลด…</p>
  if (error || !people) return <p className="text-destructive">โหลดข้อมูลคนไม่สำเร็จ</p>

  const allTeams = teams ?? []
  const ledTeams = allTeams.filter((t) => isLeadOf(me, t.id))
  const shown = filter ? people.filter((p) => p.teams.some((t) => t.teamId === filter)) : people
  // Server: a lead may rename people in a team they lead (not someone who only helps it), or unlinked people in no team.
  const canRename = (p: PersonRow) =>
    me.isAdmin || p.teams.some((t) => t.role !== 'helper' && isLeadOf(me, t.teamId)) || (!p.userLinked && p.teams.length === 0)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">คน</h2>
        <div className="flex items-center gap-2">
          <select aria-label="กรองตามทีม" className={selectClass} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">ทุกทีม</option>
            {allTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          {ledTeams.length > 0 && <Button variant="outline" onClick={() => setDialog('add')}>เพิ่มเข้าทีม</Button>}
          <Button onClick={() => setDialog('new')}>+ เพิ่มคน</Button>
        </div>
      </div>
      {me.isAdmin && <p className="text-xs text-muted-foreground">ย้ายทีมแบบพาเรื่องไปด้วยจะมาในช่วงถัดไป</p>}
      {me.isAdmin && <p className="text-xs text-muted-foreground">{HELPER_HINT}</p>}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>ชื่อ</TableHead>
            <TableHead>ทีม</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((p) => (
            <TableRow key={p.id}>
              <TableCell>
                <span className="flex items-center gap-2">
                  <span
                    role="img"
                    aria-label={p.userLinked ? 'ผูกบัญชีแล้ว' : 'ยังไม่ผูกบัญชี'}
                    className={`inline-block size-2 rounded-full ${p.userLinked ? 'bg-green-500' : 'bg-muted-foreground/40'}`}
                  />
                  {p.name}
                </span>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-2">
                  {p.teams.length === 0 && <span className="text-muted-foreground">—</span>}
                  {p.teams.map((t) => (
                    <span key={t.teamId} className="flex items-center gap-1">
                      <span className="text-sm">{t.teamName}</span>
                      {me.isAdmin ? (
                        <select
                          aria-label={`บทบาทของ ${p.name} ใน${t.teamName}`}
                          className={selectClass}
                          value={t.role}
                          onChange={(e) => void setRole(t.teamId, p.id, e.target.value as Role)}
                        >
                          <RoleOptions withLead />
                        </select>
                      ) : (
                        <Badge variant={roleVariant(t.role)}>{roleLabel(t.role)}</Badge>
                      )}
                      {(me.isAdmin || (isLeadOf(me, t.teamId) && (t.role !== 'lead' || p.id === me.person?.id))) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`เอา ${p.name} ออกจาก${t.teamName}`}
                          onClick={() => setRemoving({ person: p, teamId: t.teamId, teamName: t.teamName })}
                        >
                          ✕
                        </Button>
                      )}
                    </span>
                  ))}
                </div>
              </TableCell>
              <TableCell>
                <div className="flex justify-end gap-2">
                  {canRename(p) && <Button variant="outline" size="sm" onClick={() => setDialog(p)}>แก้ชื่อ</Button>}
                  {me.isAdmin && p.teams.length === 0 && (
                    <Button variant="outline" size="sm" aria-label="ลบคน" onClick={() => setDeleting(p)}>ลบ</Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {dialog === 'new' && <NameDialog person={null} onClose={() => setDialog(null)} />}
      {dialog === 'add' && <AddToTeamDialog me={me} people={people} teams={ledTeams} onClose={() => setDialog(null)} />}
      {dialog && typeof dialog === 'object' && <NameDialog person={dialog} onClose={() => setDialog(null)} />}
      {removing && <ConfirmRemove target={removing} onClose={() => setRemoving(null)} />}
      {deleting && <ConfirmDelete person={deleting} onClose={() => setDeleting(null)} />}
    </div>
  )
}
