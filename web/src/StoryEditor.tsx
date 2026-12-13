import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Eye, PenLine, Plus, Settings2, UserPlus } from 'lucide-react'
import { useStore } from './store'
import { blankEntity, blankScene, useEditor } from './editors'
import { allScenes, flatScenes, sceneEntityIds, sceneEvent } from './analysis'
import { fmtRange } from './date'
import { countChars, useWriting } from './writing'
import { useNav } from './nav'
import { buildMatcher, mentionedIds } from './mentions'
import type { Matcher, Mention } from './mentions'
import type { Format, ID, World } from './types'
import { FORMAT_LABEL, newId } from './types'

const PREF = 'plot-app:editor-pref'
interface Pref {
  vertical: boolean
  size: number
  preview: boolean
}
const loadPref = (): Pref => {
  try {
    return { vertical: false, size: 16, preview: false, ...JSON.parse(localStorage.getItem(PREF) ?? '{}') }
  } catch {
    return { vertical: false, size: 16, preview: false }
  }
}

const RUBY = /[|｜]([^《|｜\n]+)《([^》\n]+)》|([\p{Script=Han}々〆ヶ]+)《([^》\n]+)》/gu

const typeColor = (w: World, id: ID) => w.types.find((t) => t.id === w.entities.find((e) => e.id === id)?.typeId)?.color ?? '#64748b'

/** 1行を「ルビ」と「名前のリンク」に分けて表示する */
const renderLine = (line: string, matcher: Matcher, w: World, onLink: (id: ID) => void): ReactNode[] => {
  const linkify = (s: string, keyBase: number): ReactNode[] => {
    const out: ReactNode[] = []
    let last = 0
    for (const m of matcher.find(s)) {
      if (m.start > last) out.push(s.slice(last, m.start))
      out.push(
        <button key={`${keyBase}-${m.start}`} className="mention" style={{ '--c': typeColor(w, m.entityId) } as CSSProperties} onClick={() => onLink(m.entityId)}>
          {s.slice(m.start, m.end)}
        </button>,
      )
      last = m.end
    }
    if (last < s.length) out.push(s.slice(last))
    return out
  }
  const out: ReactNode[] = []
  let last = 0
  for (const m of line.matchAll(RUBY)) {
    if (m.index! > last) out.push(...linkify(line.slice(last, m.index), last))
    out.push(
      <ruby key={`r${m.index}`}>
        {m[1] ?? m[3]}
        <rt>{m[2] ?? m[4]}</rt>
      </ruby>,
    )
    last = m.index! + m[0].length
  }
  if (last < line.length) out.push(...linkify(line.slice(last), last))
  return out
}

/** 書く画面で、名前に下線を引くための裏の層 */
const Backdrop = ({ text, mentions, w }: { text: string; mentions: Mention[]; w: World }) => {
  const out: ReactNode[] = []
  let last = 0
  for (const m of mentions) {
    if (m.start > last) out.push(text.slice(last, m.start))
    out.push(<mark key={m.start} style={{ '--c': typeColor(w, m.entityId) } as CSSProperties}>{text.slice(m.start, m.end)}</mark>)
    last = m.end
  }
  out.push(text.slice(last) + '\n')
  return <>{out}</>
}

export function StoryEditor() {
  const { world, update } = useStore()
  const { open } = useEditor()
  const { showEntity, focus } = useNav()
  const { sceneId, setSceneId } = useWriting()
  const refs = useMemo(() => allScenes(world), [world])
  const cur = refs.find((r) => r.scene.id === sceneId) ?? refs[0]
  const matcher = useMemo(() => buildMatcher(world), [world.entities])
  const [pref, setPref] = useState<Pref>(loadPref)
  const [text, setText] = useState(cur?.scene.body ?? '')
  const [sel, setSel] = useState<{ start: number; end: number }>({ start: 0, end: 0 })
  const pending = useRef<{ id: ID; text: string } | null>(null)
  const loadedId = useRef<ID | undefined>(cur?.scene.id)
  const area = useRef<HTMLTextAreaElement>(null)
  const back = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const [focusTitle, setFocusTitle] = useState(false)

  useEffect(() => localStorage.setItem(PREF, JSON.stringify(pref)), [pref])

  const commit = () => {
    const p = pending.current
    if (!p) return
    pending.current = null
    update((w) => {
      for (const wk of w.works) for (const u of wk.units) for (const s of u.scenes) if (s.id === p.id) s.body = p.text
    })
  }

  // 少し入力が止まったら保存する
  useEffect(() => {
    if (!pending.current) return
    const t = window.setTimeout(commit, 500)
    return () => window.clearTimeout(t)
  })

  // シーンを切り替えたら、書きかけを保存してから読み込む。外から本文が変わったときも読み込み直す
  useEffect(() => {
    if (loadedId.current !== cur?.scene.id) {
      commit()
      loadedId.current = cur?.scene.id
      setText(cur?.scene.body ?? '')
      setSel({ start: 0, end: 0 })
    } else if (!pending.current) {
      setText(cur?.scene.body ?? '')
    }
  }, [cur?.scene.id, cur?.scene.body])

  useEffect(() => {
    const flush = () => commit()
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  })

  // 新しいシーンを作ったら、タイトルの入力欄に移る
  useEffect(() => {
    if (focusTitle && titleRef.current) {
      titleRef.current.focus()
      setFocusTitle(false)
    }
  })

  /** 最初の1シーンを作る（作品がなければ作品ごと作る） */
  const startWriting = (format: Format) => {
    const s = blankScene()
    update((w) => {
      let work = w.works[0]
      if (!work) {
        work = { id: newId(), title: `無題の${FORMAT_LABEL[format].name}`, format, note: '', targetSec: format === 'video' ? 60 : undefined, units: [] }
        w.works.push(work)
      }
      if (!work.units.length) work.units.push({ id: newId(), title: work.format === 'video' ? '#1' : work.format === 'game' ? '共通ルート' : '第1章', scenes: [] })
      work.units[0].scenes.push(s)
    })
    setSceneId(s.id)
    setFocusTitle(true)
  }

  if (!cur) {
    return (
      <aside className="story-editor">
        <div className="se-empty">
          <PenLine size={22} />
          <p>書き始めましょう。作品とシーンは自動で作ります。</p>
          <div className="btns center">
            {world.works.length ? (
              <button className="primary" onClick={() => startWriting(world.works[0].format)}><Plus size={14} /> 「{world.works[0].title}」に最初のシーンを作る</button>
            ) : (
              (Object.keys(FORMAT_LABEL) as Format[]).map((f) => (
                <button key={f} className="primary" onClick={() => startWriting(f)}>{FORMAT_LABEL[f].name}を書く</button>
              ))
            )}
          </div>
        </div>
      </aside>
    )
  }

  const onChange = (v: string) => {
    setText(v)
    pending.current = { id: cur.scene.id, text: v }
  }

  const trackSel = () => {
    const el = area.current
    if (el) setSel({ start: el.selectionStart, end: el.selectionEnd })
  }

  const syncScroll = () => {
    if (area.current && back.current) {
      back.current.scrollTop = area.current.scrollTop
      back.current.scrollLeft = area.current.scrollLeft
    }
  }

  const insertRuby = () => {
    const el = area.current
    if (!el) return
    const { selectionStart: a, selectionEnd: b } = el
    const word = text.slice(a, b) || '漢字'
    onChange(`${text.slice(0, a)}｜${word}《》${text.slice(b)}`)
    requestAnimationFrame(() => {
      el.focus()
      const pos = a + word.length + 2
      el.setSelectionRange(pos, pos)
    })
  }

  /** 今のシーンのすぐ後ろに新しいシーンを作って移る */
  const addNextScene = () => {
    commit()
    const s = blankScene()
    update((w) => {
      const u = w.works.find((x) => x.id === cur.work.id)?.units.find((x) => x.id === cur.unit.id)
      if (!u) return
      u.scenes.splice(u.scenes.findIndex((x) => x.id === cur.scene.id) + 1, 0, s)
    })
    setSceneId(s.id)
    setFocusTitle(true)
  }

  const setTitle = (title: string) =>
    update((w) => {
      for (const wk of w.works) for (const u of wk.units) for (const s of u.scenes) if (s.id === cur.scene.id) s.title = title
    })

  const mentions = matcher.find(text)
  const atCaret = sel.start === sel.end ? mentions.find((m) => m.start <= sel.start && sel.start <= m.end) : undefined
  const caretEntity = atCaret && world.entities.find((e) => e.id === atCaret.entityId)
  const selected = text.slice(sel.start, sel.end)
  const canRegister = !pref.preview && selected.trim().length >= 2 && selected.length <= 30 && !selected.includes('\n') && !world.entities.some((e) => e.name === selected.trim())

  const idx = refs.indexOf(cur)
  const ev = sceneEvent(world, cur.scene)
  const planned = sceneEntityIds(world, cur.scene)
  const inBody = mentionedIds(matcher, text)
  const appearing = [...new Set([...inBody, ...planned])]
  const chars = countChars(text)
  const workChars = flatScenes(cur.work).reduce((t, r) => t + countChars(r.scene.id === cur.scene.id ? text : r.scene.body ?? ''), 0)
  const L = FORMAT_LABEL[cur.work.format]
  const charType = world.types.find((t) => t.kind === 'character') ?? world.types[0]

  return (
    <aside className={`story-editor ${focus ? 'focus' : ''}`}>
      <div className="se-head">
        <button className="icon" disabled={idx <= 0} onClick={() => setSceneId(refs[idx - 1].scene.id)} aria-label="前のシーン" title="前のシーン"><ChevronLeft size={18} /></button>
        <select className="se-select" value={cur.scene.id} onChange={(e) => setSceneId(e.target.value)} aria-label="書くシーン">
          {world.works.map((wk) => (
            <optgroup key={wk.id} label={wk.title}>
              {flatScenes(wk).map((r) => (
                <option key={r.scene.id} value={r.scene.id}>{r.unit.title}　{r.index + 1}. {r.scene.title || '（無題）'}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <button className="icon" disabled={idx >= refs.length - 1} onClick={() => setSceneId(refs[idx + 1].scene.id)} aria-label="次のシーン" title="次のシーン"><ChevronRight size={18} /></button>
        <button className="icon" onClick={() => { commit(); open({ kind: 'scene', draft: structuredClone(cur.scene), workId: cur.work.id, unitId: cur.unit.id }) }} aria-label="シーンの設定" title="シーンの設定（出来事・条件など）"><Settings2 size={16} /></button>
      </div>

      <div className="se-paper">
        <div className="se-context">
          <span className={`fmt fmt-${cur.work.format}`}>{L.name}</span>
          <span className="muted">{cur.work.title} / {cur.unit.title}</span>
          {ev && <span className="when">{fmtRange(ev.start, ev.end)}</span>}
        </div>
        <input
          ref={titleRef}
          className="se-title"
          value={cur.scene.title}
          placeholder={`${L.scene}のタイトル`}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              area.current?.focus()
            }
          }}
          aria-label="シーンのタイトル"
        />
        {appearing.length > 0 && (
          <div className="se-chips">
            {appearing.map((id) => {
              const e = world.entities.find((x) => x.id === id)
              if (!e) return null
              return (
                <button key={id} className={`chip-link ${inBody.includes(id) ? '' : 'planned'}`} style={{ '--c': typeColor(world, id) } as CSSProperties} onClick={() => showEntity(id)} title={inBody.includes(id) ? '本文に登場' : 'シーンの設定で登場（本文にはまだ出ていない）'}>
                  {e.name}
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className={`se-body ${pref.vertical ? 'vertical' : ''}`} style={{ fontSize: pref.size }}>
        {pref.preview ? (
          <div className="se-preview">
            {text ? text.split('\n').map((line, i) => <p key={i}>{line ? renderLine(line, matcher, world, showEntity) : ' '}</p>) : <p className="muted">まだ本文がありません。</p>}
          </div>
        ) : (
          <div className="se-write">
            <div className="se-backdrop" ref={back} aria-hidden="true">
              <Backdrop text={text} mentions={mentions} w={world} />
            </div>
            <textarea
              ref={area}
              value={text}
              onChange={(e) => { onChange(e.target.value); trackSel() }}
              onSelect={trackSel}
              onScroll={syncScroll}
              onBlur={commit}
              onClick={(e) => {
                if (!(e.ctrlKey || e.metaKey)) return
                const i = e.currentTarget.selectionStart
                const m = mentions.find((x) => x.start <= i && i <= x.end)
                if (m) showEntity(m.entityId)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault()
                  addNextScene()
                }
              }}
              placeholder={'ここに本文を書きます。\n\n世界観に登録したキャラや場所の名前は、自動でリンクになります。\nルビは ｜漢字《かんじ》 と書きます。\nCtrl+Enter で次のシーンへ。'}
              spellCheck={false}
              aria-label="本文"
            />
          </div>
        )}
      </div>

      {(caretEntity || canRegister) && (
        <div className="se-peek">
          {caretEntity ? (
            <>
              {caretEntity.media?.find((m) => m.kind === 'image') && <img className="peek-thumb" src={caretEntity.media.find((m) => m.kind === 'image')!.url} alt="" />}
              <span className="badge" style={{ color: typeColor(world, caretEntity.id), borderColor: typeColor(world, caretEntity.id) }}>{world.types.find((t) => t.id === caretEntity.typeId)?.name}</span>
              <strong>{caretEntity.name}</strong>
              <span className="muted grow ellipsis">{caretEntity.summary}</span>
              <button className="small" onClick={() => showEntity(caretEntity.id)}>詳細</button>
            </>
          ) : (
            <>
              <span className="grow">「{selected.trim()}」を世界観に登録すると、本文の中でリンクになります</span>
              <button className="small" onClick={() => { const d = blankEntity(charType?.id ?? ''); d.name = selected.trim(); open({ kind: 'entity', draft: d }) }}><UserPlus size={14} /> 登録</button>
            </>
          )}
        </div>
      )}

      <div className="se-foot muted small">
        <div className="seg">
          <button className={!pref.preview ? 'on' : ''} onClick={() => setPref({ ...pref, preview: false })} title="書く"><PenLine size={13} /></button>
          <button className={pref.preview ? 'on' : ''} onClick={() => { commit(); setPref({ ...pref, preview: true }) }} title="読む（ルビとリンクを表示）"><Eye size={13} /></button>
        </div>
        <label className="inline"><input type="checkbox" checked={pref.vertical} onChange={(e) => setPref({ ...pref, vertical: e.target.checked })} /> 縦書き</label>
        <button className="small" onClick={() => setPref({ ...pref, size: Math.max(12, pref.size - 1) })} aria-label="文字を小さく">A−</button>
        <button className="small" onClick={() => setPref({ ...pref, size: Math.min(28, pref.size + 1) })} aria-label="文字を大きく">A＋</button>
        {!pref.preview && <button className="small" onClick={insertRuby} title="選んだ文字にルビを付ける">ルビ</button>}
        <span className="spacer" />
        <span title="このシーン / 作品全体">{chars.toLocaleString()} / {workChars.toLocaleString()} 字</span>
        <span>{pending.current ? '入力中…' : '保存済み'}</span>
        <button className="small" onClick={addNextScene} title="このシーンの後ろに新しいシーンを作る（Ctrl+Enter）"><Plus size={13} /> 次のシーン</button>
      </div>
    </aside>
  )
}
