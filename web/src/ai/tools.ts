import type Anthropic from '@anthropic-ai/sdk'
import type { Entity, ID, Relationship, WDate, WEvent, World } from '../types'
import { newId } from '../types'
import { allScenes, checkWorld, findScene, isCharacter, relationActive, snapshot, sortEvents } from '../analysis'
import { fmt, fmtRange } from '../date'

/* ---------- AI に渡す世界の要約 ---------- */

const d = (x?: WDate) => (x ? fmt(x) : '')

/** 世界全体の要約（本文と画像は含めない。必要なら道具で読む） */
export const worldDigest = (w: World) => {
  const tname = (id: ID) => w.types.find((t) => t.id === id)?.name ?? '?'
  const ename = (id?: ID) => (id ? w.entities.find((e) => e.id === id)?.name ?? '?' : '')
  const lines: string[] = []
  lines.push(`# 世界「${w.name}」`)
  if (w.note) lines.push(w.note)
  lines.push('', '## 項目の種類', ...w.types.map((t) => `- ${t.id}: ${t.name}（${t.kind}）`))
  lines.push('', '## 世界観の項目（id | 種類 | 名前 | 別名 | 期間 | 概要）')
  for (const e of w.entities) {
    lines.push(`- ${e.id} | ${tname(e.typeId)} | ${e.name} | ${(e.aliases ?? []).join('、')} | ${d(e.start)}〜${d(e.end)} | ${e.summary}`)
  }
  lines.push('', '## 関係（id | from → to | 内容 | 期間）')
  for (const r of w.relationships) lines.push(`- ${r.id} | ${ename(r.fromId)}(${r.fromId}) → ${ename(r.toId)}(${r.toId}) | ${r.label} | ${d(r.start)}〜${d(r.end)}`)
  lines.push('', '## 年表の出来事（id | 日時 | タイトル | 場所 | 関わる項目）')
  for (const ev of sortEvents(w.events)) {
    lines.push(`- ${ev.id} | ${fmtRange(ev.start, ev.end)} | ${ev.title} | ${ename(ev.placeId)} | ${ev.entityIds.map(ename).join('、')}`)
  }
  lines.push('', '## 作品とシーン（シーンid | 題名 | 出来事 | 本文の字数）')
  for (const wk of w.works) {
    lines.push(`### ${wk.title}（${wk.format}, id ${wk.id}）`)
    for (const u of wk.units) {
      lines.push(`- ${u.title}`)
      for (const s of u.scenes) lines.push(`  - ${s.id} | ${s.title} | ${s.eventIds.map((x) => w.events.find((e) => e.id === x)?.title ?? '?').join('、')} | ${(s.body ?? '').length}字`)
    }
  }
  return lines.join('\n')
}

/* ---------- 道具の定義 ---------- */

const dateSchema = {
  type: 'object',
  description: '世界の中の日時。月・日は省略できる',
  properties: { y: { type: 'integer' }, m: { type: 'integer' }, d: { type: 'integer' } },
  required: ['y'],
} as const

const nullableDate = { anyOf: [dateSchema, { type: 'null' }], description: '日時。null で消す' } as const

export const TOOLS: Anthropic.Tool[] = [
  {
    name: 'get_entity',
    description: '世界観の項目1つの詳細（項目、関係、関わる出来事、登場シーン）を読む。',
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'get_scene',
    description: 'シーン1つの設定と本文を読む。',
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'search_text',
    description: '世界観・出来事・シーンの本文などから文字列を探す。',
    input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'run_checks',
    description: 'アプリ内の矛盾チェック（死後の登場、同時に別の場所にいる、知る前に話す など）の結果を読む。',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'snapshot_at',
    description: 'ある時点で生きているキャラ、年齢、その時点で有効な関係を読む。',
    input_schema: { type: 'object', properties: { date: dateSchema }, required: ['date'] },
  },
  {
    name: 'update_entity',
    description: '世界観の項目を変更する。変えたいフィールドだけ渡す。ユーザーの承認後に反映される。',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        summary: { type: 'string' },
        aliases: { type: 'array', items: { type: 'string' } },
        start: nullableDate,
        end: nullableDate,
        reason: { type: 'string', description: '変更する理由（ユーザーに見せる）' },
      },
      required: ['id', 'reason'],
    },
  },
  {
    name: 'create_entity',
    description: '世界観の項目を新しく作る。ユーザーの承認後に反映される。',
    input_schema: {
      type: 'object',
      properties: {
        typeId: { type: 'string' },
        name: { type: 'string' },
        summary: { type: 'string' },
        start: dateSchema,
        end: dateSchema,
        reason: { type: 'string' },
      },
      required: ['typeId', 'name', 'reason'],
    },
  },
  {
    name: 'set_relationship',
    description: '人物などの関係を作る（id なし）か変更する（id あり）。ユーザーの承認後に反映される。',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '変更するときだけ' },
        fromId: { type: 'string' },
        toId: { type: 'string' },
        label: { type: 'string', description: '関係の内容（例：師弟、敵対、恋人）' },
        start: nullableDate,
        end: nullableDate,
        note: { type: 'string' },
        reason: { type: 'string' },
      },
      required: ['reason'],
    },
  },
  {
    name: 'delete_relationship',
    description: '関係を削除する。ユーザーの承認後に反映される。',
    input_schema: { type: 'object', properties: { id: { type: 'string' }, reason: { type: 'string' } }, required: ['id', 'reason'] },
  },
  {
    name: 'set_event',
    description: '年表の出来事を作る（id なし）か変更する（id あり）。ユーザーの承認後に反映される。',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '変更するときだけ' },
        title: { type: 'string' },
        summary: { type: 'string' },
        start: dateSchema,
        end: nullableDate,
        placeId: { type: ['string', 'null'] },
        entityIds: { type: 'array', items: { type: 'string' } },
        reason: { type: 'string' },
      },
      required: ['reason'],
    },
  },
  {
    name: 'update_scene',
    description: 'シーンの題名・あらすじ・本文・出来事・登場項目を変更する。本文は全文を渡す。ユーザーの承認後に反映される。',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        summary: { type: 'string' },
        body: { type: 'string' },
        eventIds: { type: 'array', items: { type: 'string' } },
        entityIds: { type: 'array', items: { type: 'string' } },
        reason: { type: 'string' },
      },
      required: ['id', 'reason'],
    },
  },
]

export const WRITE_TOOLS = new Set(['update_entity', 'create_entity', 'set_relationship', 'delete_relationship', 'set_event', 'update_scene'])

/* ---------- 入力の確認（モデルの出力は信用しない） ---------- */

type Input = Record<string, unknown>
const str = (x: unknown) => (typeof x === 'string' ? x : undefined)
const strs = (x: unknown) => (Array.isArray(x) && x.every((v) => typeof v === 'string') ? (x as string[]) : undefined)
const isDate = (x: unknown): x is WDate =>
  !!x && typeof x === 'object' && Number.isInteger((x as WDate).y) && ['m', 'd'].every((k) => (x as Record<string, unknown>)[k] === undefined || Number.isInteger((x as Record<string, unknown>)[k]))
const cleanDate = (x: WDate): WDate => ({ y: x.y, ...(x.m ? { m: x.m } : {}), ...(x.d ? { d: x.d } : {}) })
/** undefined = 変えない、null = 消す、日付 = 設定 */
const optDate = (x: unknown): WDate | null | undefined | 'bad' => (x === undefined ? undefined : x === null ? null : isDate(x) ? cleanDate(x) : 'bad')

class InputError extends Error {}
const need = <T,>(v: T | undefined, what: string): T => {
  if (v === undefined) throw new InputError(`${what} がありません`)
  return v
}

/* ---------- 読む道具 ---------- */

const read = (w: World, name: string, input: Input): string => {
  const ename = (id?: ID) => (id ? w.entities.find((e) => e.id === id)?.name ?? '?' : '')
  switch (name) {
    case 'get_entity': {
      const e = w.entities.find((x) => x.id === str(input.id))
      if (!e) throw new InputError('その id の項目はありません')
      const rels = w.relationships.filter((r) => r.fromId === e.id || r.toId === e.id)
      const evs = sortEvents(w.events.filter((ev) => ev.entityIds.includes(e.id) || ev.placeId === e.id))
      const scenes = allScenes(w).filter((r) => r.scene.entityIds.includes(e.id) || (r.scene.body ?? '').includes(e.name))
      return JSON.stringify({
        ...e,
        media: e.media?.map((m) => ({ kind: m.kind, caption: m.caption })),
        relationships: rels.map((r) => ({ id: r.id, from: ename(r.fromId), to: ename(r.toId), label: r.label, start: r.start, end: r.end, note: r.note })),
        events: evs.map((ev) => ({ id: ev.id, when: fmtRange(ev.start, ev.end), title: ev.title })),
        scenes: scenes.map((r) => ({ id: r.scene.id, work: r.work.title, title: r.scene.title })),
      })
    }
    case 'get_scene': {
      const r = findScene(w, str(input.id))
      if (!r) throw new InputError('その id のシーンはありません')
      const { cuts, ...s } = r.scene
      return JSON.stringify({ work: r.work.title, unit: r.unit.title, ...s, cuts: cuts?.length ?? 0 })
    }
    case 'search_text': {
      const q = need(str(input.query), 'query').toLowerCase()
      const hits: string[] = []
      const around = (t: string) => {
        const i = t.toLowerCase().indexOf(q)
        return i < 0 ? '' : t.slice(Math.max(0, i - 40), i + q.length + 40)
      }
      for (const e of w.entities) if (`${e.name} ${e.summary} ${e.fields.map((f) => f.value).join(' ')}`.toLowerCase().includes(q)) hits.push(`項目 ${e.id} ${e.name}: ${e.summary}`)
      for (const ev of w.events) if (`${ev.title} ${ev.summary}`.toLowerCase().includes(q)) hits.push(`出来事 ${ev.id} ${ev.title}: ${ev.summary}`)
      for (const r of allScenes(w)) {
        const s = r.scene
        if (`${s.title} ${s.summary}`.toLowerCase().includes(q)) hits.push(`シーン ${s.id} ${s.title}: ${s.summary}`)
        if (around(s.body ?? '')) hits.push(`本文 ${s.id} ${s.title}: …${around(s.body ?? '')}…`)
      }
      return hits.length ? hits.slice(0, 40).join('\n') : '見つかりません'
    }
    case 'run_checks': {
      const issues = checkWorld(w)
      return issues.length ? issues.map((i) => `[${i.level}] ${i.message}（${i.refs.map((r) => `${r.kind}:${r.id}`).join(', ')}）`).join('\n') : '問題は見つかりませんでした'
    }
    case 'snapshot_at': {
      if (!isDate(input.date)) throw new InputError('date が正しくありません')
      const at = cleanDate(input.date)
      const snap = snapshot(w, at).filter((s) => isCharacter(w, s.entity))
      return JSON.stringify({
        characters: snap.map((s) => ({
          name: s.entity.name,
          life: s.life,
          age: s.life === 'alive' && s.entity.start ? at.y - s.entity.start.y : undefined,
          place: s.place?.name,
          now: s.current.map((e) => e.title),
        })),
        relationships: w.relationships.filter((r) => relationActive(r, at)).map((r) => `${ename(r.fromId)}→${ename(r.toId)}: ${r.label}`),
      })
    }
  }
  throw new InputError(`知らない道具です: ${name}`)
}

/* ---------- 変える道具：承認前に「変更案」を作る ---------- */

export interface Change {
  title: string
  reason: string
  /** 画面に出す差分（項目, 変更前, 変更後） */
  diff: [string, string, string][]
  apply: (w: World) => void
}

const show = (v: unknown): string => {
  if (v === undefined || v === null || v === '') return '（なし）'
  if (Array.isArray(v)) return v.join('、') || '（なし）'
  if (typeof v === 'object') return fmt(v as WDate)
  return String(v)
}

const propose = (w: World, name: string, input: Input): Change => {
  const reason = str(input.reason) ?? ''
  const ename = (id?: ID) => (id ? w.entities.find((e) => e.id === id)?.name ?? '?' : '')
  const checkIds = (ids: string[] | undefined, kind: 'entity' | 'event') => {
    for (const id of ids ?? []) {
      if (kind === 'entity' && !w.entities.some((e) => e.id === id)) throw new InputError(`項目 ${id} はありません`)
      if (kind === 'event' && !w.events.some((e) => e.id === id)) throw new InputError(`出来事 ${id} はありません`)
    }
  }
  const datePatch = (key: 'start' | 'end') => {
    const v = optDate(input[key])
    if (v === 'bad') throw new InputError(`${key} の日付が正しくありません`)
    return v
  }

  switch (name) {
    case 'update_entity': {
      const e = w.entities.find((x) => x.id === str(input.id))
      if (!e) throw new InputError('その id の項目はありません')
      const p: Omit<Partial<Entity>, "start" | "end"> & { start?: WDate | null; end?: WDate | null } = {}
      if (str(input.name) !== undefined) p.name = str(input.name)
      if (str(input.summary) !== undefined) p.summary = str(input.summary)
      if (strs(input.aliases)) p.aliases = strs(input.aliases)
      const s = datePatch('start')
      const en = datePatch('end')
      if (s !== undefined) p.start = s
      if (en !== undefined) p.end = en
      const labels: Record<string, string> = { name: '名前', summary: '概要', aliases: '別名', start: '始まり', end: '終わり' }
      return {
        title: `「${e.name}」を変更`,
        reason,
        diff: Object.keys(p).map((k) => [labels[k], show(e[k as keyof Entity]), show(p[k as keyof typeof p])] as [string, string, string]).filter(([, a, b]) => a !== b),
        apply: (x) => {
          const t = x.entities.find((y) => y.id === e.id)
          if (!t) return
          for (const [k, v] of Object.entries(p)) {
            if (v === null) delete t[k as 'start' | 'end']
            else Object.assign(t, { [k]: v })
          }
        },
      }
    }
    case 'create_entity': {
      const typeId = need(str(input.typeId), 'typeId')
      if (!w.types.some((t) => t.id === typeId)) throw new InputError('その typeId の種類はありません')
      const ent: Entity = { id: newId(), typeId, name: need(str(input.name), 'name'), summary: str(input.summary) ?? '', fields: [], tags: [] }
      if (isDate(input.start)) ent.start = cleanDate(input.start)
      if (isDate(input.end)) ent.end = cleanDate(input.end)
      return {
        title: `「${ent.name}」を追加`,
        reason,
        diff: [['種類', '', w.types.find((t) => t.id === typeId)!.name], ['概要', '', show(ent.summary)], ['期間', '', `${show(ent.start)}〜${ent.end ? show(ent.end) : ''}`]],
        apply: (x) => void x.entities.push(structuredClone(ent)),
      }
    }
    case 'set_relationship': {
      const id = str(input.id)
      const cur = id ? w.relationships.find((r) => r.id === id) : undefined
      if (id && !cur) throw new InputError('その id の関係はありません')
      const next: Relationship = cur ? { ...cur } : { id: newId(), fromId: '', toId: '', label: '', note: '' }
      if (str(input.fromId) !== undefined) next.fromId = str(input.fromId)!
      if (str(input.toId) !== undefined) next.toId = str(input.toId)!
      if (str(input.label) !== undefined) next.label = str(input.label)!
      if (str(input.note) !== undefined) next.note = str(input.note)!
      for (const k of ['start', 'end'] as const) {
        const v = datePatch(k)
        if (v === null) delete next[k]
        else if (v) next[k] = v
      }
      checkIds([next.fromId, next.toId], 'entity')
      if (next.fromId === next.toId) throw new InputError('同じ項目どうしの関係は作れません')
      const row = (r?: Relationship) => (r ? `${ename(r.fromId)} → ${ename(r.toId)}：${r.label}（${show(r.start)}〜${r.end ? show(r.end) : ''}）` : '')
      return {
        title: cur ? '関係を変更' : '関係を追加',
        reason,
        diff: [['関係', row(cur), row(next)]],
        apply: (x) => {
          const i = x.relationships.findIndex((r) => r.id === next.id)
          if (i >= 0) x.relationships[i] = structuredClone(next)
          else x.relationships.push(structuredClone(next))
        },
      }
    }
    case 'delete_relationship': {
      const r = w.relationships.find((x) => x.id === str(input.id))
      if (!r) throw new InputError('その id の関係はありません')
      return {
        title: '関係を削除',
        reason,
        diff: [['関係', `${ename(r.fromId)} → ${ename(r.toId)}：${r.label}`, '（削除）']],
        apply: (x) => {
          x.relationships = x.relationships.filter((y) => y.id !== r.id)
        },
      }
    }
    case 'set_event': {
      const id = str(input.id)
      const cur = id ? w.events.find((e) => e.id === id) : undefined
      if (id && !cur) throw new InputError('その id の出来事はありません')
      if (!cur && !isDate(input.start)) throw new InputError('新しい出来事には start が必要です')
      const next: WEvent = cur ? structuredClone(cur) : { id: newId(), title: '', summary: '', start: { y: 0 }, entityIds: [], tags: [] }
      if (str(input.title) !== undefined) next.title = str(input.title)!
      if (str(input.summary) !== undefined) next.summary = str(input.summary)!
      if (isDate(input.start)) next.start = cleanDate(input.start)
      const en = datePatch('end')
      if (en === null) delete next.end
      else if (en) next.end = en
      if (input.placeId === null) delete next.placeId
      else if (str(input.placeId) !== undefined) next.placeId = str(input.placeId)
      if (strs(input.entityIds)) next.entityIds = strs(input.entityIds)!
      checkIds([...next.entityIds, ...(next.placeId ? [next.placeId] : [])], 'entity')
      const fields: [string, (e?: WEvent) => string][] = [
        ['タイトル', (e) => e?.title ?? ''],
        ['日時', (e) => (e ? fmtRange(e.start, e.end) : '')],
        ['場所', (e) => ename(e?.placeId)],
        ['関わる項目', (e) => (e?.entityIds ?? []).map(ename).join('、')],
        ['概要', (e) => e?.summary ?? ''],
      ]
      return {
        title: cur ? `出来事「${cur.title}」を変更` : `出来事「${next.title}」を追加`,
        reason,
        diff: fields.map(([k, f]) => [k, f(cur), f(next)] as [string, string, string]).filter(([, a, b]) => a !== b),
        apply: (x) => {
          const i = x.events.findIndex((e) => e.id === next.id)
          if (i >= 0) x.events[i] = structuredClone(next)
          else x.events.push(structuredClone(next))
        },
      }
    }
    case 'update_scene': {
      const r = findScene(w, str(input.id))
      if (!r) throw new InputError('その id のシーンはありません')
      const s = r.scene
      checkIds(strs(input.eventIds), 'event')
      checkIds(strs(input.entityIds), 'entity')
      const p: Record<string, string | string[]> = {}
      for (const k of ['title', 'summary', 'body'] as const) if (str(input[k]) !== undefined) p[k] = str(input[k])!
      for (const k of ['eventIds', 'entityIds'] as const) if (strs(input[k])) p[k] = strs(input[k])!
      const label: Record<string, string> = { title: '題名', summary: 'あらすじ', body: '本文', eventIds: '出来事', entityIds: '登場' }
      const view = (k: string, v: unknown) =>
        k === 'eventIds' ? (v as string[]).map((x) => w.events.find((e) => e.id === x)?.title ?? '?').join('、') : k === 'entityIds' ? (v as string[]).map(ename).join('、') : show(v)
      return {
        title: `シーン「${s.title}」を変更`,
        reason,
        diff: Object.keys(p).map((k) => [label[k], view(k, s[k as 'title'] ?? ''), view(k, p[k])]),
        apply: (x) => {
          for (const wk of x.works) for (const u of wk.units) for (const t of u.scenes) if (t.id === s.id) Object.assign(t, structuredClone(p))
        },
      }
    }
  }
  throw new InputError(`知らない道具です: ${name}`)
}

/** 道具を実行する。読む道具は結果の文字列、変える道具は承認待ちの変更案を返す */
export const runTool = (w: World, name: string, rawInput: unknown): { text: string } | { change: Change } | { error: string } => {
  const input = rawInput && typeof rawInput === 'object' ? (rawInput as Input) : {}
  try {
    if (WRITE_TOOLS.has(name)) return { change: propose(w, name, input) }
    return { text: read(w, name, input) }
  } catch (e) {
    if (e instanceof InputError) return { error: e.message }
    throw e
  }
}
