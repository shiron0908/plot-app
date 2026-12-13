import { useState } from 'react'
import { Plus, Settings2 } from 'lucide-react'
import { useStore } from '../store'
import { blankEntity, blankRelationship, useEditor } from '../editors'
import { useNav } from '../nav'
import { fmt } from '../date'
import { Empty, Modal, Tags } from '../ui'
import type { Entity, EntityKind } from '../types'
import { youtubeId } from '../media'
import { newId } from '../types'

/** カードに出す画像（最初の画像、なければ最初の YouTube のサムネイル） */
const thumb = (e: Entity) => {
  const img = e.media?.find((m) => m.kind === 'image')
  if (img) return img.url
  const yt = e.media?.find((m) => m.kind === 'youtube')
  const id = yt && youtubeId(yt.url)
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : undefined
}

export function WorldView() {
  const { world } = useStore()
  const { open } = useEditor()
  const { showEntity } = useNav()
  const [typeId, setTypeId] = useState<string>('all')
  const [tag, setTag] = useState<string>('')
  const [typesOpen, setTypesOpen] = useState(false)

  const allTags = [...new Set(world.entities.flatMap((e) => e.tags))]
  const list = world.entities.filter((e) => (typeId === 'all' || e.typeId === typeId) && (!tag || e.tags.includes(tag)))
  const name = (id: string) => world.entities.find((e) => e.id === id)?.name ?? '？'

  return (
    <div className="view">
      <div className="toolbar">
        <div className="seg">
          <button className={typeId === 'all' ? 'on' : ''} onClick={() => setTypeId('all')}>すべて</button>
          {world.types.map((t) => (
            <button key={t.id} className={typeId === t.id ? 'on' : ''} onClick={() => setTypeId(t.id)}>
              <span className="dot" style={{ background: t.color }} />
              {t.name}
            </button>
          ))}
        </div>
        <button className="icon" onClick={() => setTypesOpen(true)} title="種類を編集" aria-label="種類を編集"><Settings2 size={16} /></button>
        {allTags.length > 0 && (
          <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="タグで絞り込む">
            <option value="">タグ：すべて</option>
            {allTags.map((t) => <option key={t} value={t}>#{t}</option>)}
          </select>
        )}
        <span className="spacer" />
        <button className="primary" onClick={() => open({ kind: 'entity', draft: blankEntity(typeId === 'all' ? world.types[0]?.id : typeId) })}>
          <Plus size={16} /> 項目を追加
        </button>
      </div>

      {list.length === 0 ? (
        <Empty>まだ項目がありません。キャラ・場所・組織・用語などを追加しましょう。</Empty>
      ) : (
        <div className="cards">
          {list.map((e) => {
            const t = world.types.find((x) => x.id === e.typeId)
            return (
              <button key={e.id} className="card" onClick={() => showEntity(e.id)}>
                {thumb(e) && <img className="card-thumb" src={thumb(e)} alt="" loading="lazy" />}
                <div className="card-head">
                  <span className="badge" style={{ color: t?.color, borderColor: t?.color }}>{t?.name}</span>
                  <strong>{e.name}</strong>
                </div>
                {e.summary && <p>{e.summary}</p>}
                {(e.start || e.end) && <p className="muted">{fmt(e.start)} 〜 {e.end ? fmt(e.end) : ''}</p>}
                {e.fields.filter((f) => f.key).slice(0, 3).map((f, i) => (
                  <p key={i} className="muted small">{f.key}：{f.value}</p>
                ))}
                <Tags tags={e.tags} />
              </button>
            )
          })}
        </div>
      )}

      <div className="section-head">
        <h3>関係</h3>
        <button onClick={() => open({ kind: 'relationship', draft: blankRelationship() })}><Plus size={14} /> 関係を追加</button>
      </div>
      {world.relationships.length === 0 ? (
        <Empty>キャラ同士の関係を、期間つきで登録できます。時点ビューの相関図に使われます。</Empty>
      ) : (
        <table className="table">
          <thead><tr><th>だれが</th><th>関係</th><th>だれに</th><th>期間</th></tr></thead>
          <tbody>
            {world.relationships.map((r) => (
              <tr key={r.id} className="clickable" onClick={() => open({ kind: 'relationship', draft: structuredClone(r) })}>
                <td>{name(r.fromId)}</td>
                <td>{r.label}</td>
                <td>{name(r.toId)}</td>
                <td className="muted">{r.start ? fmt(r.start) : '最初'} 〜 {r.end ? fmt(r.end) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {typesOpen && <TypesEditor onClose={() => setTypesOpen(false)} />}
    </div>
  )
}

const KIND_LABEL: Record<EntityKind, string> = { character: 'キャラとして扱う', place: '場所として扱う', other: 'その他' }

function TypesEditor({ onClose }: { onClose: () => void }) {
  const { world, update } = useStore()
  return (
    <Modal title="種類を編集" onClose={onClose} footer={<button className="primary" onClick={onClose}>閉じる</button>}>
      <p className="muted small">「キャラとして扱う」種類は生死・居場所・同時刻の矛盾チェックの対象、「場所として扱う」種類は出来事の場所に選べます。</p>
      <div className="fields">
        {world.types.map((t) => (
          <div key={t.id} className="field-row">
            <input type="color" value={t.color} onChange={(e) => update((w) => { w.types.find((x) => x.id === t.id)!.color = e.target.value })} aria-label="色" />
            <input value={t.name} onChange={(e) => update((w) => { w.types.find((x) => x.id === t.id)!.name = e.target.value })} />
            <select value={t.kind} onChange={(e) => update((w) => { w.types.find((x) => x.id === t.id)!.kind = e.target.value as EntityKind })}>
              {(Object.keys(KIND_LABEL) as EntityKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
            <button
              className="small danger"
              disabled={world.entities.some((e) => e.typeId === t.id)}
              title={world.entities.some((e) => e.typeId === t.id) ? 'この種類の項目があるので削除できません' : ''}
              onClick={() => update((w) => { w.types = w.types.filter((x) => x.id !== t.id) })}
            >削除</button>
          </div>
        ))}
        <button className="small" onClick={() => update((w) => { w.types.push({ id: newId(), name: '新しい種類', kind: 'other', color: '#64748b' }) })}>
          <Plus size={14} /> 種類を追加
        </button>
      </div>
    </Modal>
  )
}
