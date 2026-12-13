import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useStore } from '../store'
import { MultiPicker, Empty } from '../ui'
import { entityOptions, useEditor } from '../editors'
import { findScene, isCharacter } from '../analysis'
import { fmt } from '../date'
import type { ID, Knower, Knowledge } from '../types'
import { newId } from '../types'

type Col = { key: string; label: string; sub?: string; knower: Knower; unitId?: ID; firstUnit?: boolean }

export function DisclosureView() {
  const { world } = useStore()
  const { open } = useEditor()
  const chars = world.entities.filter((e) => isCharacter(world, e))
  const [shown, setShown] = useState<ID[]>(() => {
    const used = new Set(world.knowledge.flatMap((k) => (k.knower.kind === 'entity' ? [k.knower.entityId] : [])))
    return chars.filter((c) => used.has(c.id)).map((c) => c.id)
  })

  const cols: Col[] = [
    ...shown.map((id) => ({ key: id, label: world.entities.find((e) => e.id === id)?.name ?? '？', knower: { kind: 'entity', entityId: id } as Knower })),
    ...world.works.flatMap((w): Col[] => {
      const knower: Knower = { kind: 'audience', workId: w.id }
      const who = w.format === 'game' ? 'プレイヤー' : w.format === 'video' ? '視聴者' : '読者'
      if (w.format === 'game' && w.units.length > 1)
        return w.units.map((u, i) => ({ key: `${w.id}:${u.id}`, label: `${who}：${u.title}`, sub: w.title, knower, unitId: u.id, firstUnit: i === 0 }))
      return [{ key: w.id, label: who, sub: w.title, knower }]
    }),
  ]

  const cellItems = (infoId: ID, c: Col) =>
    world.knowledge.filter((k) => {
      if (k.infoId !== infoId) return false
      if (c.knower.kind === 'entity') return k.knower.kind === 'entity' && k.knower.entityId === c.knower.entityId
      if (k.knower.kind !== 'audience' || k.knower.workId !== c.knower.workId) return false
      if (!c.unitId) return true
      const sr = findScene(world, k.sceneId)
      return sr ? sr.unit.id === c.unitId : !!c.firstUnit
    })

  const describe = (k: Knowledge) => {
    const parts: string[] = []
    const ev = world.events.find((e) => e.id === k.eventId)
    if (ev) parts.push(`${fmt(ev.start)} ${ev.title}`)
    const sr = findScene(world, k.sceneId)
    if (sr) parts.push(`${sr.index + 1}. ${sr.scene.title}`)
    return parts.length ? parts.join(' / ') : '時点未設定'
  }

  return (
    <div className="view">
      <div className="toolbar">
        <span>表示するキャラ</span>
        <MultiPicker options={entityOptions(world, 'character')} value={shown} onChange={setShown} />
        <span className="spacer" />
        <button className="primary" onClick={() => open({ kind: 'info', draft: { id: newId(), title: '', detail: '' } })}><Plus size={16} /> 情報を追加</button>
      </div>
      <p className="muted small">行が情報（秘密・真相など）、列が「知る人」。キャラは世界の中で知る時点、プレイヤー・視聴者は知る場面を記録します。ゲームはルートごとに列が分かれます。空いたマスは、まだ知らない状態です。</p>

      {world.infos.length === 0 ? <Empty>秘密や真相などの「情報」を追加して、誰がいつ知るかを記録しましょう。</Empty> : (
        <div className="table-scroll">
          <table className="table disclosure">
            <thead>
              <tr>
                <th>情報</th>
                {cols.map((c) => <th key={c.key}>{c.label}{c.sub && <div className="muted small">{c.sub}</div>}</th>)}
              </tr>
            </thead>
            <tbody>
              {world.infos.map((info) => (
                <tr key={info.id}>
                  <td className="clickable" onClick={() => open({ kind: 'info', draft: structuredClone(info) })}>
                    <strong>{info.title}</strong>
                    {info.eventId && <div className="muted small">元：{world.events.find((e) => e.id === info.eventId)?.title}</div>}
                  </td>
                  {cols.map((c) => {
                    const items = cellItems(info.id, c)
                    return (
                      <td key={c.key} className={items.length ? 'known' : ''}>
                        {items.map((k) => (
                          <button key={k.id} className="known-item" onClick={() => open({ kind: 'knowledge', draft: structuredClone(k) })}>{describe(k)}</button>
                        ))}
                        {!items.length && (
                          <button
                            className="icon add-known"
                            aria-label="知る時点を追加"
                            onClick={() => {
                              const unitScene = c.unitId ? world.works.find((w) => c.knower.kind === 'audience' && w.id === c.knower.workId)?.units.find((u) => u.id === c.unitId)?.scenes[0]?.id : undefined
                              open({ kind: 'knowledge', draft: { id: newId(), infoId: info.id, knower: c.knower, sceneId: unitScene, note: '' } })
                            }}
                          ><Plus size={14} /></button>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
