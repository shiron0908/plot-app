import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useStore } from '../store'
import { useEditor } from '../editors'
import { flatScenes, foreshadowStatus } from '../analysis'
import type { FsStatus } from '../analysis'
import { Empty } from '../ui'
import type { FsRole } from '../types'
import { FS_ROLE_LABEL, newId } from '../types'

const STATUS: Record<FsStatus, { label: string; cls: string }> = {
  done: { label: '回収済み', cls: 'ok' },
  waiting: { label: '回収待ち', cls: 'warn' },
  stale: { label: '放置', cls: 'bad' },
  empty: { label: 'シーン未設定', cls: 'muted' },
}

export function ForeshadowView() {
  const { world } = useStore()
  const { open } = useEditor()
  const [workId, setWorkId] = useState(world.works[0]?.id ?? '')
  const [staleAfter, setStaleAfter] = useState(5)
  const work = world.works.find((w) => w.id === workId) ?? world.works[0]
  if (!work) return <div className="view"><Empty>先に「作品」で作品とシーンを作ってください。</Empty></div>
  const scenes = flatScenes(work)
  const list = world.foreshadows.filter((f) => f.workId === work.id)

  return (
    <div className="view">
      <div className="toolbar">
        <select value={work.id} onChange={(e) => setWorkId(e.target.value)} aria-label="作品">
          {world.works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
        </select>
        <label className="inline">最後に触れてから <input type="number" min={1} value={staleAfter} onChange={(e) => setStaleAfter(Math.max(1, Number(e.target.value)))} /> シーン以上たったら「放置」</label>
        <span className="spacer" />
        <button className="primary" onClick={() => open({ kind: 'foreshadow', draft: { id: newId(), workId: work.id, title: '', note: '', links: [] } })}><Plus size={16} /> 伏線を追加</button>
      </div>

      {list.length === 0 ? <Empty>伏線を追加し、仕込み・匂わせ・回収のシーンを結びつけましょう。</Empty> : (
        <>
          <table className="table">
            <thead><tr><th>伏線</th><th>仕込み</th><th>匂わせ</th><th>回収</th><th style={{ width: 110 }}>状態</th></tr></thead>
            <tbody>
              {list.map((f) => {
                const st = foreshadowStatus(world, f.id, staleAfter)
                const cell = (role: FsRole) => {
                  const ls = f.links.filter((l) => l.role === role).map((l) => scenes.find((r) => r.scene.id === l.sceneId)).filter((r) => !!r)
                  return ls.length ? ls.map((r) => `${r.index + 1}. ${r.scene.title}`).join('、') : <span className="muted">—</span>
                }
                return (
                  <tr key={f.id} className="clickable" onClick={() => open({ kind: 'foreshadow', draft: structuredClone(f) })}>
                    <td>{f.title}{f.note && <div className="muted small">{f.note}</div>}</td>
                    <td>{cell('plant')}</td>
                    <td>{cell('hint')}</td>
                    <td>{cell('payoff')}</td>
                    <td><span className={`state ${STATUS[st.status].cls}`}>{STATUS[st.status].label}</span>{st.status === 'stale' && <div className="muted small">{st.gap}シーン放置</div>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          <h3>シーンごとの伏線</h3>
          <div className="fs-map">
            <div className="fs-row fs-header">
              <span className="fs-name" />
              {scenes.map((r) => <span key={r.scene.id} className="fs-cell" title={`${r.unit.title} / ${r.scene.title}`}>{r.index + 1}</span>)}
            </div>
            {list.map((f) => (
              <div key={f.id} className="fs-row">
                <span className="fs-name">{f.title}</span>
                {scenes.map((r) => {
                  const l = f.links.find((x) => x.sceneId === r.scene.id)
                  return <span key={r.scene.id} className={`fs-cell ${l ? `fs-${l.role}` : ''}`} title={l ? `${FS_ROLE_LABEL[l.role]}：${r.scene.title}` : r.scene.title}>{l ? FS_ROLE_LABEL[l.role][0] : ''}</span>
                })}
              </div>
            ))}
          </div>
          <p className="muted small">横軸は語り順のシーン番号。仕＝仕込み、匂＝匂わせ、回＝回収。</p>
        </>
      )}
    </div>
  )
}
