import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, PenLine, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../store'
import { unlink, useEditor } from '../editors'
import { useNav } from '../nav'
import { useWriting } from '../writing'
import { allScenes, isCharacter, sceneEntityIds, sortEvents } from '../analysis'
import { buildMatcher, mentionedIds } from '../mentions'
import { fmt, fmtRange } from '../date'
import { DateInput, Empty, TagsInput } from '../ui'
import { MediaBoard } from '../media'
import type { Entity, ID, Relationship } from '../types'
import { newId } from '../types'

/** 項目の詳細。表示されている内容をそのまま書き換えられる（保存は自動） */
export function EntityDetail({ id, onBack, isNew }: { id: ID; onBack: () => void; isNew?: boolean }) {
  const { world, update } = useStore()
  const { openRef } = useEditor()
  const { showEntity } = useNav()
  const { sceneId, setSceneId } = useWriting()
  const e = world.entities.find((x) => x.id === id)
  const matcher = useMemo(() => buildMatcher(world), [world])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [relTo, setRelTo] = useState('')
  const [relLabel, setRelLabel] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)

  // 作ったばかりの項目は、名前の欄から書き始める
  useEffect(() => {
    if (isNew) nameRef.current?.focus()
  }, [isNew, id])
  useEffect(() => setConfirmDelete(false), [id])

  if (!e) return <Empty>この項目は削除されました。<button className="link" onClick={onBack}>戻る</button></Empty>

  const set = (p: Partial<Entity>) =>
    update((w) => {
      const x = w.entities.find((y) => y.id === e.id)
      if (x) Object.assign(x, p)
    })
  const setDate = (k: 'start' | 'end', v: Entity['start']) =>
    update((w) => {
      const x = w.entities.find((y) => y.id === e.id)
      if (!x) return
      if (v) x[k] = v
      else delete x[k]
    })
  const setRel = (rid: ID, p: Partial<Relationship>) =>
    update((w) => {
      const r = w.relationships.find((y) => y.id === rid)
      if (r) Object.assign(r, p)
    })

  const type = world.types.find((t) => t.id === e.typeId)
  const char = isCharacter(world, e)
  const name = (x: ID) => world.entities.find((y) => y.id === x)?.name || '（無題）'
  const rels = world.relationships.filter((r) => r.fromId === e.id || r.toId === e.id)
  const events = sortEvents(world.events.filter((ev) => ev.entityIds.includes(e.id) || ev.placeId === e.id))
  const scenes = allScenes(world)
    .map((r) => ({ ...r, inPlan: sceneEntityIds(world, r.scene).includes(e.id), inBody: mentionedIds(matcher, r.scene.body ?? '').includes(e.id) }))
    .filter((r) => r.inPlan || r.inBody)
  const others = world.entities.filter((x) => x.id !== e.id)

  const addRel = () => {
    if (!relTo) return
    update((w) => void w.relationships.push({ id: newId(), fromId: e.id, toId: relTo, label: relLabel.trim(), note: '' }))
    setRelTo('')
    setRelLabel('')
  }

  return (
    <div className="view detail">
      <div className="toolbar">
        <button className="small" onClick={() => {
          // 何も書かずに戻ったら、作ったばかりの空の項目は消す
          if (!e.name.trim() && !e.summary.trim() && !e.fields.length && !e.media?.length && !rels.length) update((w) => { w.entities = w.entities.filter((x) => x.id !== e.id) })
          onBack()
        }}><ArrowLeft size={14} /> 戻る</button>
        <span className="spacer" />
        {confirmDelete ? (
          <>
            <span className="small">「{e.name || '（無題）'}」を削除しますか？</span>
            <button className="small" onClick={() => setConfirmDelete(false)}>やめる</button>
            <button className="small danger" onClick={() => { update((w) => { w.entities = w.entities.filter((x) => x.id !== e.id); unlink(w, e.id) }); onBack() }}>削除する</button>
          </>
        ) : (
          <button className="icon" onClick={() => setConfirmDelete(true)} title="この項目を削除" aria-label="この項目を削除"><Trash2 size={15} /></button>
        )}
      </div>

      <div className="detail-head">
        <select className="type-select" value={e.typeId} onChange={(ev) => set({ typeId: ev.target.value })} style={{ color: type?.color, borderColor: type?.color }} aria-label="種類">
          {world.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <input ref={nameRef} className="inline-edit detail-name" value={e.name} placeholder="名前" onChange={(ev) => set({ name: ev.target.value })} aria-label="名前" />
      </div>

      <div className="detail-grid">
        <span className="muted">別名</span>
        <TagsInput key={`al-${e.id}`} value={e.aliases ?? []} onChange={(aliases) => set({ aliases })} placeholder="本文でこの名前もリンクになる（空白で区切る）" />
        <span className="muted">{char ? '生まれ' : '始まり'}</span>
        <DateInput value={e.start} onChange={(v) => setDate('start', v)} />
        <span className="muted">{char ? '死亡' : '終わり'}</span>
        <DateInput value={e.end} onChange={(v) => setDate('end', v)} />
        <span className="muted">タグ</span>
        <TagsInput key={`tg-${e.id}`} value={e.tags} onChange={(tags) => set({ tags })} />
      </div>

      <textarea className="inline-edit detail-summary" value={e.summary} placeholder="概要・説明を書く" onChange={(ev) => set({ summary: ev.target.value })} aria-label="概要" />

      <div className="detail-fields edit">
        {e.fields.map((f, i) => (
          <div key={i} className="field-line">
            <input className="inline-edit field-key" value={f.key} placeholder="項目名" onChange={(ev) => set({ fields: e.fields.map((x, j) => (j === i ? { ...x, key: ev.target.value } : x)) })} />
            <textarea className="inline-edit field-value" value={f.value} placeholder="内容" rows={1} onChange={(ev) => set({ fields: e.fields.map((x, j) => (j === i ? { ...x, value: ev.target.value } : x)) })} />
            <button className="icon" onClick={() => set({ fields: e.fields.filter((_, j) => j !== i) })} aria-label="この項目を消す" title="この項目を消す"><Trash2 size={13} /></button>
          </div>
        ))}
        <button className="small ghost" onClick={() => set({ fields: [...e.fields, { key: '', value: '' }] })}><Plus size={13} /> 項目を足す（性格・口調・能力など）</button>
      </div>

      <h3>資料・イメージ</h3>
      <MediaBoard
        media={e.media ?? []}
        onChange={(media) => update((w) => {
          const x = w.entities.find((y) => y.id === e.id)
          if (x) x.media = media
        })}
      />

      <h3>関係</h3>
      <div className="rel-list">
        {rels.map((r) => {
          const other = r.fromId === e.id ? r.toId : r.fromId
          return (
            <div key={r.id} className="rel-line">
              <span className="muted">{r.fromId === e.id ? '→' : '←'}</span>
              <button className="link" onClick={() => showEntity(other)}>{name(other)}</button>
              <input className="inline-edit" value={r.label} placeholder="関係（例：相棒、敵対）" onChange={(ev) => setRel(r.id, { label: ev.target.value })} aria-label="関係の内容" />
              <button className="link muted small" onClick={() => openRef({ kind: 'relationship', id: r.id })} title="期間・メモを編集">
                {r.start || r.end ? `${r.start ? fmt(r.start) : ''}〜${r.end ? fmt(r.end) : ''}` : '期間'}
              </button>
              <button className="icon" onClick={() => update((w) => { w.relationships = w.relationships.filter((x) => x.id !== r.id) })} aria-label="関係を削除" title="関係を削除"><Trash2 size={13} /></button>
            </div>
          )
        })}
        <div className="rel-line add">
          <span className="muted">→</span>
          <select value={relTo} onChange={(ev) => setRelTo(ev.target.value)} aria-label="関係の相手">
            <option value="">相手を選ぶ</option>
            {others.map((x) => <option key={x.id} value={x.id}>{x.name || '（無題）'}</option>)}
          </select>
          <input value={relLabel} placeholder="関係（例：相棒）" onChange={(ev) => setRelLabel(ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && addRel()} aria-label="新しい関係の内容" />
          <button className="small" disabled={!relTo} onClick={addRel}><Plus size={13} /> 追加</button>
        </div>
      </div>

      <h3>{type?.kind === 'place' ? 'ここで起きた出来事' : '関わった出来事'}</h3>
      {events.length === 0 ? <p className="muted">まだありません。</p> : (
        <ul className="plain">
          {events.map((ev) => (
            <li key={ev.id}>
              <button className="link" onClick={() => openRef({ kind: 'event', id: ev.id })}>{fmtRange(ev.start, ev.end)}　{ev.title}</button>
            </li>
          ))}
        </ul>
      )}

      <h3>登場するシーン</h3>
      {scenes.length === 0 ? <p className="muted">まだありません。</p> : (
        <ul className="plain">
          {scenes.map((r) => (
            <li key={r.scene.id}>
              <button className={`link ${sceneId === r.scene.id ? 'current' : ''}`} onClick={() => setSceneId(r.scene.id)} title="本文エディタで開く">
                <PenLine size={12} /> {r.work.title} / {r.unit.title} / {r.scene.title}
              </button>
              {r.inBody && <span className="muted small">　本文に登場</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
