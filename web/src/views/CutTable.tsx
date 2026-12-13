import { ArrowDown, ArrowUp, Download, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../store'
import { blankScene, useEditor } from '../editors'
import { flatScenes, sceneDuration, timecode, unitDuration } from '../analysis'
import type { Cut, ID, Scene, Work } from '../types'
import { CUT_FIELDS, blankCut } from '../types'

const csvCell = (v: string | number | undefined) => {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const toCsv = (work: Work) => {
  const rows: (string | number | undefined)[][] = [['話', '場面', 'カット', '秒', '開始', ...CUT_FIELDS.map((f) => f.label)]]
  for (const u of work.units) {
    let t = 0
    for (const s of u.scenes) {
      const cuts = s.cuts ?? []
      if (!cuts.length) {
        rows.push([u.title, s.title, '', s.durationSec, timecode(t), '', s.summary, '', '', '', ''])
        t += sceneDuration(s)
        continue
      }
      cuts.forEach((c, i) => {
        rows.push([u.title, s.title, i + 1, c.durationSec, timecode(t), ...CUT_FIELDS.map((f) => c[f.key])])
        t += c.durationSec ?? 0
      })
    }
  }
  return '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')
}

export function CutTable({ work }: { work: Work }) {
  const { update } = useStore()
  const { open } = useEditor()
  const numbers = new Map(flatScenes(work).map((r) => [r.scene.id, r.index + 1]))

  const editScene = (sceneId: ID, fn: (s: Scene) => void) =>
    update((w) => {
      const s = w.works.find((x) => x.id === work.id)?.units.flatMap((u) => u.scenes).find((x) => x.id === sceneId)
      if (s) fn(s)
    })

  const editCut = (sceneId: ID, cutId: ID, p: Partial<Cut>) =>
    editScene(sceneId, (s) => {
      s.cuts = (s.cuts ?? []).map((c) => (c.id === cutId ? { ...c, ...p } : c))
    })

  const moveCut = (sceneId: ID, i: number, dir: -1 | 1) =>
    editScene(sceneId, (s) => {
      const cs = s.cuts ?? []
      const j = i + dir
      if (j < 0 || j >= cs.length) return
      ;[cs[i], cs[j]] = [cs[j], cs[i]]
    })

  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([toCsv(work)], { type: 'text/csv' }))
    a.download = `${work.title}_カット表.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div>
      <div className="toolbar">
        <span className="muted small">セルに直接書き込めます（自動保存）。場面の尺は、カットの秒数の合計になります。</span>
        <span className="spacer" />
        <button onClick={download}><Download size={14} /> CSV で書き出す</button>
      </div>

      {work.units.map((u) => {
        const total = unitDuration(u)
        const over = !!work.targetSec && total > work.targetSec
        let t = 0
        return (
          <div key={u.id} className="unit">
            <div className="unit-head">
              <strong>{u.title}</strong>
              <span className={`duration ${over ? 'over' : ''}`}>
                {timecode(total)}（{total}秒）{work.targetSec ? ` / 目標 ${timecode(work.targetSec)}` : ''}
                {over && '　目標を超えています'}
              </span>
            </div>
            <div className="table-scroll">
              <table className="table cuts">
                <thead>
                  <tr>
                    <th style={{ width: 44 }}>No.</th>
                    <th style={{ width: 70 }}>秒</th>
                    <th style={{ width: 52 }}>開始</th>
                    {CUT_FIELDS.map((f) => <th key={f.key}>{f.label}</th>)}
                    <th style={{ width: 70 }} />
                  </tr>
                </thead>
                <tbody>
                  {u.scenes.map((s) => {
                    const cuts = s.cuts ?? []
                    const sceneStart = t
                    if (!cuts.length) t += sceneDuration(s)
                    return [
                      <tr key={s.id} className="cut-scene">
                        <td colSpan={3 + CUT_FIELDS.length + 1}>
                          <span className="cut-scene-head">
                            <button className="link" onClick={() => open({ kind: 'scene', draft: structuredClone(s), workId: work.id, unitId: u.id })}>
                              場面 {numbers.get(s.id)}. {s.title}
                            </button>
                            <span className="muted small">{timecode(sceneStart)} から {sceneDuration(s)}秒</span>
                            <button
                              className="small"
                              onClick={() =>
                                editScene(s.id, (x) => {
                                  // 最初のカットには、それまで場面に入れていた尺を引き継ぐ
                                  const first = !x.cuts?.length
                                  x.cuts = [...(x.cuts ?? []), { ...blankCut(), durationSec: first ? x.durationSec : undefined }]
                                })
                              }
                            ><Plus size={12} /> カットを追加</button>
                          </span>
                          {!cuts.length && <div className="muted small">カットはまだありません。{s.summary}</div>}
                        </td>
                      </tr>,
                      ...cuts.map((c, i) => {
                        const start = t
                        t += c.durationSec ?? 0
                        return (
                          <tr key={c.id}>
                            <td className="muted">{i + 1}</td>
                            <td>
                              <input type="number" min={0} step={0.5} value={c.durationSec ?? ''} aria-label="秒" onChange={(e) => editCut(s.id, c.id, { durationSec: e.target.value === '' ? undefined : Number(e.target.value) })} />
                            </td>
                            <td className="muted small">{timecode(start)}</td>
                            {CUT_FIELDS.map((f) => (
                              <td key={f.key}>
                                <textarea rows={2} value={c[f.key]} placeholder={f.placeholder} aria-label={f.label} onChange={(e) => editCut(s.id, c.id, { [f.key]: e.target.value })} />
                              </td>
                            ))}
                            <td>
                              <span className="cut-tools">
                                <button className="icon" onClick={() => moveCut(s.id, i, -1)} aria-label="上へ"><ArrowUp size={14} /></button>
                                <button className="icon" onClick={() => moveCut(s.id, i, 1)} aria-label="下へ"><ArrowDown size={14} /></button>
                                <button className="icon" onClick={() => editScene(s.id, (x) => { x.cuts = (x.cuts ?? []).filter((y) => y.id !== c.id) })} aria-label="カットを削除"><Trash2 size={14} /></button>
                              </span>
                            </td>
                          </tr>
                        )
                      }),
                    ]
                  })}
                </tbody>
              </table>
            </div>
            <button className="add-scene" onClick={() => open({ kind: 'scene', draft: { ...blankScene(), cuts: [blankCut()] }, workId: work.id, unitId: u.id })}><Plus size={14} /> 場面を追加</button>
          </div>
        )
      })}
    </div>
  )
}
