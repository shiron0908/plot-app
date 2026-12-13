import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useEditor } from '../editors'
import { flatScenes } from '../analysis'
import type { SceneRef } from '../analysis'
import type { ID, Work } from '../types'

const ROUTE_COLORS = ['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed', '#0891b2', '#dc2626']
const NW = 190
const NH = 66
const GX = 80
const GY = 22
const PAD = 24

interface Layout {
  pos: Map<ID, { x: number; y: number; layer: number }>
  back: Set<string>
  width: number
  height: number
  roots: ID[]
  unreachable: SceneRef[]
  endings: SceneRef[]
}

/** シーンを左から右へ、分岐の深さごとの列に並べる */
const layout = (refs: SceneRef[]): Layout => {
  const ids = refs.map((r) => r.scene.id)
  const has = new Set(ids)
  const next = new Map(refs.map((r) => [r.scene.id, r.scene.next.filter((n) => has.has(n))]))
  const incoming = new Map(ids.map((id) => [id, 0]))
  for (const ns of next.values()) for (const n of ns) incoming.set(n, (incoming.get(n) ?? 0) + 1)
  let roots = ids.filter((id) => !incoming.get(id))
  if (!roots.length && ids.length) roots = [ids[0]]

  // ループになっている線（戻る線）を見つける
  const back = new Set<string>()
  const state = new Map<ID, 1 | 2>()
  const dfs = (id: ID) => {
    state.set(id, 1)
    for (const n of next.get(id) ?? []) {
      if (state.get(n) === 1) back.add(`${id}>${n}`)
      else if (!state.get(n)) dfs(n)
    }
    state.set(id, 2)
  }
  for (const r of roots) if (!state.get(r)) dfs(r)
  for (const id of ids) if (!state.get(id)) dfs(id)

  // 最初のイベント（語り順の1番目）からたどれるもの
  const reached = new Set<ID>()
  const walk = (id: ID) => {
    if (reached.has(id)) return
    reached.add(id)
    for (const n of next.get(id) ?? []) walk(n)
  }
  if (ids.length) walk(ids[0])

  // 一番長い道のりで列を決める
  const layer = new Map(ids.map((id) => [id, 0]))
  const indeg = new Map(ids.map((id) => [id, 0]))
  for (const [id, ns] of next) for (const n of ns) if (!back.has(`${id}>${n}`)) indeg.set(n, indeg.get(n)! + 1)
  const queue = ids.filter((id) => !indeg.get(id))
  while (queue.length) {
    const id = queue.shift()!
    for (const n of next.get(id) ?? []) {
      if (back.has(`${id}>${n}`)) continue
      layer.set(n, Math.max(layer.get(n)!, layer.get(id)! + 1))
      indeg.set(n, indeg.get(n)! - 1)
      if (!indeg.get(n)) queue.push(n)
    }
  }

  // 列の中の順番：前の列のつながり元の平均位置で並べ、線の交差を減らす
  const order = new Map(refs.map((r) => [r.scene.id, r.index]))
  const maxLayer = Math.max(0, ...layer.values())
  const rowOf = new Map<ID, number>()
  const pos = new Map<ID, { x: number; y: number; layer: number }>()
  let maxRows = 0
  for (let L = 0; L <= maxLayer; L++) {
    const col = ids.filter((id) => layer.get(id) === L)
    const key = (id: ID) => {
      const preds = ids.filter((p) => (next.get(p) ?? []).includes(id) && rowOf.has(p))
      return preds.length ? preds.reduce((s, p) => s + rowOf.get(p)!, 0) / preds.length : order.get(id)! / 1000
    }
    col.sort((a, b) => key(a) - key(b) || order.get(a)! - order.get(b)!)
    col.forEach((id, i) => {
      rowOf.set(id, i)
      pos.set(id, { x: PAD + L * (NW + GX), y: PAD + i * (NH + GY), layer: L })
    })
    maxRows = Math.max(maxRows, col.length)
  }

  return {
    pos,
    back,
    width: PAD * 2 + (maxLayer + 1) * NW + maxLayer * GX,
    height: PAD * 2 + maxRows * NH + Math.max(0, maxRows - 1) * GY + 40,
    roots,
    unreachable: refs.filter((r) => !reached.has(r.scene.id)),
    endings: refs.filter((r) => !(next.get(r.scene.id) ?? []).length),
  }
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

export function BranchFlow({ work }: { work: Work }) {
  const { update } = useStore()
  const { open } = useEditor()
  const refs = useMemo(() => flatScenes(work), [work])
  const L = useMemo(() => layout(refs), [refs])
  const [connect, setConnect] = useState(false)
  const [from, setFrom] = useState<ID | null>(null)
  const routeColor = new Map(work.units.map((u, i) => [u.id, ROUTE_COLORS[i % ROUTE_COLORS.length]]))

  const toggleEdge = (a: ID, b: ID) =>
    update((w) => {
      const s = w.works.find((x) => x.id === work.id)?.units.flatMap((u) => u.scenes).find((x) => x.id === a)
      if (!s) return
      s.next = s.next.includes(b) ? s.next.filter((x) => x !== b) : [...s.next, b]
    })

  const clickNode = (r: SceneRef) => {
    if (!connect) return open({ kind: 'scene', draft: structuredClone(r.scene), workId: work.id, unitId: r.unit.id })
    if (!from) return setFrom(r.scene.id)
    if (from !== r.scene.id) toggleEdge(from, r.scene.id)
    setFrom(null)
  }

  if (!refs.length) return <div className="empty">まだイベントがありません。「語り順」の表示でイベントを追加してください。</div>

  const edges = refs.flatMap((r) => r.scene.next.filter((n) => L.pos.has(n)).map((n) => ({ a: r.scene.id, b: n })))

  return (
    <div>
      <div className="toolbar">
        <label className="inline"><input type="checkbox" checked={connect} onChange={(e) => { setConnect(e.target.checked); setFrom(null) }} /> 線をつなぐ</label>
        <span className="muted small">
          {connect
            ? from ? `分岐先のイベントをクリック（同じ線をもう一度つなぐと消えます）` : 'つなぐ元のイベントをクリック'
            : 'イベントをクリックすると編集できます。線は「分岐先」から描いています。'}
        </span>
        <span className="spacer" />
        <span className="legend">
          {work.units.map((u) => <span key={u.id}><span className="dot" style={{ background: routeColor.get(u.id) }} />{u.title}</span>)}
        </span>
      </div>

      <div className="flow-wrap">
        <svg width={L.width} height={L.height} className={`flow ${connect ? 'connecting' : ''}`} role="img" aria-label="分岐フロー図">
          <defs>
            <marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className="arrow" />
            </marker>
          </defs>
          {edges.map(({ a, b }) => {
            const p = L.pos.get(a)!
            const q = L.pos.get(b)!
            const isBack = L.back.has(`${a}>${b}`) || q.layer <= p.layer
            let d: string
            if (isBack) {
              const sx = p.x + NW / 2
              const sy = p.y + NH
              const ex = q.x + NW / 2
              const ey = q.y + NH
              const dip = Math.max(sy, ey) + 36
              d = `M${sx},${sy} C${sx},${dip} ${ex},${dip} ${ex},${ey + 2}`
            } else {
              const sx = p.x + NW
              const sy = p.y + NH / 2
              const ex = q.x - 2
              const ey = q.y + NH / 2
              const mx = (sx + ex) / 2
              d = `M${sx},${sy} C${mx},${sy} ${mx},${ey} ${ex},${ey}`
            }
            return (
              <path key={`${a}>${b}`} d={d} className={`edge ${isBack ? 'back' : ''}`} markerEnd="url(#flow-arrow)" onClick={() => connect && toggleEdge(a, b)}>
                <title>{connect ? 'クリックで線を消す' : isBack ? '前に戻る線（ループ）' : ''}</title>
              </path>
            )
          })}
          {refs.map((r) => {
            const p = L.pos.get(r.scene.id)!
            const color = routeColor.get(r.unit.id)
            const sub = [r.scene.condition && `条件：${r.scene.condition}`, r.scene.flags && `フラグ：${r.scene.flags}`].filter(Boolean).join('　')
            const isEnd = !r.scene.next.length
            return (
              <g key={r.scene.id} className={`fnode ${from === r.scene.id ? 'selected' : ''}`} transform={`translate(${p.x},${p.y})`} onClick={() => clickNode(r)}>
                <title>{`${r.unit.title} / ${r.scene.title}${r.scene.summary ? `\n${r.scene.summary}` : ''}`}</title>
                <rect width={NW} height={NH} rx={8} className="fnode-box" />
                <rect width={5} height={NH} rx={2} fill={color} />
                <text x={14} y={20} className="fnode-no">{r.index + 1}　{clip(r.unit.title, 12)}</text>
                <text x={14} y={39} className="fnode-title">{clip(r.scene.title, 13)}</text>
                {sub && <text x={14} y={56} className="fnode-sub">{clip(sub, 22)}</text>}
                {isEnd && <text x={NW - 8} y={20} textAnchor="end" className="fnode-end">終</text>}
              </g>
            )
          })}
        </svg>
      </div>

      <div className="two-col">
        <div>
          <h3>終わり（分岐先がないイベント）</h3>
          <ul className="plain">{L.endings.map((r) => <li key={r.scene.id}>{r.index + 1}. {r.scene.title} <span className="muted small">{r.unit.title}</span></li>)}</ul>
        </div>
        <div>
          <h3>たどり着けないイベント</h3>
          {L.unreachable.length === 0 ? <p className="muted">ありません。すべて最初のイベントからたどれます。</p> : (
            <ul className="plain">{L.unreachable.map((r) => <li key={r.scene.id}>{r.index + 1}. {r.scene.title} <span className="muted small">{r.unit.title}</span></li>)}</ul>
          )}
          <p className="muted small">語り順の1番目「{refs[0].scene.title}」を開始地点として、分岐先の線をたどれないイベントを表示しています。</p>
        </div>
      </div>
    </div>
  )
}
