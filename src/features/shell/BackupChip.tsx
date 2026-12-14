import { backupAgeLabel } from '@/lib/backup/age'
import { useBackupStatus } from '@/features/admin/data/api'

/** Red warning when the last backup is 36 h or older; nothing when fresh or never recorded. */
export function BackupChip() {
  const { data, dataUpdatedAt } = useBackupStatus()
  // Age is measured at the last refetch (every 10 min), which keeps render pure.
  const label = backupAgeLabel(data?.at ?? null, new Date(dataUpdatedAt))
  if (!label) return null
  return (
    <span role="status" className="rounded-full bg-destructive/15 px-2.5 py-0.5 text-xs text-destructive">
      {label}
    </span>
  )
}
