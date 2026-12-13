import type { ID, World } from './types'

export interface Mention {
  start: number
  end: number
  entityId: ID
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 世界観の名前と別名から、本文の中の名前を見つける仕組みを作る（長い名前を優先） */
export const buildMatcher = (w: World) => {
  const byName = new Map<string, ID>()
  for (const e of w.entities) {
    for (const n of [e.name, ...(e.aliases ?? [])]) {
      const name = n.trim()
      // 1文字の名前は誤検出が多いので対象外
      if (name.length >= 2 && !byName.has(name)) byName.set(name, e.id)
    }
  }
  const names = [...byName.keys()].sort((a, b) => b.length - a.length)
  const re = names.length ? new RegExp(names.map(escape).join('|'), 'g') : null

  const find = (text: string): Mention[] => {
    if (!re) return []
    const out: Mention[] = []
    for (const m of text.matchAll(re)) out.push({ start: m.index!, end: m.index! + m[0].length, entityId: byName.get(m[0])! })
    return out
  }

  return { find }
}

export type Matcher = ReturnType<typeof buildMatcher>

/** 本文に出てくる項目のID（出てくる順、重複なし） */
export const mentionedIds = (m: Matcher, text: string) => [...new Set(m.find(text).map((x) => x.entityId))]
