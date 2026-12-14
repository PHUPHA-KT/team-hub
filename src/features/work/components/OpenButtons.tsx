import { toast } from 'sonner'
import type { Story } from '@/features/work/types'
import { setStoryLinks } from '@/features/work/api'
import { safeUrl } from '@/lib/work/stories'
import { usePrompt } from './PromptDialog'
import { cn } from 'cn'

const base = 'inline-flex h-7 items-center whitespace-nowrap rounded-md border px-2 text-xs'
const solid = `${base} border-border bg-card hover:bg-muted`
const dashed = `${base} border-dashed border-border text-muted-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40`

export function OpenButtons({
  story,
  readOnly,
  onOpenBacklog,
}: {
  story: Pick<Story, 'id' | 'link' | 'gdrive'>
  readOnly: boolean
  onOpenBacklog?: (storyId: string) => void
}) {
  const prompt = usePrompt()

  async function addLink(field: 'link' | 'gdrive') {
    const v = await prompt(
      field === 'link'
        ? { title: 'ใส่ลิงก์ต้นทางของเรื่องนี้', placeholder: 'https://...' }
        : { title: 'ใส่ลิงก์ Google Drive ของเรื่องนี้', placeholder: 'https://drive.google.com/...' },
    )
    const url = v?.trim()
    if (!url) return
    if (!(await setStoryLinks(story.id, { [field]: url }))) toast.error('บันทึกลิงก์ไม่สำเร็จ')
  }

  return (
    <span className="flex shrink-0 items-center gap-1">
      <button type="button" className={cn(solid, 'disabled:opacity-40')} title="จัดการตอนที่ค้าง" disabled={readOnly} onClick={() => onOpenBacklog?.(story.id)}>
        ＋ ตอน
      </button>
      {story.link ? (
        <a className={solid} href={safeUrl(story.link)} target="_blank" rel="noopener noreferrer" title="ลิงก์ต้นทาง">↗ ต้นทาง</a>
      ) : (
        <button type="button" className={dashed} disabled={readOnly} onClick={() => void addLink('link')}>＋ ลิงก์</button>
      )}
      {story.gdrive ? (
        <a className={solid} href={safeUrl(story.gdrive)} target="_blank" rel="noopener noreferrer" title="ลิงก์ Google Drive">📁 Drive</a>
      ) : (
        <button type="button" className={dashed} disabled={readOnly} onClick={() => void addLink('gdrive')}>＋ Drive</button>
      )}
    </span>
  )
}
