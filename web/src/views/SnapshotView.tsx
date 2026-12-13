import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useEditor } from '../editors'
import { useNav } from '../nav'
import { isCharacter, relationActive, snapshot, sortEvents } from '../analysis'
import type { LifeState } from '../analysis'
import { fmt, fmtRange, overlaps } from '../date'
import { DateInput, Empty } from '../ui'
import type { WDate } from '../types'

const LIFE: Record<LifeState, { char: string; other: string; cls: string }> = {
  alive: { char: '生きている', other: '存在する', cls: 'ok' },
  before: { char: 'まだ生まれていない', other: 'まだない', cls: 'muted' },
  after: { char: '死亡', other: '消滅', cls: 'bad' },
  unknown: { char: '不明', other: '不明', cls: 'muted' },
}

export function SnapshotView() {
  const { world } = useStore()
  const { open } = useEditor()
  const { showEntity } = useNav()
  const events = useMemo(() => sortEvents(world.events), [world.events])
  const [date, setDate] = useState<WDate>(() => events[events.length - 1]?.start ?? { y: 0 })
  const minY = events.length ? Math.min(...events.map((e) => e.start.y)) : 0
  const maxY = events.length ? Math.max(...events.map((e) => (e.end ?? e.start).y)) : 10

  const snap = useMemo(() => snapshot(world, date), [world, date])
  const chars = snap.filter((s) => isCharacter(world, s.entity))
  const others = snap.filter((s) => !isCharacter(world, s.entity) && (s.entity.start || s.entity.end))
  const rels = world.relationships.filter((r) => relationActive(r, date))
  const happening = events.filter((e) => overlaps(e.start, e.end, date, date))

  // 相関図：その時点で生きている（または不明の）キャラを円形に並べる
  const nodes = chars.filter((c) => c.life === 'alive' || c.life === 'unknown')
  const ids = new Set(nodes.map((n) => n.entity.id))
  const W = 520
  const H = 360
  const R = Math.min(W, H) / 2 - 60
  const pos = new Map(nodes.map((n, i) => {
    const a = (i / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2
    return [n.entity.id, { x: W / 2 + R * Math.cos(a), y: H / 2 + R * Math.sin(a) }]
  }))
  const shownRels = rels.filter((r) => ids.has(r.fromId) && ids.has(r.toId))
  const pairCount = new Map<string, number>()

  return (
    <div className="view">
      <div className="toolbar">
        <span>日付</span>
        <DateInput required value={date} onChange={(d) => d && setDate(d)} />
        <input type="range" min={minY} max={maxY} value={date.y} onChange={(e) => setDate({ y: Number(e.target.value) })} className="grow" aria-label="年を動かす" />
        <select value="" onChange={(e) => { const ev = events.find((x) => x.id === e.target.value); if (ev) setDate(ev.start) }} aria-label="出来事の日付に移動">
          <option value="">出来事の日付へ移動…</option>
          {events.map((e) => <option key={e.id} value={e.id}>{fmt(e.start)}　{e.title}</option>)}
        </select>
      </div>
      <p className="muted small">{fmt(date)} の世界。月や日を空にすると、その年・月のどこかの時点として扱います。</p>

      <div className="two-col">
        <div>
          <h3>相関図（{fmt(date)}）</h3>
          {nodes.length === 0 ? <Empty>この時点で生きているキャラがいません。</Empty> : (
            <svg width="100%" viewBox={`0 0 ${W} ${H}`} className="graph" role="img" aria-label="この時点の相関図">
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0,0 L10,5 L0,10 z" className="arrow" />
                </marker>
              </defs>
              {shownRels.map((r) => {
                const a = pos.get(r.fromId)!
                const b = pos.get(r.toId)!
                const key = [r.fromId, r.toId].sort().join('|')
                const n = pairCount.get(key) ?? 0
                pairCount.set(key, n + 1)
                const dx = b.x - a.x
                const dy = b.y - a.y
                const len = Math.hypot(dx, dy) || 1
                const off = (n % 2 ? -1 : 1) * Math.ceil(n / 2) * 18
                const nx = (-dy / len) * off
                const ny = (dx / len) * off
                const sx = a.x + (dx / len) * 30 + nx
                const sy = a.y + (dy / len) * 30 + ny
                const ex = b.x - (dx / len) * 30 + nx
                const ey = b.y - (dy / len) * 30 + ny
                return (
                  <g key={r.id} className="rel" onClick={() => open({ kind: 'relationship', draft: structuredClone(r) })}>
                    <line x1={sx} y1={sy} x2={ex} y2={ey} markerEnd="url(#arrow)" />
                    <text x={(sx + ex) / 2} y={(sy + ey) / 2 - 4} textAnchor="middle">{r.label}</text>
                  </g>
                )
              })}
              {nodes.map((n) => {
                const p = pos.get(n.entity.id)!
                return (
                  <g key={n.entity.id} className="node" onClick={() => showEntity(n.entity.id)}>
                    <circle cx={p.x} cy={p.y} r={28} />
                    <text x={p.x} y={p.y + 4} textAnchor="middle">{n.entity.name}</text>
                    {n.place && <text x={p.x} y={p.y + 44} textAnchor="middle" className="node-sub">{n.place.name}</text>}
                  </g>
                )
              })}
            </svg>
          )}
        </div>
        <div>
          <h3>この時点で起きている出来事</h3>
          {happening.length === 0 ? <p className="muted">ありません。</p> : (
            <ul className="plain">{happening.map((e) => (
              <li key={e.id}><button className="link" onClick={() => open({ kind: 'event', draft: structuredClone(e) })}>{fmtRange(e.start, e.end)}　{e.title}</button></li>
            ))}</ul>
          )}
          {others.length > 0 && (
            <>
              <h3>場所・組織など</h3>
              <ul className="plain">
                {others.map((s) => (
                  <li key={s.entity.id}><span className={`state ${LIFE[s.life].cls}`}>{LIFE[s.life].other}</span>{s.entity.name}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      <h3>キャラの状態</h3>
      <table className="table">
        <thead><tr><th>キャラ</th><th>状態</th><th>年齢</th><th>いる場所（推定）</th><th>していること</th></tr></thead>
        <tbody>
          {chars.map((s) => (
            <tr key={s.entity.id} className={`clickable ${s.life === 'alive' || s.life === 'unknown' ? '' : 'dim'}`} onClick={() => showEntity(s.entity.id)}>
              <td>{s.entity.name}</td>
              <td><span className={`state ${LIFE[s.life].cls}`}>{LIFE[s.life].char}</span></td>
              <td>{s.entity.start && s.life === 'alive' ? `${date.y - s.entity.start.y}歳ごろ` : ''}</td>
              <td>{s.life === 'alive' || s.life === 'unknown' ? s.place ? <>{s.place.name}<div className="muted small">「{s.placeFrom?.title}」より</div></> : <span className="muted">不明</span> : ''}</td>
              <td>{s.current.map((e) => e.title).join('、')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
