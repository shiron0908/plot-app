import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useStore } from '../store'
import { useEditor, blankEvent, blankEntity } from '../editors'
import { Empty, Tags } from '../ui'
import { useNav } from '../nav'
import { newId } from '../types'

export function IdeasView() {
  const { world, update } = useStore()
  const { open } = useEditor()
  const { createEntity } = useNav()
  const [text, setText] = useState('')

  const add = () => {
    const t = text.trim()
    if (!t) return
    const tags = [...t.matchAll(/#(\S+)/g)].map((m) => m[1])
    update((w) => { w.ideas.unshift({ id: newId(), text: t.replace(/#\S+/g, '').trim(), tags, createdAt: Date.now() }) })
    setText('')
  }

  return (
    <div className="view">
      <div className="idea-input">
        <textarea
          rows={2}
          value={text}
          placeholder="思いついたことをメモ（#タグ も使えます）　Ctrl+Enter で追加"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add() }}
        />
        <button className="primary" onClick={add}>追加</button>
      </div>
      {world.ideas.length === 0 ? <Empty>まだメモがありません。</Empty> : (
        <ul className="ideas">
          {world.ideas.map((i) => (
            <li key={i.id} className="idea">
              <div className="grow">
                <p>{i.text}</p>
                <span className="muted small">{new Date(i.createdAt).toLocaleDateString('ja-JP')}</span> <Tags tags={i.tags} />
              </div>
              <span className="idea-tools">
                <button className="small" onClick={() => { const d = blankEvent(); d.title = i.text.slice(0, 40); d.summary = i.text; d.tags = i.tags; open({ kind: 'event', draft: d }) }}>出来事にする</button>
                <button className="small" onClick={() => { const d = blankEntity(world.types[0]?.id); d.name = i.text.slice(0, 20); d.summary = i.text; d.tags = i.tags; createEntity(d) }}>設定にする</button>
                <button className="icon" aria-label="削除" onClick={() => update((w) => { w.ideas = w.ideas.filter((x) => x.id !== i.id) })}><Trash2 size={14} /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
