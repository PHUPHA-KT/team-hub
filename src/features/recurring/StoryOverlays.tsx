import { toast } from 'sonner'
import type { Me } from '@/features/auth/useMe'
import type { Team } from '@/features/admin/teams/api'
import { deleteStory, dropStory, pauseStory } from '@/features/work/api'
import { DropPicker } from '@/features/work/components/DropPicker'
import { PauseDialog } from '@/features/work/components/PauseDialog'
import { StoryDialog } from '@/features/work/components/StoryDialog'
import { StoryMenu } from '@/features/work/components/StoryMenu'
import { useConfirm } from '@/features/work/components/ConfirmDialog'
import { storyLabel } from '@/features/work/components/useFinishEp'
import { StoryHistoryDialog } from '@/features/work/StoryHistoryDialog'
import type { DropReason, Story } from '@/features/work/types'
import { useUndo } from '@/features/work/undo'
import { isLeadOf } from '@/lib/permissions'
import { DROP_META } from '@/lib/work/colors'

export type Overlay =
  | { kind: 'add' }
  | { kind: 'menu' | 'edit' | 'drop' | 'change' | 'pause' | 'history'; storyId: string }

export interface StoryOverlaysProps {
  me: Me
  teams: Team[]
  stories: Story[]
  overlay: Overlay | null
  setOverlay: (o: Overlay | null) => void
  defaultTeamId: string | null
  nameOf: (personId: string | null) => string
  /** Called after an undrop so the page can leave dropped mode and reset its filters. */
  onUndropped: (story: Story) => void
}

/** Runs the story actions behind ⋯ / ✎ / ↩ / ✕ for the recurring page. */
export function useStoryActions({ nameOf, onUndropped, setOverlay }: Pick<StoryOverlaysProps, 'nameOf' | 'onUndropped' | 'setOverlay'>) {
  const confirm = useConfirm()
  const undo = useUndo()

  async function remove(s: Story) {
    if (await confirm({ title: 'ลบเรื่อง', message: 'ลบเรื่องนี้? (กู้คืนได้ใน 30 วัน)' }) && (await deleteStory(s.id))) toast.success('บันทึกแล้ว')
  }

  async function drop(s: Story, reason: DropReason) {
    setOverlay(null)
    if (!(await dropStory(s.id, reason))) return
    const label = DROP_META[reason].label
    toast.success('บันทึกแล้ว')
    toast.success(
      s.backlog.length > 0
        ? `ทำเครื่องหมาย ${label} แล้ว — ยังมีตอนค้าง ${s.backlog.length} ตอน จะอยู่ในงานปกติจนเคลียร์หมด แล้วย้ายเข้าดรอปเอง`
        : `ดรอปเรื่องแล้ว: ${label}`,
    )
  }

  async function changeReason(s: Story, reason: DropReason) {
    setOverlay(null)
    if (reason === s.dropped) return
    if (await dropStory(s.id, reason)) toast.success(`"${storyLabel(s)}" → ${DROP_META[reason].label}`)
  }

  async function undrop(s: Story) {
    if (!(await dropStory(s.id, null))) return
    toast.success('บันทึกแล้ว')
    toast.success(`"${storyLabel(s)}" กลับมางานปกติแล้ว — อยู่ที่ ${nameOf(s.personId) || 'ไม่ระบุคน'} · ${s.days[0] ?? 'ไม่ระบุวัน'}`)
    onUndropped(s)
  }

  async function pause(s: Story, until: string | null) {
    setOverlay(null)
    const prev = s.pauseUntil
    if (!(await pauseStory(s.id, until))) return
    undo.offer(until ? `พัก "${storyLabel(s)}"` : `ยกเลิกพัก "${storyLabel(s)}"`, () => pauseStory(s.id, prev))
  }

  return { remove, drop, changeReason, undrop, pause }
}

export function StoryOverlays(props: StoryOverlaysProps) {
  const { me, teams, stories, overlay, setOverlay, defaultTeamId } = props
  const act = useStoryActions(props)
  if (!overlay) return null
  const close = () => setOverlay(null)
  const story = overlay.kind === 'add' ? undefined : stories.find((s) => s.id === overlay.storyId)

  if (overlay.kind === 'add') {
    const leadable = teams.filter((t) => isLeadOf(me, t.id))
    if (leadable.length === 0) return null
    const team = leadable.find((t) => t.id === defaultTeamId) ?? leadable[0]!
    return <StoryDialog story={null} teams={leadable} defaultTeamId={team.id} onClose={close} />
  }
  if (!story) return null

  switch (overlay.kind) {
    case 'menu':
      return (
        <StoryMenu
          story={story}
          onClose={close}
          onEdit={() => setOverlay({ kind: 'edit', storyId: story.id })}
          onDrop={() => setOverlay({ kind: 'drop', storyId: story.id })}
          onUndrop={() => void act.undrop(story)}
          onPause={() => setOverlay({ kind: 'pause', storyId: story.id })}
          onUnpause={() => void act.pause(story, null)}
          onHistory={() => setOverlay({ kind: 'history', storyId: story.id })}
          onDelete={() => void act.remove(story)}
        />
      )
    case 'edit': {
      const leadable = teams.filter((t) => isLeadOf(me, t.id))
      return <StoryDialog story={story} teams={leadable} defaultTeamId={story.teamId} onClose={close} />
    }
    case 'drop':
      return <DropPicker story={story} mode="drop" onPick={(r) => void act.drop(story, r)} onClose={close} />
    case 'change':
      return <DropPicker story={story} mode="change" onPick={(r) => void act.changeReason(story, r)} onClose={close} />
    case 'pause':
      return <PauseDialog story={story} onSave={(u) => void act.pause(story, u)} onClose={close} />
    case 'history':
      return <StoryHistoryDialog story={story} onClose={close} />
  }
}
