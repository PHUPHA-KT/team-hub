import { toast } from 'sonner'
import { setLastEp } from '@/features/work/api'
import type { Story } from '@/features/work/types'
import { epLabel, parseEpisodeInput, sortEpisodes } from '@/lib/work/episodes'
import { storyLabel } from './useFinishEp'
import { usePrompt } from './PromptDialog'

const cls = 'shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground'

export function LastEpBadge({ story, readOnly }: { story: Pick<Story, 'id' | 'code' | 'name' | 'origName' | 'lastEp'>; readOnly: boolean }) {
  const prompt = usePrompt()
  const label = `ล่าสุด ${story.lastEp ? epLabel(story.lastEp) : '?'}`
  if (readOnly) return <span className={cls}>{label}</span>

  async function edit() {
    const v = await prompt({
      title: `ตอนล่าสุดที่ทำแล้วของ "${storyLabel(story)}" (เว้นว่าง = ล้าง)`,
      placeholder: 'เช่น 24, 9.5, พิเศษ',
      defaultValue: story.lastEp ?? '',
    })
    if (v === null) return
    let next: string | null = null
    if (v.trim()) {
      const eps = sortEpisodes(parseEpisodeInput(v))
      if (eps.length === 0) return void toast.error('ใส่เลขตอน หรือชื่อตอน เช่น 24, 9.5, พิเศษ')
      next = eps[eps.length - 1]!
    }
    if (next === (story.lastEp ?? null)) return
    await setLastEp(story.id, next) // the api toasts failures
  }

  return (
    <button type="button" className={`${cls} hover:bg-accent`} title="กดเพื่อแก้ตอนล่าสุดที่ทำแล้ว" onClick={() => void edit()}>
      {label}
    </button>
  )
}
