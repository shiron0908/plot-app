import { useState } from 'react'
import { ArrowDown, ArrowUp, PenLine, Plus, Trash2 } from 'lucide-react'
import { countChars, useWriting } from '../writing'
import { useStore } from '../store'
import { blankScene, useEditor } from '../editors'
import { flatScenes, sceneDuration, sceneEntityIds, sceneEvent, unitDuration } from '../analysis'
import { CutTable } from './CutTable'
import { fmtRange, hi, lo } from '../date'
import { Empty, Tags } from '../ui'
import type { Format, ID, Work } from '../types'
import { FORMAT_LABEL, newId } from '../types'
import { BranchFlow } from './BranchFlow'

export function WorksView() {
  const { world, update } = useStore()
  const [sel, setSel] = useState<ID | undefined>(world.works[0]?.id)
  const work = world.works.find((w) => w.id === sel) ?? world.works[0]

  const addWork = (format: Format) => {
    const id = newId()
    update((w) => {
      w.works.push({ id, title: `新しい${FORMAT_LABEL[format].name}`, format, note: '', targetSec: format === 'video' ? 60 : undefined, units: [{ id: newId(), title: format === 'video' ? '#1' : format === 'game' ? '共通ルート' : '第1章', scenes: [] }] })
    })
    setSel(id)
  }

  return (
    <div className="view works">
      <aside className="work-list">
        {world.works.map((w) => (
          <button key={w.id} className={`work-item ${w.id === work?.id ? 'on' : ''}`} onClick={() => setSel(w.id)}>
            <span className={`fmt fmt-${w.format}`}>{FORMAT_LABEL[w.format].name}</span>
            {w.title}
          </button>
        ))}
        <div className="work-add">
          <span className="muted small">作品を追加</span>
          {(Object.keys(FORMAT_LABEL) as Format[]).map((f) => (
            <button key={f} className="small" onClick={() => addWork(f)}><Plus size={14} /> {FORMAT_LABEL[f].name}</button>
          ))}
        </div>
      </aside>
      <section className="work-main">{work ? <WorkDetail work={work} /> : <Empty>左から作品を追加してください。1つの世界に、ゲーム・動画・小説をいくつでも作れます。</Empty>}</section>
    </div>
  )
}

function WorkDetail({ work }: { work: Work }) {
  const { world, update } = useStore()
  const { open } = useEditor()
  const [orderState, setOrder] = useState<'narrative' | 'chrono' | 'flow' | 'cuts'>('narrative')
  const order =
    (orderState === 'flow' && work.format !== 'game') || (orderState === 'cuts' && work.format !== 'video') ? 'narrative' : orderState
  const L = FORMAT_LABEL[work.format]
  const setWork = (fn: (w: Work) => void) => update((wd) => fn(wd.works.find((x) => x.id === work.id)!))
  const name = (id: ID) => world.entities.find((e) => e.id === id)?.name
  const { sceneId: writingId, setSceneId } = useWriting()
  const scenes = flatScenes(work)
  const sceneTitle = (id: ID) => scenes.find((r) => r.scene.id === id)?.scene.title ?? '？'

  const moveScene = (unitId: ID, idx: number, dir: -1 | 1) =>
    setWork((w) => {
      const u = w.units.find((x) => x.id === unitId)!
      const j = idx + dir
      if (j < 0 || j >= u.scenes.length) return
      ;[u.scenes[idx], u.scenes[j]] = [u.scenes[j], u.scenes[idx]]
    })

  const moveUnit = (idx: number, dir: -1 | 1) =>
    setWork((w) => {
      const j = idx + dir
      if (j < 0 || j >= w.units.length) return
      ;[w.units[idx], w.units[j]] = [w.units[j], w.units[idx]]
    })

  const chrono = scenes
    .map((r) => ({ ...r, ev: sceneEvent(world, r.scene) }))
    .sort((a, b) => (a.ev && b.ev ? lo(a.ev.start) - lo(b.ev.start) || hi(a.ev.end ?? a.ev.start) - hi(b.ev.end ?? b.ev.start) : a.ev ? -1 : b.ev ? 1 : a.index - b.index))

  return (
    <div>
      <div className="work-head">
        <input className="title-input" value={work.title} onChange={(e) => setWork((w) => { w.title = e.target.value })} aria-label="作品名" />
        <select value={work.format} onChange={(e) => setWork((w) => { w.format = e.target.value as Format })} aria-label="作品の形式">
          {(Object.keys(FORMAT_LABEL) as Format[]).map((f) => <option key={f} value={f}>{FORMAT_LABEL[f].name}</option>)}
        </select>
        {work.format === 'video' && (
          <label className="inline">目標尺 <input type="number" min={0} value={work.targetSec ?? ''} onChange={(e) => setWork((w) => { w.targetSec = e.target.value === '' ? undefined : Number(e.target.value) })} /> 秒</label>
        )}
        <span className="spacer" />
        <button className="danger small" onClick={() => {
          if (!confirm(`「${work.title}」を削除しますか？ シーン・伏線もすべて消えます。`)) return
          update((w) => {
            const ids = new Set(flatScenes(work).map((r) => r.scene.id))
            w.works = w.works.filter((x) => x.id !== work.id)
            w.foreshadows = w.foreshadows.filter((f) => f.workId !== work.id)
            w.knowledge = w.knowledge.filter((k) => !(k.knower.kind === 'audience' && k.knower.workId === work.id))
            for (const k of w.knowledge) if (k.sceneId && ids.has(k.sceneId)) k.sceneId = undefined
          })
        }}><Trash2 size={14} /> 作品を削除</button>
      </div>
      <textarea className="note" rows={2} placeholder="作品のメモ（コンセプト、対象、媒体など）" value={work.note} onChange={(e) => setWork((w) => { w.note = e.target.value })} />

      <div className="toolbar">
        <div className="seg">
          <button className={order === 'narrative' ? 'on' : ''} onClick={() => setOrder('narrative')}>語り順</button>
          <button className={order === 'chrono' ? 'on' : ''} onClick={() => setOrder('chrono')}>時系列順</button>
          {work.format === 'game' && <button className={order === 'flow' ? 'on' : ''} onClick={() => setOrder('flow')}>分岐フロー</button>}
          {work.format === 'video' && <button className={order === 'cuts' ? 'on' : ''} onClick={() => setOrder('cuts')}>カット表</button>}
        </div>
        <span className="muted small">
          {{ narrative: 'プレイヤー・視聴者に見せる順', chrono: '世界の中で起きた順（結びついた出来事の日時で並べる）', flow: 'イベントのつながりと分岐を図で表示', cuts: 'カットごとに映像・セリフ・テロップ・音を書く' }[order]}
        </span>
        <span className="spacer" />
        {order === 'narrative' && (
          <button onClick={() => setWork((w) => { w.units.push({ id: newId(), title: `新しい${L.unit.split(' ')[0]}`, scenes: [] }) })}><Plus size={14} /> {L.unit}を追加</button>
        )}
      </div>

      {order === 'cuts' ? (
        <CutTable work={work} />
      ) : order === 'flow' ? (
        <BranchFlow work={work} />
      ) : order === 'chrono' ? (
        <table className="table">
          <thead><tr><th style={{ width: 170 }}>世界の中の日時</th><th style={{ width: 60 }}>語り順</th><th>{L.scene}</th><th>{L.unit}</th></tr></thead>
          <tbody>
            {chrono.map((r) => (
              <tr key={r.scene.id} className="clickable" onClick={() => open({ kind: 'scene', draft: structuredClone(r.scene), workId: work.id, unitId: r.unit.id })}>
                <td>{r.ev ? fmtRange(r.ev.start, r.ev.end) : <span className="muted">年表に未接続</span>}</td>
                <td>{r.index + 1}</td>
                <td>{r.scene.title}<div className="muted small">{r.ev?.title}</div></td>
                <td className="muted">{r.unit.title}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        work.units.map((u, ui) => {
          const total = unitDuration(u)
          const over = work.format === 'video' && work.targetSec && total > work.targetSec
          return (
            <div key={u.id} className="unit">
              <div className="unit-head">
                <input value={u.title} onChange={(e) => setWork((w) => { w.units.find((x) => x.id === u.id)!.title = e.target.value })} aria-label={`${L.unit}の名前`} />
                {work.format === 'video' && (
                  <span className={`duration ${over ? 'over' : ''}`}>{total}秒{work.targetSec ? ` / ${work.targetSec}秒` : ''}</span>
                )}
                <span className="spacer" />
                <button className="icon" onClick={() => moveUnit(ui, -1)} aria-label="上へ"><ArrowUp size={14} /></button>
                <button className="icon" onClick={() => moveUnit(ui, 1)} aria-label="下へ"><ArrowDown size={14} /></button>
                <button className="icon" aria-label={`${L.unit}を削除`} onClick={() => {
                  if (u.scenes.length && !confirm(`「${u.title}」と中の${u.scenes.length}件を削除しますか？`)) return
                  setWork((w) => { w.units = w.units.filter((x) => x.id !== u.id) })
                }}><Trash2 size={14} /></button>
              </div>
              {u.scenes.map((s, si) => {
                const ev = sceneEvent(world, s)
                const idx = scenes.find((r) => r.scene.id === s.id)!.index
                return (
                  <div key={s.id} className={`scene ${writingId === s.id ? 'writing' : ''}`}>
                    <span className="scene-no">{idx + 1}</span>
                    <button className="scene-body" onClick={() => open({ kind: 'scene', draft: structuredClone(s), workId: work.id, unitId: u.id })}>
                      <div className="scene-title">
                        <strong>{s.title}</strong>
                        {ev && <span className="when">{fmtRange(ev.start, ev.end)}</span>}
                        {!!s.body && <span className="muted small">{countChars(s.body).toLocaleString()}字</span>}
                        {work.format === 'video' && (s.durationSec !== undefined || !!s.cuts?.length) && (
                          <span className="when">{sceneDuration(s)}秒{s.cuts?.length ? `（${s.cuts.length}カット）` : ''}</span>
                        )}
                      </div>
                      {s.summary && <p>{s.summary}</p>}
                      <p className="muted small">
                        {s.eventIds.length > 0 && <>出来事：{s.eventIds.map((id) => world.events.find((e) => e.id === id)?.title).join('、')}　</>}
                        {sceneEntityIds(world, s).length > 0 && <>登場：{sceneEntityIds(world, s).map(name).filter(Boolean).join('、')}</>}
                      </p>
                      {work.format === 'novel' && s.povId && <p className="muted small">視点：{name(s.povId)}</p>}
                      {work.format === 'game' && (s.condition || s.flags || s.next.length > 0) && (
                        <p className="muted small">
                          {s.condition && <>条件：{s.condition}　</>}
                          {s.flags && <>フラグ：{s.flags}　</>}
                          {s.next.length > 0 && <>→ {s.next.map(sceneTitle).join(' / ')}</>}
                        </p>
                      )}
                      <Tags tags={s.tags} />
                    </button>
                    <span className="scene-tools">
                      <button className="icon" onClick={() => setSceneId(s.id)} aria-label="本文を書く" title="右の本文エディタで書く"><PenLine size={14} /></button>
                      <button className="icon" onClick={() => moveScene(u.id, si, -1)} aria-label="上へ"><ArrowUp size={14} /></button>
                      <button className="icon" onClick={() => moveScene(u.id, si, 1)} aria-label="下へ"><ArrowDown size={14} /></button>
                    </span>
                  </div>
                )
              })}
              <button className="add-scene" onClick={() => open({ kind: 'scene', draft: blankScene(), workId: work.id, unitId: u.id })}><Plus size={14} /> {L.scene}を追加</button>
            </div>
          )
        })
      )}
    </div>
  )
}
