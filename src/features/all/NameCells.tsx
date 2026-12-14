import { toast } from 'sonner'
import type { Story } from '@/features/work/types'
import { updateStory } from '@/features/work/api'
import { usePrompt } from '@/features/work/components/PromptDialog'
import { displayName } from '@/lib/work/stories'

const link = 'text-left hover:underline'
const ghost = 'rounded border border-dashed border-border px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted'

/** Name cell: translated name and original name, editable inline by leads only. */
export function NameCell({ story, canEdit }: { story: Story; canEdit: boolean }) {
  const prompt = usePrompt()
  const label = displayName(story) || story.code

  async function editName() {
    const v = await prompt({ title: `ชื่อแปลของ "${label}" (เว้นว่าง = ล้าง)`, placeholder: 'ชื่อเรื่องภาษาไทย', defaultValue: story.name })
    if (v === null) return
    const next = v.trim()
    if (next === story.name) return
    if (!next && !story.origName) return void toast.error('เรื่องนี้ไม่มีชื่อต้นฉบับ — ล้างชื่อแปลไม่ได้')
    await updateStory(story.id, { name: next })
  }

  async function editOrig() {
    const v = await prompt({ title: `ชื่อต้นฉบับของ "${label}" (เว้นว่าง = ล้าง)`, placeholder: 'เกาหลี / ญี่ปุ่น / อังกฤษ', defaultValue: story.origName })
    if (v === null) return
    const next = v.trim()
    if (next === story.origName) return
    if (!next && !story.name) return void toast.error('เรื่องนี้ไม่มีชื่อแปล — ล้างชื่อต้นฉบับไม่ได้')
    await updateStory(story.id, { origName: next })
  }

  if (!canEdit) {
    return (
      <div className="grid">
        <span>{story.name || story.origName || '—'}</span>
        {story.name && story.origName && <small className="text-muted-foreground">{story.origName}</small>}
      </div>
    )
  }

  return (
    <div className="grid gap-0.5">
      {story.name ? (
        <button type="button" className={link} title="กดเพื่อแก้ชื่อแปล" onClick={() => void editName()}>{story.name}</button>
      ) : (
        <span className="flex flex-wrap items-center gap-1.5">
          <span>{story.origName || '—'}</span>
          <button type="button" className={ghost} onClick={() => void editName()}>+ ชื่อแปล</button>
        </span>
      )}
      {!story.origName ? (
        <span><button type="button" className={ghost} onClick={() => void editOrig()}>+ ชื่อต้นฉบับ</button></span>
      ) : !story.name ? (
        <span><button type="button" className={ghost} onClick={() => void editOrig()}>✎ ต้นฉบับ</button></span>
      ) : (
        <button type="button" className={`${link} text-xs text-muted-foreground`} title="กดเพื่อแก้ชื่อต้นฉบับ" onClick={() => void editOrig()}>
          {story.origName} ✎
        </button>
      )}
    </div>
  )
}
