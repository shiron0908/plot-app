import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { useStore } from '../store'
import { blankEvent, useEditor } from '../editors'
import { coverage, gaps, isCharacter, sortEvents, uncoveredEvents } from '../analysis'
import { fmtRange, num } from '../date'
import { Empty, Tags } from '../ui'
import type { WEvent } from '../types'

const WORK_COLORS = ['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed', '#0891b2']

const niceStep = (raw: number) => {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-6))))
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p
  return 10 * p
}

const fmtYear = (v: number) => {
  const y = Math.floor(v + 1e-9)
  const m = Math.round((v - y) * 12) + 1
  return m > 1 && m <= 12 ? `${y}年${m}月` : `${y}年`
}

export function TimelineView() {
  const { world } = useStore()
  const { open } = useEditor()
  const events = useMemo(() => sortEvents(world.events), [world.events])
  const minAll = events.length ? Math.floor(Math.min(...events.map((e) => num(e.start)))) : 0
  const maxAll = events.length ? Math.ceil(Math.max(...events.map((e) => num(e.end ?? e.start)))) + 1 : 10
  const [range, setRange] = useState<{ from: number; to: number } | null>(null)
  const from = range?.from ?? minAll
  const to = Math.max(range?.to ?? maxAll, from + 1)
  const [mode, setMode] = useState<'lanes' | 'chars'>('lanes')
  const [showCov, setShowCov] = useState(true)
  const [tag, setTag] = useState('')

  const cov = useMemo(() => coverage(world), [world])
  const gapList = useMemo(() => gaps(world, cov), [world, cov])
  const loose = useMemo(() => uncoveredEvents(world), [world])
  const allTags = [...new Set(world.events.flatMap((e) => e.tags))]

  const wrap = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(900)
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(560, el.clientWidth - 2)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [events.length])
  const padL = mode === 'chars' ? 110 : 16
  const ppy = (W - padL - 16) / (to - from)
  const x = (v: number) => padL + (v - from) * ppy
  const inRange = (e: WEvent) => num(e.end ?? e.start) >= from && num(e.start) <= to
  const visible = events.filter((e) => inRange(e) && (!tag || e.tags.includes(tag)))

  // 行の割り当て
  type Row = { label?: string; events: WEvent[] }
  let rows: Row[] = []
  if (mode === 'lanes') {
    const ends: number[] = []
    const lanes: WEvent[][] = []
    for (const e of visible) {
      const sx = x(num(e.start))
      const ex = Math.max(x(num(e.end ?? e.start)), sx + 150)
      let i = ends.findIndex((end) => end < sx)
      if (i < 0) { i = ends.length; ends.push(0); lanes.push([]) }
      ends[i] = ex
      lanes[i].push(e)
    }
    rows = lanes.map((l) => ({ events: l }))
  } else {
    rows = world.entities
      .filter((e) => isCharacter(world, e))
      .map((c) => ({ label: c.name, events: visible.filter((e) => e.entityIds.includes(c.id)) }))
  }

  const covRows = showCov ? cov : []
  const top = 28
  const covH = covRows.length * 22 + (covRows.length ? 10 : 0)
  const rowH = 30
  const H = top + covH + rows.length * rowH + 12
  const step = niceStep(90 / ppy)
  const ticks: number[] = []
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) ticks.push(t)

  return (
    <div className="view">
      <div className="toolbar">
        <div className="seg">
          <button className={mode === 'lanes' ? 'on' : ''} onClick={() => setMode('lanes')}>まとめて</button>
          <button className={mode === 'chars' ? 'on' : ''} onClick={() => setMode('chars')}>キャラ別</button>
        </div>
        <label className="inline">
          表示範囲
          <input type="number" value={from} onChange={(e) => setRange({ from: Number(e.target.value), to })} aria-label="表示の始まりの年" />
          〜
          <input type="number" value={to} onChange={(e) => setRange({ from, to: Number(e.target.value) })} aria-label="表示の終わりの年" />
          年
        </label>
        <button className="small" onClick={() => setRange(null)}>全体</button>
        <label className="inline"><input type="checkbox" checked={showCov} onChange={(e) => setShowCov(e.target.checked)} /> 作品の担当範囲</label>
        {allTags.length > 0 && (
          <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="タグで絞り込む">
            <option value="">タグ：すべて</option>
            {allTags.map((t) => <option key={t} value={t}>#{t}</option>)}
          </select>
        )}
        <span className="spacer" />
        <button className="primary" onClick={() => open({ kind: 'event', draft: blankEvent({ y: Math.round(to) }) })}><Plus size={16} /> 出来事を追加</button>
      </div>

      {events.length === 0 ? (
        <Empty>年表に出来事がありません。世界で起きたことを、日時つきで追加しましょう。</Empty>
      ) : (
        <div className="timeline-wrap" ref={wrap}>
          <svg width={W} height={H} className="timeline" role="img" aria-label="世界年表">
            {gapList.filter(([a, b]) => b >= from && a <= to).map(([a, b], i) => (
              <rect key={i} x={x(Math.max(a, from))} y={top - 4} width={Math.max(2, x(Math.min(b, to)) - x(Math.max(a, from)))} height={Math.max(covH, 8)} className="gap"><title>まだどの作品でも描いていない期間</title></rect>
            ))}
            {ticks.map((t) => (
              <g key={t}>
                <line x1={x(t)} x2={x(t)} y1={top - 6} y2={H} className="tick" />
                <text x={x(t) + 3} y={14} className="tick-label">{fmtYear(t)}</text>
              </g>
            ))}
            {covRows.map((c, i) => {
              const color = WORK_COLORS[i % WORK_COLORS.length]
              const y = top + i * 22
              if (c.from === undefined) return <text key={c.work.id} x={padL + 4} y={y + 14} className="cov-label muted">{c.work.title}：年表に結びついたシーンなし</text>
              const a = Math.max(c.from, from)
              const b = Math.min(c.to!, to)
              if (b < a) return <text key={c.work.id} x={padL + 4} y={y + 14} className="cov-label muted">{c.work.title}（表示範囲の外）</text>
              return (
                <g key={c.work.id}>
                  <rect x={x(a)} y={y + 3} width={Math.max(4, x(b) - x(a))} height={14} rx={7} fill={color} opacity={0.2} />
                  {c.events.filter(inRange).map((e) => <circle key={e.id} cx={x(num(e.start))} cy={y + 10} r={3.5} fill={color} />)}
                  <text x={x(a) + 6} y={y + 14} className="cov-label" fill={color}>{c.work.title}</text>
                </g>
              )
            })}
            {rows.map((r, i) => {
              const y = top + covH + i * rowH
              return (
                <g key={i}>
                  {r.label && <text x={6} y={y + 19} className="row-name">{r.label}</text>}
                  {mode === 'chars' && <line x1={padL} x2={W - 16} y1={y + rowH - 2} y2={y + rowH - 2} className="row-line" />}
                  {r.events.map((e) => {
                    const sx = x(Math.max(num(e.start), from))
                    const ex = x(Math.min(num(e.end ?? e.start), to))
                    const isRange = e.end && ex - sx > 3
                    return (
                      <g key={e.id} className="ev" onClick={() => open({ kind: 'event', draft: structuredClone(e) })}>
                        <title>{`${fmtRange(e.start, e.end)}　${e.title}`}</title>
                        {isRange ? <rect x={sx} y={y + 7} width={ex - sx} height={16} rx={4} className="ev-range" /> : <circle cx={sx} cy={y + 15} r={5} className="ev-dot" />}
                        <text x={(isRange ? sx : sx + 8) + 4} y={y + 19} className="ev-label">{e.title}</text>
                      </g>
                    )
                  })}
                </g>
              )
            })}
          </svg>
        </div>
      )}

      {showCov && events.length > 0 && (
        <div className="two-col">
          <div>
            <h3>まだ描いていない期間</h3>
            {gapList.length === 0 ? <p className="muted">ありません。すべての期間がどれかの作品の担当範囲に入っています。</p> : (
              <ul className="plain">{gapList.map(([a, b], i) => <li key={i}>{fmtYear(a)} 〜 {fmtYear(b)}</li>)}</ul>
            )}
          </div>
          <div>
            <h3>どの作品でも描いていない出来事</h3>
            {loose.length === 0 ? <p className="muted">ありません。</p> : (
              <ul className="plain">{loose.map((e) => (
                <li key={e.id}><button className="link" onClick={() => open({ kind: 'event', draft: structuredClone(e) })}>{fmtRange(e.start, e.end)}　{e.title}</button></li>
              ))}</ul>
            )}
          </div>
        </div>
      )}

      <h3>出来事の一覧（時系列順）</h3>
      <table className="table">
        <thead><tr><th style={{ width: 170 }}>いつ</th><th>出来事</th><th>場所</th><th>関わるもの</th></tr></thead>
        <tbody>
          {events.filter((e) => !tag || e.tags.includes(tag)).map((e) => (
            <tr key={e.id} className="clickable" onClick={() => open({ kind: 'event', draft: structuredClone(e) })}>
              <td>{fmtRange(e.start, e.end)}</td>
              <td>{e.title} <Tags tags={e.tags} /></td>
              <td>{world.entities.find((x) => x.id === e.placeId)?.name ?? ''}</td>
              <td className="muted">{e.entityIds.map((id) => world.entities.find((x) => x.id === id)?.name).filter(Boolean).join('、')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
