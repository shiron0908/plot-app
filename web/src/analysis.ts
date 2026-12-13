import type { Entity, ID, Relationship, Scene, Unit, WDate, WEvent, Work, World } from './types'
import { fmt, hi, lo, num, overlaps, precise } from './date'

export const entityMap = (w: World) => new Map(w.entities.map((e) => [e.id, e]))
export const eventMap = (w: World) => new Map(w.events.map((e) => [e.id, e]))
export const typeOf = (w: World, e: Entity) => w.types.find((t) => t.id === e.typeId)
export const isCharacter = (w: World, e: Entity) => typeOf(w, e)?.kind === 'character'

export interface SceneRef {
  scene: Scene
  unit: Unit
  work: Work
  /** 作品の中での語り順（0から） */
  index: number
}

export const flatScenes = (work: Work): SceneRef[] => {
  const out: SceneRef[] = []
  for (const unit of work.units) for (const scene of unit.scenes) out.push({ scene, unit, work, index: out.length })
  return out
}

/** シーンの尺（秒）：カットがあればカットの合計、なければシーンに入れた値 */
export const sceneDuration = (s: Scene) => (s.cuts?.length ? s.cuts.reduce((t, c) => t + (c.durationSec ?? 0), 0) : s.durationSec ?? 0)

export const unitDuration = (u: Unit) => u.scenes.reduce((t, s) => t + sceneDuration(s), 0)

/** 秒を 0:05 の形にする */
export const timecode = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`

export const allScenes =(w: World) => w.works.flatMap(flatScenes)

export const findScene = (w: World, id?: ID) => (id ? allScenes(w).find((r) => r.scene.id === id) : undefined)

/** シーンの時点：結びついた出来事のうち一番早いもの */
export const sceneEvent = (w: World, s: Scene): WEvent | undefined => {
  const evs = s.eventIds.map((id) => w.events.find((e) => e.id === id)).filter((e): e is WEvent => !!e)
  return evs.sort((a, b) => lo(a.start) - lo(b.start))[0]
}

/** シーンに登場するもの（シーンに直接付けたもの＋出来事に付いているもの） */
export const sceneEntityIds = (w: World, s: Scene) => {
  const ids = new Set([...s.entityIds, ...(s.povId ? [s.povId] : [])])
  for (const eid of s.eventIds) {
    const ev = w.events.find((e) => e.id === eid)
    ev?.entityIds.forEach((i) => ids.add(i))
  }
  return [...ids]
}

export const sortEvents = (evs: WEvent[]) => evs.slice().sort((a, b) => lo(a.start) - lo(b.start) || hi(a.end ?? a.start) - hi(b.end ?? b.start))

// ───────── C1 ある時点の世界 ─────────

export type LifeState = 'alive' | 'before' | 'after' | 'unknown'

export const lifeAt = (e: Entity, d: WDate): LifeState => {
  if (e.start && lo(e.start) > hi(d)) return 'before'
  if (e.end && hi(e.end) < lo(d)) return 'after'
  if (!e.start && !e.end) return 'unknown'
  return 'alive'
}

export const relationActive = (r: Relationship, d: WDate) =>
  (!r.start || lo(r.start) <= hi(d)) && (!r.end || hi(r.end) >= lo(d))

export interface Snapshot {
  entity: Entity
  life: LifeState
  /** その時点で起きている出来事 */
  current: WEvent[]
  /** 最後にいた場所（直近の出来事から推定） */
  place?: Entity
  placeFrom?: WEvent
}

export const snapshot = (w: World, d: WDate): Snapshot[] => {
  const ents = entityMap(w)
  return w.entities.map((entity) => {
    const mine = sortEvents(w.events.filter((ev) => ev.entityIds.includes(entity.id)))
    const current = mine.filter((ev) => overlaps(ev.start, ev.end, d, d))
    const past = mine.filter((ev) => lo(ev.start) <= hi(d) && ev.placeId)
    const placeFrom = current.find((ev) => ev.placeId) ?? past[past.length - 1]
    return {
      entity,
      life: lifeAt(entity, d),
      current,
      placeFrom,
      place: placeFrom?.placeId ? ents.get(placeFrom.placeId) : undefined,
    }
  })
}

// ───────── C2 作品の担当範囲 ─────────

export interface Coverage {
  work: Work
  from?: number
  to?: number
  events: WEvent[]
}

export const coverage = (w: World): Coverage[] =>
  w.works.map((work) => {
    const ids = new Set(flatScenes(work).flatMap((r) => r.scene.eventIds))
    const events = w.events.filter((e) => ids.has(e.id))
    if (!events.length) return { work, events }
    return {
      work,
      events,
      from: Math.min(...events.map((e) => num(e.start))),
      to: Math.max(...events.map((e) => num(e.end ?? e.start))),
    }
  })

/** どの作品でも描いていない出来事 */
export const uncoveredEvents = (w: World) => {
  const used = new Set(allScenes(w).flatMap((r) => r.scene.eventIds))
  return sortEvents(w.events.filter((e) => !used.has(e.id)))
}

/** 年表の範囲のうち、どの作品の担当範囲にも入っていない期間 */
export const gaps = (w: World, cov: Coverage[]) => {
  if (!w.events.length) return []
  const min = Math.min(...w.events.map((e) => num(e.start)))
  const max = Math.max(...w.events.map((e) => num(e.end ?? e.start)))
  const ranges = cov
    .filter((c) => c.from !== undefined)
    .map((c) => [c.from!, c.to!] as [number, number])
    .sort((a, b) => a[0] - b[0])
  const out: [number, number][] = []
  let cur = min
  for (const [a, b] of ranges) {
    if (a > cur) out.push([cur, a])
    cur = Math.max(cur, b)
  }
  if (cur < max) out.push([cur, max])
  return out.filter(([a, b]) => b - a > 0.01)
}

// ───────── C3 時系列の矛盾チェック ─────────

export type IssueLevel = 'error' | 'warn' | 'info'
export type Ref = { kind: 'entity' | 'event' | 'scene' | 'relationship' | 'knowledge'; id: ID }

export interface Issue {
  level: IssueLevel
  message: string
  refs: Ref[]
}

const lifeWords = (w: World, e: Entity) =>
  isCharacter(w, e) ? { start: '生まれる', end: '死亡' } : { start: '成立する', end: '消滅' }

export const checkWorld = (w: World): Issue[] => {
  const issues: Issue[] = []
  const ents = entityMap(w)
  const evs = eventMap(w)

  const lifeCheck = (e: Entity, start: WDate, end: WDate | undefined, where: string, ref: Ref) => {
    const words = lifeWords(w, e)
    if (e.end && lo(start) > hi(e.end))
      issues.push({ level: 'error', message: `${e.name} は ${fmt(e.end)} に${words.end}しているのに、${where}（${fmt(start)}）に登場している`, refs: [ref, { kind: 'entity', id: e.id }] })
    if (e.start && hi(end ?? start) < lo(e.start))
      issues.push({ level: 'error', message: `${e.name} は ${fmt(e.start)} に${words.start}のに、${where}（${fmt(start)}）に登場している`, refs: [ref, { kind: 'entity', id: e.id }] })
  }

  // 出来事
  for (const ev of w.events) {
    if (ev.end && lo(ev.end) < lo(ev.start))
      issues.push({ level: 'error', message: `出来事「${ev.title}」の終わりが始まりより前になっている`, refs: [{ kind: 'event', id: ev.id }] })
    for (const id of [...ev.entityIds, ...(ev.placeId ? [ev.placeId] : [])]) {
      const e = ents.get(id)
      if (e) lifeCheck(e, ev.start, ev.end, `出来事「${ev.title}」`, { kind: 'event', id: ev.id })
    }
  }

  // 同じ時刻に2か所
  const placed = w.events.filter((ev) => ev.placeId && precise(ev.start) && (!ev.end || precise(ev.end)))
  for (let i = 0; i < placed.length; i++)
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i]
      const b = placed[j]
      if (a.placeId === b.placeId || !overlaps(a.start, a.end, b.start, b.end)) continue
      for (const id of a.entityIds.filter((x) => b.entityIds.includes(x))) {
        const e = ents.get(id)
        if (!e || !isCharacter(w, e)) continue
        issues.push({
          level: 'error',
          message: `${e.name} が同じ時期に2か所にいる：「${a.title}」（${ents.get(a.placeId!)?.name}）と「${b.title}」（${ents.get(b.placeId!)?.name}）`,
          refs: [{ kind: 'event', id: a.id }, { kind: 'event', id: b.id }],
        })
      }
    }

  // シーン
  for (const r of allScenes(w)) {
    const ev = sceneEvent(w, r.scene)
    const ref: Ref = { kind: 'scene', id: r.scene.id }
    if (!ev) continue
    for (const id of new Set([...r.scene.entityIds, ...(r.scene.povId ? [r.scene.povId] : [])])) {
      const e = ents.get(id)
      if (e) lifeCheck(e, ev.start, ev.end, `${r.work.title} のシーン「${r.scene.title}」`, ref)
    }
  }

  // 関係
  for (const rel of w.relationships) {
    for (const id of [rel.fromId, rel.toId]) {
      const e = ents.get(id)
      if (!e) continue
      if (rel.start && e.end && lo(rel.start) > hi(e.end))
        issues.push({ level: 'warn', message: `関係「${ents.get(rel.fromId)?.name} → ${ents.get(rel.toId)?.name}：${rel.label}」が、${e.name} の${lifeWords(w, e).end}後に始まっている`, refs: [{ kind: 'relationship', id: rel.id }] })
    }
  }

  // 情報開示
  for (const k of w.knowledge) {
    const info = w.infos.find((i) => i.id === k.infoId)
    const truth = info?.eventId ? evs.get(info.eventId) : undefined
    if (k.knower.kind !== 'entity') continue
    const ks = k.sceneId ? findScene(w, k.sceneId) : undefined
    const when = k.eventId ? evs.get(k.eventId) : ks ? sceneEvent(w, ks.scene) : undefined
    const who = ents.get(k.knower.entityId)?.name
    if (truth && when && hi(when.end ?? when.start) < lo(truth.start))
      issues.push({ level: 'warn', message: `${who} が「${info!.title}」を、元になる出来事「${truth.title}」（${fmt(truth.start)}）より前の ${fmt(when.start)} に知っている`, refs: [{ kind: 'knowledge', id: k.id }] })
    if (when) {
      const e = ents.get(k.knower.entityId)
      if (e?.end && lo(when.start) > hi(e.end))
        issues.push({ level: 'error', message: `${e.name} が${lifeWords(w, e).end}後に「${info?.title}」を知っている`, refs: [{ kind: 'knowledge', id: k.id }] })
    }
  }

  // 年表に結びついていないシーン
  for (const work of w.works) {
    const loose = flatScenes(work).filter((r) => !r.scene.eventIds.length)
    if (loose.length)
      issues.push({
        level: 'info',
        message: `${work.title}：年表の出来事に結びついていないシーンが ${loose.length} 件あります（時系列のチェック対象外）。${loose.map((r) => `「${r.scene.title}」`).join('')}`,
        refs: loose.map((r) => ({ kind: 'scene' as const, id: r.scene.id })),
      })
  }

  return issues
}

// ───────── C4 伏線 ─────────

export type FsStatus = 'done' | 'waiting' | 'stale' | 'empty'

export const foreshadowStatus = (w: World, fsId: ID, staleAfter: number): { status: FsStatus; gap: number } => {
  const fs = w.foreshadows.find((f) => f.id === fsId)
  const work = w.works.find((x) => x.id === fs?.workId)
  if (!fs || !work || !fs.links.length) return { status: 'empty', gap: 0 }
  if (fs.links.some((l) => l.role === 'payoff')) return { status: 'done', gap: 0 }
  const scenes = flatScenes(work)
  const last = Math.max(...fs.links.map((l) => scenes.findIndex((r) => r.scene.id === l.sceneId)))
  const gap = scenes.length - 1 - last
  return { status: gap >= staleAfter ? 'stale' : 'waiting', gap }
}
