import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useStore } from './store'
import type { Entity, Foreshadow, FsRole, ID, InfoItem, Knowledge, Relationship, Scene, WEvent, World } from './types'
import { FORMAT_LABEL, FS_ROLE_LABEL, newId } from './types'
import { DateInput, Modal, MultiPicker, Picker, Row, TagsInput } from './ui'
import type { Option } from './ui'
import { allScenes, findScene, flatScenes, sceneDuration, sortEvents } from './analysis'
import type { Ref } from './analysis'
import { fmt } from './date'

export type EditState =
  | { kind: 'entity'; draft: Entity }
  | { kind: 'event'; draft: WEvent }
  | { kind: 'relationship'; draft: Relationship }
  | { kind: 'scene'; draft: Scene; workId: ID; unitId: ID }
  | { kind: 'foreshadow'; draft: Foreshadow }
  | { kind: 'info'; draft: InfoItem }
  | { kind: 'knowledge'; draft: Knowledge }

const Ctx = createContext<{ open: (e: EditState) => void; openRef: (r: Ref) => void } | null>(null)
export const useEditor = () => {
  const c = useContext(Ctx)
  if (!c) throw new Error('EditorProvider がありません')
  return c
}

// ───────── 選択肢 ─────────

export const entityOptions = (w: World, kind?: 'character' | 'place'): Option[] =>
  w.entities
    .filter((e) => !kind || w.types.find((t) => t.id === e.typeId)?.kind === kind)
    .map((e) => ({ id: e.id, label: e.name, group: w.types.find((t) => t.id === e.typeId)?.name }))

export const eventOptions = (w: World): Option[] => sortEvents(w.events).map((e) => ({ id: e.id, label: `${fmt(e.start)}　${e.title}` }))

export const sceneOptions = (w: World, workId?: ID): Option[] =>
  allScenes(w)
    .filter((r) => !workId || r.work.id === workId)
    .map((r) => ({ id: r.scene.id, label: `${r.index + 1}. ${r.scene.title}`, group: workId ? r.unit.title : `${r.work.title} / ${r.unit.title}` }))

// ───────── 新規作成用のひな形 ─────────

export const blankEntity = (typeId: ID): Entity => ({ id: newId(), typeId, name: '', summary: '', fields: [], tags: [] })
export const blankEvent = (start = { y: 0 }): WEvent => ({ id: newId(), title: '', summary: '', start, entityIds: [], tags: [] })
export const blankScene = (): Scene => ({ id: newId(), title: '', summary: '', eventIds: [], entityIds: [], tags: [], next: [], condition: '', flags: '' })
export const blankRelationship = (fromId = '', toId = ''): Relationship => ({ id: newId(), fromId, toId, label: '', note: '' })

const upsert = <T extends { id: ID }>(arr: T[], item: T) => {
  const i = arr.findIndex((x) => x.id === item.id)
  if (i >= 0) arr[i] = item
  else arr.push(item)
}

/** 削除されたIDを、ほかの項目の参照から外す */
export const unlink = (w: World, id: ID) => {
  for (const ev of w.events) {
    ev.entityIds = ev.entityIds.filter((x) => x !== id)
    if (ev.placeId === id) ev.placeId = undefined
  }
  w.relationships = w.relationships.filter((r) => r.fromId !== id && r.toId !== id)
  for (const work of w.works)
    for (const u of work.units)
      for (const s of u.scenes) {
        s.entityIds = s.entityIds.filter((x) => x !== id)
        s.eventIds = s.eventIds.filter((x) => x !== id)
        s.next = s.next.filter((x) => x !== id)
        if (s.povId === id) s.povId = undefined
      }
  for (const f of w.foreshadows) f.links = f.links.filter((l) => l.sceneId !== id)
  w.knowledge = w.knowledge.filter((k) => k.infoId !== id && !(k.knower.kind === 'entity' && k.knower.entityId === id))
  for (const k of w.knowledge) {
    if (k.eventId === id) k.eventId = undefined
    if (k.sceneId === id) k.sceneId = undefined
  }
  for (const i of w.infos) if (i.eventId === id) i.eventId = undefined
}

export function EditorProvider({ children }: { children: ReactNode }) {
  const [edit, setEdit] = useState<EditState | null>(null)
  const { world } = useStore()

  const openRef = (r: Ref) => {
    const w = world
    if (r.kind === 'entity') { const d = w.entities.find((x) => x.id === r.id); if (d) setEdit({ kind: 'entity', draft: structuredClone(d) }) }
    if (r.kind === 'event') { const d = w.events.find((x) => x.id === r.id); if (d) setEdit({ kind: 'event', draft: structuredClone(d) }) }
    if (r.kind === 'relationship') { const d = w.relationships.find((x) => x.id === r.id); if (d) setEdit({ kind: 'relationship', draft: structuredClone(d) }) }
    if (r.kind === 'knowledge') { const d = w.knowledge.find((x) => x.id === r.id); if (d) setEdit({ kind: 'knowledge', draft: structuredClone(d) }) }
    if (r.kind === 'scene') { const s = findScene(w, r.id); if (s) setEdit({ kind: 'scene', draft: structuredClone(s.scene), workId: s.work.id, unitId: s.unit.id }) }
  }

  return (
    <Ctx.Provider value={{ open: setEdit, openRef }}>
      {children}
      {edit && <EditorHost edit={edit} close={() => setEdit(null)} />}
    </Ctx.Provider>
  )
}

function Foot({ onSave, onDelete, onClose }: { onSave: () => void; onDelete?: () => void; onClose: () => void }) {
  return (
    <>
      {onDelete && (
        <button className="danger" onClick={onDelete}>
          <Trash2 size={14} /> 削除
        </button>
      )}
      <span className="spacer" />
      <button onClick={onClose}>キャンセル</button>
      <button className="primary" onClick={onSave}>保存</button>
    </>
  )
}

function EditorHost({ edit, close }: { edit: EditState; close: () => void }) {
  const { world, update } = useStore()
  const [s, setS] = useState<EditState>(edit)
  const exists = (() => {
    switch (s.kind) {
      case 'entity': return world.entities.some((x) => x.id === s.draft.id)
      case 'event': return world.events.some((x) => x.id === s.draft.id)
      case 'relationship': return world.relationships.some((x) => x.id === s.draft.id)
      case 'scene': return !!findScene(world, s.draft.id)
      case 'foreshadow': return world.foreshadows.some((x) => x.id === s.draft.id)
      case 'info': return world.infos.some((x) => x.id === s.draft.id)
      case 'knowledge': return world.knowledge.some((x) => x.id === s.draft.id)
    }
  })()

  const save = () => {
    update((w) => {
      switch (s.kind) {
        case 'entity': upsert(w.entities, { ...s.draft, name: s.draft.name || '（名前なし）' }); break
        case 'event': upsert(w.events, { ...s.draft, title: s.draft.title || '（無題の出来事）' }); break
        case 'relationship': upsert(w.relationships, s.draft); break
        case 'foreshadow': upsert(w.foreshadows, { ...s.draft, title: s.draft.title || '（無題の伏線）' }); break
        case 'info': upsert(w.infos, { ...s.draft, title: s.draft.title || '（無題の情報）' }); break
        case 'knowledge': upsert(w.knowledge, s.draft); break
        case 'scene': {
          const work = w.works.find((x) => x.id === s.workId)
          if (!work) break
          const from = work.units.find((u) => u.scenes.some((x) => x.id === s.draft.id))
          // 本文とカットは別の画面で編集するので、保存されている最新のものを残す
          const current = from?.scenes.find((x) => x.id === s.draft.id)
          const draft = { ...s.draft, title: s.draft.title || '（無題）', body: current ? current.body : s.draft.body, cuts: current ? current.cuts : s.draft.cuts }
          const to = work.units.find((u) => u.id === s.unitId)
          if (from && from === to) from.scenes[from.scenes.findIndex((x) => x.id === draft.id)] = draft
          else {
            if (from) from.scenes = from.scenes.filter((x) => x.id !== draft.id)
            to?.scenes.push(draft)
          }
        }
      }
    })
    close()
  }

  const del = () => {
    if (!confirm('削除しますか？（ほかの項目からの参照も外れます）')) return
    update((w) => {
      const id = s.draft.id
      switch (s.kind) {
        case 'entity': w.entities = w.entities.filter((x) => x.id !== id); break
        case 'event': w.events = w.events.filter((x) => x.id !== id); break
        case 'relationship': w.relationships = w.relationships.filter((x) => x.id !== id); break
        case 'foreshadow': w.foreshadows = w.foreshadows.filter((x) => x.id !== id); break
        case 'info': w.infos = w.infos.filter((x) => x.id !== id); break
        case 'knowledge': w.knowledge = w.knowledge.filter((x) => x.id !== id); break
        case 'scene': for (const wk of w.works) for (const u of wk.units) u.scenes = u.scenes.filter((x) => x.id !== id)
      }
      unlink(w, id)
    })
    close()
  }

  const foot = <Foot onSave={save} onDelete={exists ? del : undefined} onClose={close} />

  switch (s.kind) {
    case 'entity': {
      const d = s.draft
      const set = (p: Partial<Entity>) => setS({ ...s, draft: { ...d, ...p } })
      const kind = world.types.find((t) => t.id === d.typeId)?.kind
      return (
        <Modal title={exists ? `${d.name} を編集` : '世界観の項目を追加'} onClose={close} footer={foot}>
          <Row label="名前"><input autoFocus value={d.name} onChange={(e) => set({ name: e.target.value })} /></Row>
          <Row label="別名" hint="本文でこの名前が出てきても同じ項目へのリンクになります（2文字以上）">
            <TagsInput value={d.aliases ?? []} onChange={(aliases) => set({ aliases })} placeholder="空白で区切る　例：陛下 王様" />
          </Row>
          <Row label="種類">
            <select value={d.typeId} onChange={(e) => set({ typeId: e.target.value })}>
              {world.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Row>
          <Row label="概要"><textarea rows={3} value={d.summary} onChange={(e) => set({ summary: e.target.value })} /></Row>
          <Row label={kind === 'character' ? '生まれた日' : '成立・建設'} hint="空欄なら不明。矛盾チェックと時点ビューで使います">
            <DateInput value={d.start} onChange={(v) => set({ start: v })} />
          </Row>
          <Row label={kind === 'character' ? '死んだ日' : '消滅・崩壊'}>
            <DateInput value={d.end} onChange={(v) => set({ end: v })} />
          </Row>
          <Row label="自由項目">
            <div className="fields">
              {d.fields.map((f, i) => (
                <div key={i} className="field-row">
                  <input value={f.key} placeholder="項目名" onChange={(e) => set({ fields: d.fields.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)) })} />
                  <input value={f.value} placeholder="内容" onChange={(e) => set({ fields: d.fields.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />
                  <button className="icon" onClick={() => set({ fields: d.fields.filter((_, j) => j !== i) })} aria-label="項目を削除"><Trash2 size={14} /></button>
                </div>
              ))}
              <button className="small" onClick={() => set({ fields: [...d.fields, { key: '', value: '' }] })}><Plus size={14} /> 項目を追加</button>
            </div>
          </Row>
          <Row label="タグ"><TagsInput value={d.tags} onChange={(tags) => set({ tags })} /></Row>
        </Modal>
      )
    }
    case 'event': {
      const d = s.draft
      const set = (p: Partial<WEvent>) => setS({ ...s, draft: { ...d, ...p } })
      return (
        <Modal title={exists ? '出来事を編集' : '出来事を追加'} onClose={close} footer={foot}>
          <Row label="出来事"><input autoFocus value={d.title} onChange={(e) => set({ title: e.target.value })} /></Row>
          <Row label="いつ（始まり）"><DateInput required value={d.start} onChange={(v) => v && set({ start: v })} /></Row>
          <Row label="いつ（終わり）" hint="期間がある出来事だけ"><DateInput value={d.end} onChange={(v) => set({ end: v })} /></Row>
          <Row label="場所"><Picker options={entityOptions(world, 'place')} value={d.placeId} onChange={(v) => set({ placeId: v })} /></Row>
          <Row label="関わるもの" hint="キャラ・組織・アイテムなど">
            <MultiPicker options={entityOptions(world).filter((o) => o.id !== d.placeId)} value={d.entityIds} onChange={(entityIds) => set({ entityIds })} />
          </Row>
          <Row label="内容"><textarea rows={4} value={d.summary} onChange={(e) => set({ summary: e.target.value })} /></Row>
          <Row label="タグ"><TagsInput value={d.tags} onChange={(tags) => set({ tags })} /></Row>
        </Modal>
      )
    }
    case 'relationship': {
      const d = s.draft
      const set = (p: Partial<Relationship>) => setS({ ...s, draft: { ...d, ...p } })
      const opts = entityOptions(world)
      return (
        <Modal title={exists ? '関係を編集' : '関係を追加'} onClose={close} footer={foot}>
          <Row label="だれが"><Picker options={opts} value={d.fromId} onChange={(v) => set({ fromId: v ?? '' })} empty="選ぶ" /></Row>
          <Row label="だれに"><Picker options={opts} value={d.toId} onChange={(v) => set({ toId: v ?? '' })} empty="選ぶ" /></Row>
          <Row label="関係"><input value={d.label} placeholder="例：相棒、敵対、仕える" onChange={(e) => set({ label: e.target.value })} /></Row>
          <Row label="いつから" hint="空欄なら最初から"><DateInput value={d.start} onChange={(v) => set({ start: v })} /></Row>
          <Row label="いつまで" hint="空欄なら続いている"><DateInput value={d.end} onChange={(v) => set({ end: v })} /></Row>
          <Row label="メモ"><textarea rows={2} value={d.note} onChange={(e) => set({ note: e.target.value })} /></Row>
        </Modal>
      )
    }
    case 'scene': {
      const d = s.draft
      const set = (p: Partial<Scene>) => setS({ ...s, draft: { ...d, ...p } })
      const work = world.works.find((x) => x.id === s.workId)
      if (!work) return null
      const L = FORMAT_LABEL[work.format]
      return (
        <Modal title={`${L.scene}を${exists ? '編集' : '追加'}（${work.title}）`} onClose={close} footer={foot}>
          <Row label="タイトル"><input autoFocus value={d.title} onChange={(e) => set({ title: e.target.value })} /></Row>
          <Row label={L.unit}>
            <select value={s.unitId} onChange={(e) => setS({ ...s, unitId: e.target.value })}>
              {work.units.map((u) => <option key={u.id} value={u.id}>{u.title}</option>)}
            </select>
          </Row>
          <Row label="内容"><textarea rows={4} value={d.summary} onChange={(e) => set({ summary: e.target.value })} /></Row>
          <Row label="年表の出来事" hint="このシーンで描く出来事。時系列順の並べ替えと矛盾チェックに使います">
            <MultiPicker options={eventOptions(world)} value={d.eventIds} onChange={(eventIds) => set({ eventIds })} />
          </Row>
          <Row label="登場するもの" hint="出来事に付いているもの以外に、このシーンだけに出るもの">
            <MultiPicker options={entityOptions(world)} value={d.entityIds} onChange={(entityIds) => set({ entityIds })} />
          </Row>
          {work.format === 'novel' && (
            <Row label="視点人物"><Picker options={entityOptions(world, 'character')} value={d.povId} onChange={(v) => set({ povId: v })} /></Row>
          )}
          {work.format === 'video' && (
            d.cuts?.length ? (
              <Row label="尺（秒）" hint="カット表の秒数の合計です。カット表で編集してください">
                <span>{sceneDuration(d)}秒（{d.cuts.length}カット）</span>
              </Row>
            ) : (
              <Row label="尺（秒）" hint="カット表でカットを追加すると、カットの合計になります">
                <input type="number" min={0} value={d.durationSec ?? ''} onChange={(e) => set({ durationSec: e.target.value === '' ? undefined : Number(e.target.value) })} />
              </Row>
            )
          )}
          {work.format === 'game' && (
            <>
              <Row label="発生条件"><input value={d.condition} placeholder="例：セラの好感度 ≥ 3" onChange={(e) => set({ condition: e.target.value })} /></Row>
              <Row label="立つフラグ"><input value={d.flags} placeholder="例：met_sera" onChange={(e) => set({ flags: e.target.value })} /></Row>
              <Row label="分岐先"><MultiPicker options={sceneOptions(world, work.id).filter((o) => o.id !== d.id)} value={d.next} onChange={(next) => set({ next })} /></Row>
            </>
          )}
          <Row label="タグ"><TagsInput value={d.tags} onChange={(tags) => set({ tags })} /></Row>
        </Modal>
      )
    }
    case 'foreshadow': {
      const d = s.draft
      const set = (p: Partial<Foreshadow>) => setS({ ...s, draft: { ...d, ...p } })
      const work = world.works.find((x) => x.id === d.workId)
      const scenes = work ? flatScenes(work) : []
      const links = d.links.slice().sort((a, b) => scenes.findIndex((r) => r.scene.id === a.sceneId) - scenes.findIndex((r) => r.scene.id === b.sceneId))
      return (
        <Modal title={exists ? '伏線を編集' : '伏線を追加'} onClose={close} footer={foot}>
          <Row label="伏線"><input autoFocus value={d.title} onChange={(e) => set({ title: e.target.value })} /></Row>
          <Row label="作品">
            <select value={d.workId} onChange={(e) => set({ workId: e.target.value, links: [] })}>
              {world.works.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </select>
          </Row>
          <Row label="メモ"><textarea rows={2} value={d.note} onChange={(e) => set({ note: e.target.value })} /></Row>
          <Row label="シーン">
            <div className="fields">
              {links.map((l) => (
                <div key={l.sceneId} className="field-row">
                  <select value={l.role} onChange={(e) => set({ links: d.links.map((x) => (x.sceneId === l.sceneId ? { ...x, role: e.target.value as FsRole } : x)) })}>
                    {(Object.keys(FS_ROLE_LABEL) as FsRole[]).map((r) => <option key={r} value={r}>{FS_ROLE_LABEL[r]}</option>)}
                  </select>
                  <span className="grow">{sceneOptions(world, d.workId).find((o) => o.id === l.sceneId)?.label}</span>
                  <button className="icon" onClick={() => set({ links: d.links.filter((x) => x.sceneId !== l.sceneId) })} aria-label="外す"><Trash2 size={14} /></button>
                </div>
              ))}
              <Picker
                options={sceneOptions(world, d.workId).filter((o) => !d.links.some((l) => l.sceneId === o.id))}
                onChange={(v) => v && set({ links: [...d.links, { sceneId: v, role: d.links.length ? 'hint' : 'plant' }] })}
                empty="＋ シーンを結びつける"
              />
            </div>
          </Row>
        </Modal>
      )
    }
    case 'info': {
      const d = s.draft
      const set = (p: Partial<InfoItem>) => setS({ ...s, draft: { ...d, ...p } })
      return (
        <Modal title={exists ? '情報を編集' : '情報を追加'} onClose={close} footer={foot}>
          <Row label="情報"><input autoFocus value={d.title} placeholder="例：宰相が黒幕" onChange={(e) => set({ title: e.target.value })} /></Row>
          <Row label="詳しく"><textarea rows={3} value={d.detail} onChange={(e) => set({ detail: e.target.value })} /></Row>
          <Row label="元になる出来事" hint="これより前にキャラが知っていたら警告します">
            <Picker options={eventOptions(world)} value={d.eventId} onChange={(v) => set({ eventId: v })} />
          </Row>
        </Modal>
      )
    }
    case 'knowledge': {
      const d = s.draft
      const set = (p: Partial<Knowledge>) => setS({ ...s, draft: { ...d, ...p } })
      const info = world.infos.find((i) => i.id === d.infoId)
      const isAud = d.knower.kind === 'audience'
      const who = d.knower.kind === 'entity' ? world.entities.find((e) => e.id === (d.knower as { entityId: ID }).entityId)?.name : `${world.works.find((x) => x.id === (d.knower as { workId: ID }).workId)?.title} の受け手`
      const workId = d.knower.kind === 'audience' ? d.knower.workId : undefined
      return (
        <Modal title={`「${info?.title}」を ${who} が知る`} onClose={close} footer={foot}>
          {!isAud && (
            <Row label="知る時点（出来事）" hint="世界の中でいつ知るか">
              <Picker options={eventOptions(world)} value={d.eventId} onChange={(v) => set({ eventId: v })} />
            </Row>
          )}
          <Row label="知る場面" hint={isAud ? 'プレイヤー・視聴者がどのシーンで知るか。ゲームはルートごとに登録できます' : '作品の中で描く場面（任意）'}>
            <Picker options={sceneOptions(world, workId)} value={d.sceneId} onChange={(v) => set({ sceneId: v })} />
          </Row>
          <Row label="メモ"><textarea rows={2} value={d.note} onChange={(e) => set({ note: e.target.value })} /></Row>
        </Modal>
      )
    }
  }
}
