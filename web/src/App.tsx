import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { AlertTriangle, BookOpen, Clock, Database, Eye, Globe2, Lightbulb, Link2, Maximize2, Minimize2, Pencil, Plus, Search, Sparkles, X } from 'lucide-react'
import { AiChatView, ChatProvider } from './ai/AiChat'
import { NavContext, useNav } from './nav'
import { EntityDetail } from './views/EntityDetail'
import type { Entity, ID } from './types'
import { emptyWorld } from './sample'
import { WritingProvider, useWriting } from './writing'
import { StoryEditor } from './StoryEditor'
import { StoreProvider, useStore } from './store'
import { EditorProvider, useEditor } from './editors'
import { allScenes, checkWorld } from './analysis'
import type { Ref } from './analysis'
import { fmt } from './date'
import { WorldView } from './views/WorldView'
import { TimelineView } from './views/TimelineView'
import { WorksView } from './views/WorksView'
import { SnapshotView } from './views/SnapshotView'
import { ChecksView } from './views/ChecksView'
import { ForeshadowView } from './views/ForeshadowView'
import { DisclosureView } from './views/DisclosureView'
import { IdeasView } from './views/IdeasView'
import { DataView } from './views/DataView'

const TABS = [
  { id: 'world', label: '世界観', icon: Globe2, view: WorldView },
  { id: 'timeline', label: '年表', icon: Clock, view: TimelineView },
  { id: 'works', label: '作品', icon: BookOpen, view: WorksView },
  { id: 'snapshot', label: '時点ビュー', icon: Eye, view: SnapshotView },
  { id: 'foreshadow', label: '伏線', icon: Link2, view: ForeshadowView },
  { id: 'disclosure', label: '情報開示', icon: Search, view: DisclosureView },
  { id: 'checks', label: '矛盾チェック', icon: AlertTriangle, view: ChecksView },
  { id: 'ideas', label: 'ネタ帳', icon: Lightbulb, view: IdeasView },
  { id: 'ai', label: 'AIチャット', icon: Sparkles, view: AiChatView },
  { id: 'data', label: 'データ', icon: Database, view: DataView },
] as const

type TabId = (typeof TABS)[number]['id']

export default function App() {
  return (
    <StoreProvider>
      <WritingProvider>
        <EditorProvider>
          <ChatProvider>
            <Shell />
          </ChatProvider>
        </EditorProvider>
      </WritingProvider>
    </StoreProvider>
  )
}

function Shell() {
  const { data, world, setData, update, saved } = useStore()
  const [tab, setTab] = useState<TabId>('world')
  const [q, setQ] = useState('')
  const [renaming, setRenaming] = useState(false)
  const rename = (name: string) => {
    const n = name.trim()
    if (n) update((w) => { w.name = n })
    setRenaming(false)
  }
  const errors = useMemo(() => checkWorld(world).filter((i) => i.level === 'error').length, [world])
  const Tab = TABS.find((t) => t.id === tab)!

  // 左側に表示する項目の詳細（本文のリンクなどから開く）
  const [detail, setDetail] = useState<ID | null>(null)
  // 集中モード：左側を隠して本文エディタだけにする
  const [focus, setFocusState] = useState(() => localStorage.getItem('plot-app:focus') === '1')
  const setFocus = (v: boolean) => {
    localStorage.setItem('plot-app:focus', v ? '1' : '0')
    setFocusState(v)
  }
  const [detailNew, setDetailNew] = useState(false)
  const nav = {
    showEntity: (id: ID) => {
      setDetail(id)
      setDetailNew(false)
      setQ('')
      setFocus(false)
    },
    createEntity: (ent: Entity) => {
      update((w) => void w.entities.push(ent))
      setDetail(ent.id)
      setDetailNew(true)
      setQ('')
      setFocus(false)
    },
    focus,
    setFocus,
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setFocus(!focus)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  useEffect(() => setDetail(null), [world.id])

  // 本文エディタの幅（ドラッグで変更、ブラウザに記憶）
  const [editorW, setEditorW] = useState(() => Number(localStorage.getItem('plot-app:editor-width')) || Math.round(Math.min(460, window.innerWidth * 0.42)))
  const startResize = (e: ReactPointerEvent) => {
    e.preventDefault()
    const move = (ev: PointerEvent) => setEditorW(Math.min(Math.max(window.innerWidth - ev.clientX, 300), window.innerWidth * 0.7))
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.classList.remove('resizing')
    }
    document.body.classList.add('resizing')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  useEffect(() => localStorage.setItem('plot-app:editor-width', String(Math.round(editorW))), [editorW])

  return (
    <NavContext.Provider value={nav}>
    <div className={`app ${focus ? 'focus' : ''}`} style={{ '--editor-w': `min(${Math.round(editorW)}px, 70vw)` } as CSSProperties}>
      <header className="header">
        <span className="logo">プロットノート</span>
        {renaming ? (
          <input
            autoFocus
            className="world-name-input"
            defaultValue={world.name}
            aria-label="世界の名前"
            onFocus={(e) => e.target.select()}
            onBlur={(e) => rename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') rename(e.currentTarget.value)
              if (e.key === 'Escape') setRenaming(false)
            }}
          />
        ) : (
          <select className="world-select" value={world.id} onChange={(e) => setData((d) => ({ ...d, currentWorldId: e.target.value }))} aria-label="世界を切り替える">
            {data.worlds.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        )}
        <button className="icon" title="世界の名前を変える" aria-label="世界の名前を変える" onClick={() => setRenaming(true)}><Pencil size={16} /></button>
        <button
          className="icon"
          title="新しい世界を作る"
          aria-label="新しい世界を作る"
          onClick={() => {
            const w = emptyWorld('新しい世界')
            setData((d) => ({ ...d, worlds: [...d.worlds, w], currentWorldId: w.id }))
            setTab('world')
            setRenaming(true)
          }}
        ><Plus size={16} /></button>
        <span className="spacer" />
        <div className="search">
          <Search size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="世界観・年表・シーンを検索" aria-label="検索" />
          {q && <button className="icon" onClick={() => setQ('')} aria-label="検索を消す"><X size={14} /></button>}
        </div>
        <span className="saved muted small">{saved === 'saved' ? '保存済み' : '保存中…'}</span>
        <button className={`small ${focus ? 'on' : ''}`} onClick={() => setFocus(!focus)} title="左側を隠して本文だけにする（Ctrl+Shift+F）">
          {focus ? <Minimize2 size={14} /> : <Maximize2 size={14} />} {focus ? '集中モードを終える' : '集中モード'}
        </button>
      </header>
      <nav className="nav">
        {TABS.map((t) => {
          const Icon = t.icon
          return (
            <button key={t.id} className={tab === t.id && !q && !detail ? 'on' : ''} title={t.label} onClick={() => { setTab(t.id); setQ(''); setDetail(null) }}>
              <Icon size={16} />
              <span>{t.label}</span>
              {t.id === 'checks' && errors > 0 && <span className="count">{errors}</span>}
            </button>
          )
        })}
      </nav>
      <main className="main">
        {q ? (
          <>
            <h1 className="view-title">「{q}」の検索結果</h1>
            <SearchResults q={q} />
          </>
        ) : detail ? (
          <EntityDetail id={detail} isNew={detailNew} onBack={() => setDetail(null)} />
        ) : (
          <>
            <h1 className="view-title">{Tab.label}</h1>
            <Tab.view key={`${world.id}-${tab}`} />
          </>
        )}
      </main>
      <div className="resizer" onPointerDown={startResize} role="separator" aria-orientation="vertical" aria-label="本文エディタの幅を変える" title="ドラッグで幅を変える" />
      <StoryEditor key={world.id} />
    </div>
    </NavContext.Provider>
  )
}

function SearchResults({ q }: { q: string }) {
  const { world } = useStore()
  const { openRef, open } = useEditor()
  const { setSceneId } = useWriting()
  const { showEntity } = useNav()
  const k = q.toLowerCase()
  const hit = (...s: (string | undefined)[]) => s.some((x) => x?.toLowerCase().includes(k))
  const results: { kind: string; title: string; sub: string; ref?: Ref; onClick?: () => void }[] = [
    ...world.entities.filter((e) => hit(e.name, e.summary, e.tags.join(' '), ...(e.aliases ?? []), ...e.fields.map((f) => `${f.key} ${f.value}`))).map((e) => ({ kind: world.types.find((t) => t.id === e.typeId)?.name ?? '項目', title: e.name, sub: e.summary, onClick: () => showEntity(e.id) })),
    ...world.events.filter((e) => hit(e.title, e.summary, e.tags.join(' '))).map((e) => ({ kind: '出来事', title: e.title, sub: fmt(e.start), ref: { kind: 'event' as const, id: e.id } })),
    ...allScenes(world).filter((r) => hit(r.scene.title, r.scene.summary, r.scene.tags.join(' '), r.scene.condition, r.scene.flags)).map((r) => ({ kind: 'シーン', title: r.scene.title, sub: `${r.work.title} / ${r.unit.title}`, ref: { kind: 'scene' as const, id: r.scene.id } })),
    ...allScenes(world).filter((r) => hit(r.scene.body)).map((r) => {
      const body = r.scene.body ?? ''
      const i = body.toLowerCase().indexOf(k)
      return { kind: '本文', title: r.scene.title, sub: `…${body.slice(Math.max(0, i - 15), i + k.length + 25).replace(/\n/g, ' ')}…`, onClick: () => setSceneId(r.scene.id) }
    }),
    ...world.foreshadows.filter((f) => hit(f.title, f.note)).map((f) => ({ kind: '伏線', title: f.title, sub: f.note, onClick: () => open({ kind: 'foreshadow', draft: structuredClone(f) }) })),
    ...world.infos.filter((i) => hit(i.title, i.detail)).map((i) => ({ kind: '情報', title: i.title, sub: i.detail, onClick: () => open({ kind: 'info', draft: structuredClone(i) }) })),
    ...world.ideas.filter((i) => hit(i.text, i.tags.join(' '))).map((i) => ({ kind: 'ネタ帳', title: i.text, sub: '' })),
  ]
  if (!results.length) return <div className="empty">見つかりませんでした。</div>
  return (
    <ul className="results">
      {results.map((r, i) => (
        <li key={i}>
          <button className="result" onClick={() => (r.ref ? openRef(r.ref) : r.onClick?.())}>
            <span className="badge">{r.kind}</span>
            <strong>{r.title}</strong>
            <span className="muted small">{r.sub}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
