import { sourceInfo } from '@/lib/work/stories'
import { SOURCE_COLORS, SOURCE_UNKNOWN } from '@/lib/work/colors'

export function SourceBadge({ link }: { link: string }) {
  const info = sourceInfo(link)
  if (!info) return null
  const c = (info.known && Object.hasOwn(SOURCE_COLORS, info.label) ? SOURCE_COLORS[info.label] : undefined) ?? SOURCE_UNKNOWN
  return (
    <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase" style={{ background: c.bg, color: c.fg }}>
      {info.label}
    </span>
  )
}
