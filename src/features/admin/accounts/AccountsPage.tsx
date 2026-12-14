import { useState } from 'react'
import { useMe } from '@/features/auth/useMe'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { usePeople } from '../people/api'
import { linkAccount, setAccountFlags, useAccounts, useSetBackup, type AccountRow } from './api'

const selectClass = 'h-8 rounded-md border border-input bg-background px-2 text-sm'

function formatSignIn(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })
}

function ConfirmMove({ target, onClose }: {
  target: { account: AccountRow; personId: string; personName: string; holder: AccountRow }
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    const ok = await linkAccount(target.account.user_id, target.personId)
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ย้ายการผูก {target.personName}?</DialogTitle>
        </DialogHeader>
        <p className="text-sm">
          {target.personName} ผูกกับ {target.holder.email} อยู่ ย้ายมาที่ {target.account.email} แล้วบัญชีเดิมจะไม่ผูกกับใคร
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={go} disabled={busy}>ย้ายการผูก</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ConfirmSelfDemote({ account, onClose }: { account: AccountRow; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    const ok = await setAccountFlags(account.user_id, { is_admin: false })
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ถอดสิทธิ์แอดมินของตัวเอง? จะเข้าหน้านี้ไม่ได้อีก</DialogTitle>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>ยกเลิก</Button>
          <Button variant="destructive" onClick={go} disabled={busy}>ถอดสิทธิ์</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function AccountsPage() {
  const { data: me } = useMe()
  const isAdmin = !!me?.isAdmin
  const { data: accounts, isLoading, error } = useAccounts(isAdmin)
  const { data: people } = usePeople()
  const setBackup = useSetBackup()
  const [demoting, setDemoting] = useState<AccountRow | null>(null)
  const [moving, setMoving] = useState<{ account: AccountRow; personId: string; personName: string; holder: AccountRow } | null>(null)

  if (!me) return null
  if (!me.isAdmin) return <p className="text-muted-foreground">เฉพาะแอดมิน</p>
  if (isLoading) return <p className="text-muted-foreground">กำลังโหลด…</p>
  if (error || !accounts) return <p className="text-destructive">โหลดบัญชีไม่สำเร็จ</p>

  function onPick(account: AccountRow, personId: string) {
    if (personId === '') {
      void linkAccount(account.user_id, null)
      return
    }
    const holder = accounts?.find((a) => a.person_id === personId && a.user_id !== account.user_id)
    if (holder) {
      const personName = people?.find((p) => p.id === personId)?.name ?? holder.person_name ?? ''
      setMoving({ account, personId, personName, holder })
      return
    }
    void linkAccount(account.user_id, personId)
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">บัญชี</h2>
      <p className="text-xs text-muted-foreground">เพิ่มบัญชีใหม่: เชิญจาก Supabase Dashboard → Authentication แล้วกลับมาผูกชื่อที่นี่</p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>อีเมล</TableHead>
            <TableHead>ชื่อที่แสดง</TableHead>
            <TableHead>ผูกกับ</TableHead>
            <TableHead>แอดมิน</TableHead>
            <TableHead>สำรอง</TableHead>
            <TableHead>เข้าระบบล่าสุด</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {accounts.map((a) => {
            const list = people ?? []
            return (
              <TableRow key={a.user_id}>
                <TableCell>{a.email}</TableCell>
                <TableCell>{a.display_name ?? '—'}</TableCell>
                <TableCell>
                  <select
                    aria-label={`คนที่ผูกกับ ${a.email}`}
                    className={selectClass}
                    value={a.person_id ?? ''}
                    onChange={(e) => onPick(a, e.target.value)}
                  >
                    <option value="">— ไม่ผูก —</option>
                    {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </TableCell>
                <TableCell>
                  <input
                    type="checkbox"
                    aria-label={`แอดมิน ${a.email}`}
                    checked={a.is_admin}
                    onChange={(e) => {
                      if (!e.target.checked && a.user_id === me.userId) setDemoting(a)
                      else void setAccountFlags(a.user_id, { is_admin: e.target.checked })
                    }}
                  />
                </TableCell>
                <TableCell>
                  {!a.is_admin && (
                    <input
                      type="checkbox"
                      aria-label={`สำรอง ${a.email}`}
                      checked={a.is_backup}
                      onChange={(e) => setBackup.mutate({ userId: a.user_id, on: e.target.checked })}
                    />
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">{formatSignIn(a.last_sign_in_at)}</TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      {demoting && <ConfirmSelfDemote account={demoting} onClose={() => setDemoting(null)} />}
      {moving && <ConfirmMove target={moving} onClose={() => setMoving(null)} />}
    </div>
  )
}
