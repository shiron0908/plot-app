import { useMemo } from 'react'
import { ArrowLeft, Pencil, PenLine } from 'lucide-react'
import { useStore } from '../store'
import { useEditor } from '../editors'
import { useNav } from '../nav'
import { useWriting } from '../writing'
import { allScenes, isCharacter, sceneEntityIds, sortEvents } from '../analysis'
import { buildMatcher, mentionedIds } from '../mentions'
import { fmt, fmtRange } from '../date'
import { Empty, Tags } from '../ui'
import { MediaBoard } from '../media'
import type { ID } from '../types'

export function EntityDetail({ id, onBack }: { id: ID; onBack: () => void }) {
  const { world, update } = useStore()
  const { open } = useEditor()
  const { showEntity } = useNav()
  const { sceneId, setSceneId } = useWriting()
  const e = world.entities.find((x) => x.id === id)
  const matcher = useMemo(() => buildMatcher(world), [world])

  if (!e) return <Empty>この項目は削除されました。<button className="link" onClick={onBack}>戻る</button></Empty>

  const type = world.types.find((t) => t.id === e.typeId)
  const char = isCharacter(world, e)
  const name = (x: ID) => world.entities.find((y) => y.id === x)?.name ?? '？'
  const rels = world.relationships.filter((r) => r.fromId === e.id || r.toId === e.id)
  const events = sortEvents(world.events.filter((ev) => ev.entityIds.includes(e.id) || ev.placeId === e.id))
  const scenes = allScenes(world)
    .map((r) => ({ ...r, inPlan: sceneEntityIds(world, r.scene).includes(e.id), inBody: mentionedIds(matcher, r.scene.body ?? '').includes(e.id) }))
    .filter((r) => r.inPlan || r.inBody)

  return (
    <div className="view detail">
      <div className="toolbar">
        <button className="small" onClick={onBack}><ArrowLeft size={14} /> 戻る</button>
        <span className="spacer" />
        <button className="small" onClick={() => open({ kind: 'entity', draft: structuredClone(e) })}><Pencil size={14} /> 編集</button>
      </div>

      <div className="detail-head">
        <span className="badge" style={{ color: type?.color, borderColor: type?.color }}>{type?.name}</span>
        <h2>{e.name}</h2>
        {!!e.aliases?.length && <span className="muted small">別名：{e.aliases.join('、')}</span>}
      </div>
      {(e.start || e.end) && (
        <p className="muted">{char ? '生まれ' : '成立'} {fmt(e.start)}　〜　{e.end ? `${char ? '死亡' : '消滅'} ${fmt(e.end)}` : ''}</p>
      )}
      {e.summary && <p className="detail-summary">{e.summary}</p>}
      {e.fields.some((f) => f.key) && (
        <dl className="detail-fields">
          {e.fields.filter((f) => f.key).map((f, i) => (
            <div key={i}><dt>{f.key}</dt><dd>{f.value}</dd></div>
          ))}
        </dl>
      )}
      <Tags tags={e.tags} />

      <h3>資料・イメージ</h3>
      <MediaBoard
        media={e.media ?? []}
        onChange={(media) => update((w) => {
          const x = w.entities.find((y) => y.id === e.id)
          if (x) x.media = media
        })}
      />

      {rels.length > 0 && (
        <>
          <h3>関係</h3>
          <ul className="plain">
            {rels.map((r) => {
              const other = r.fromId === e.id ? r.toId : r.fromId
              return (
                <li key={r.id}>
                  {r.fromId === e.id ? '→ ' : '← '}
                  <button className="link" onClick={() => showEntity(other)}>{name(other)}</button>
                  ：{r.label}
                  <span className="muted small">　{r.start ? fmt(r.start) : '最初'} 〜 {r.end ? fmt(r.end) : ''}</span>
                </li>
              )
            })}
          </ul>
        </>
      )}

      <h3>{type?.kind === 'place' ? 'ここで起きた出来事' : '関わった出来事'}</h3>
      {events.length === 0 ? <p className="muted">まだありません。</p> : (
        <ul className="plain">
          {events.map((ev) => (
            <li key={ev.id}>
              <button className="link" onClick={() => open({ kind: 'event', draft: structuredClone(ev) })}>{fmtRange(ev.start, ev.end)}　{ev.title}</button>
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
