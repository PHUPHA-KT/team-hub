import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useMe } from '@/features/auth/useMe'
import { supabase } from '@/lib/supabase'
import { dumpAll } from '@/lib/backup/dump'
import { bkkStamp, fmtBkkDateTime } from '@/lib/backup/age'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAppState, useBackupStatus, type Counts } from './api'

function CountsTable({ counts }: { counts: Counts }) {
  const rows = Object.entries(counts)
  if (rows.length === 0) return null
  return (
    <Table>
      <TableHeader>
        <TableRow><TableHead>ตาราง</TableHead><TableHead>จำนวนแถว</TableHead></TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(([t, n]) => (
          <TableRow key={t}><TableCell>{t}</TableCell><TableCell>{n}</TableCell></TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function downloadJson(fileName: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function DataPage() {
  const { data: me } = useMe()
  const isAdmin = !!me?.isAdmin
  const backup = useBackupStatus()
  const state = useAppState(isAdmin)
  const [busy, setBusy] = useState(false)

  if (!me) return null
  if (!me.isAdmin) return <Navigate to="/" replace />

  async function exportAll() {
    setBusy(true)
    try {
      const dump = await dumpAll(supabase)
      downloadJson(`team-hub-export-${bkkStamp(new Date())}.json`, dump)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'ดาวน์โหลดไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  const imp = state.data?.lastImport ?? null
  const cutover = state.data?.cutoverDone ?? null

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Backup</h2>
        {backup.isLoading ? (
          <p className="text-muted-foreground">กำลังโหลด…</p>
        ) : backup.data ? (
          <>
            <p className="text-sm">backup ล่าสุด {fmtBkkDateTime(backup.data.at)}</p>
            <CountsTable counts={backup.data.counts} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">ยังไม่เคย backup</p>
        )}
        <div>
          <Button variant="outline" onClick={() => void exportAll()} disabled={busy}>ดาวน์โหลด JSON ทั้งหมด</Button>
        </div>
        <p className="text-xs text-muted-foreground">
          ไฟล์นี้ไม่รวมค่าตั้งส่วนตัวของคนอื่น (user_prefs) เพราะสิทธิ์อ่านไม่ถึง สำเนาเต็มคือ backup รายวัน
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">ย้ายข้อมูล</h2>
        {cutover && <p className="text-sm font-medium">สลับเว็บแล้วเมื่อ {fmtBkkDateTime(cutover.at)}</p>}
        {imp ? (
          <>
            <p className="text-sm">นำเข้าล่าสุด {fmtBkkDateTime(imp.at)} ({imp.final ? 'รอบจริง' : 'ซ้อม'})</p>
            <CountsTable counts={imp.counts} />
          </>
        ) : (
          !state.isLoading && <p className="text-sm text-muted-foreground">ยังไม่เคยนำเข้า</p>
        )}
      </section>
    </div>
  )
}
