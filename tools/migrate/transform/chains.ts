import { codeKeys } from '@/lib/newstory/codes'
import type { ImportPayload } from '../types'

class UnionFind {
  private parent = new Map<string, string>()
  find(x: string): string {
    let root = x
    for (let p = this.parent.get(root); p !== undefined && p !== root; p = this.parent.get(root)) root = p
    // path compression
    for (let cur = x; cur !== root; ) {
      const next = this.parent.get(cur) ?? root
      this.parent.set(cur, root)
      cur = next
    }
    if (!this.parent.has(root)) this.parent.set(root, root)
    return root
  }
  union(a: string, b: string): void {
    const ra = this.find(a)
    const rb = this.find(b)
    if (ra !== rb) this.parent.set(rb, ra)
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/**
 * Sets chainId on stories, schedule and new stories: connected components over shared code keys,
 * fromScheduleLegacyId, promotedStoryLegacyId and history promotedCode (by exact story code).
 */
export function assignChains(p: ImportPayload, history: unknown[]): void {
  const uf = new UnionFind()
  const sNode = (id: string) => `s:${id}`
  const eNode = (id: string) => `e:${id}`
  const nNode = (id: string) => `n:${id}`

  const link = (node: string, code: string) => {
    uf.find(node)
    for (const k of codeKeys(code)) uf.union(node, `k:${k}`)
  }
  for (const s of p.stories) link(sNode(s.legacyId), s.code)
  for (const e of p.schedule) link(eNode(e.legacyId), e.code)
  for (const n of p.newStories) {
    link(nNode(n.legacyId), n.code)
    if (n.fromScheduleLegacyId) uf.union(nNode(n.legacyId), eNode(n.fromScheduleLegacyId))
    if (n.promotedStoryLegacyId) uf.union(nNode(n.legacyId), sNode(n.promotedStoryLegacyId))
  }

  const storyByCode = new Map<string, string>()
  for (const s of p.stories) if (!storyByCode.has(s.code)) storyByCode.set(s.code, s.legacyId)
  const cardIds = new Set(p.newStories.map((n) => n.legacyId))
  for (const h of history) {
    if (!isObj(h) || typeof h.id !== 'string' || typeof h.promotedCode !== 'string' || h.promotedCode === '') continue
    const storyId = storyByCode.get(h.promotedCode)
    if (storyId && cardIds.has(h.id)) uf.union(nNode(h.id), sNode(storyId))
  }

  const ids = new Map<string, string>()
  const chainOf = (node: string) => {
    const root = uf.find(node)
    let id = ids.get(root)
    if (!id) ids.set(root, (id = crypto.randomUUID()))
    return id
  }
  for (const s of p.stories) s.chainId = chainOf(sNode(s.legacyId))
  for (const e of p.schedule) e.chainId = chainOf(eNode(e.legacyId))
  for (const n of p.newStories) n.chainId = chainOf(nNode(n.legacyId))
}
