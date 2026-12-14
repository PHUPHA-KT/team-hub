import { useState } from 'react'
import { toast } from 'sonner'
import type { DayName, Story } from '@/features/work/types'
import { copyNameText } from '@/lib/work/stories'
import { isCopied, markCopied } from '@/lib/work/copied'
import { cn } from 'cn'

type Field = 'link' | 'name'

const btn = 'inline-flex size-7 items-center justify-center rounded-md border border-border text-sm hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40'

export function CopyButtons({ story, rowDay }: { story: Pick<Story, 'id' | 'code' | 'name' | 'origName' | 'link'>; rowDay: DayName }) {
  const [, rerender] = useState(0)
  // Read storage on every render so the mark clears after the Monday 20:00 rollover.
  const done: Record<Field, boolean> = {
    link: isCopied(story.id, 'link', rowDay),
    name: isCopied(story.id, 'name', rowDay),
  }

  async function copy(field: Field, text: string, okMsg: string, emptyMsg: string) {
    if (!text) {
      toast.error(emptyMsg)
      return
    }
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      toast.error('คัดลอกไม่ได้ (เบราว์เซอร์ไม่อนุญาต)')
      return
    }
    markCopied(story.id, field, rowDay)
    rerender((n) => n + 1)
    toast.success(okMsg)
  }

  const name = copyNameText(story)
  const link = story.link.trim()
  return (
    <span className="flex shrink-0 gap-1">
      <button
        type="button"
        className={cn(btn, done.link && 'copied border-transparent bg-primary/20')}
        aria-label="คัดลอกลิงก์ต้นทาง"
        title={link ? 'คัดลอกลิงก์ต้นทาง' : 'ยังไม่มีลิงก์ต้นทาง'}
        disabled={!link}
        onClick={() => void copy('link', link, 'คัดลอกลิงก์แล้ว', 'เรื่องนี้ยังไม่มีลิงก์ต้นทาง')}
      >
        🔗
      </button>
      <button
        type="button"
        className={cn(btn, done.name && 'copied border-transparent bg-primary/20')}
        aria-label="คัดลอกรหัส · ชื่อเรื่อง"
        title="คัดลอกรหัส · ชื่อเรื่อง"
        onClick={() => void copy('name', name, `คัดลอกชื่อแล้ว: ${name}`, 'เรื่องนี้ยังไม่มีชื่อ')}
      >
        📋
      </button>
    </span>
  )
}
