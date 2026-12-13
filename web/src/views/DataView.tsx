import { useRef } from 'react'
import { Download, FileText, Plus, Upload } from 'lucide-react'
import { useStore } from '../store'
import { emptyWorld, sampleWorld } from '../sample'
import { flatScenes, sceneDuration, sortEvents } from '../analysis'
import { fmtRange } from '../date'
import type { AppData, World } from '../types'
import { CUT_FIELDS, FORMAT_LABEL, FS_ROLE_LABEL, newId } from '../types'

const download = (name: string, text: string, type: string) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

const stamp = () => new Date().toISOString().slice(0, 10)

export const toMarkdown = (w: World) => {
  const name = (id?: string) => w.entities.find((e) => e.id === id)?.name ?? ''
  const L: string[] = [`# ${w.name}`, '']
  if (w.note) L.push(w.note, '')
  L.push('## 世界観', '')
  for (const t of w.types) {
    const es = w.entities.filter((e) => e.typeId === t.id)
    if (!es.length) continue
    L.push(`### ${t.name}`, '')
    for (const e of es) {
      L.push(`- **${e.name}**${e.summary ? `：${e.summary}` : ''}${e.start || e.end ? `（${fmtRange(e.start ?? { y: 0 }, e.end)}）` : ''}`)
      for (const f of e.fields) if (f.key) L.push(`  - ${f.key}：${f.value}`)
    }
    L.push('')
  }
  if (w.relationships.length) {
    L.push('### 関係', '')
    for (const r of w.relationships) L.push(`- ${name(r.fromId)} → ${name(r.toId)}：${r.label}`)
    L.push('')
  }
  L.push('## 年表', '', '| いつ | 出来事 | 場所 | 関わるもの |', '|---|---|---|---|')
  for (const e of sortEvents(w.events)) L.push(`| ${fmtRange(e.start, e.end)} | ${e.title} | ${name(e.placeId)} | ${e.entityIds.map(name).join('、')} |`)
  L.push('')
  for (const work of w.works) {
    L.push(`## 作品：${work.title}（${FORMAT_LABEL[work.format].name}）`, '')
    if (work.note) L.push(work.note, '')
    for (const u of work.units) {
      L.push(`### ${u.title}`, '')
      for (const s of u.scenes) {
        const extra = [s.durationSec !== undefined || s.cuts?.length ? `${sceneDuration(s)}秒` : '', s.condition ? `条件：${s.condition}` : ''].filter(Boolean).join('、')
        L.push(`- **${s.title}**${extra ? `（${extra}）` : ''}${s.summary ? `：${s.summary}` : ''}`)
        if (s.cuts?.length) {
          L.push('', `  | 秒 | ${CUT_FIELDS.map((f) => f.label).join(' | ')} |`, `  |---|${CUT_FIELDS.map(() => '---').join('|')}|`)
          for (const c of s.cuts) L.push(`  | ${c.durationSec ?? ''} | ${CUT_FIELDS.map((f) => c[f.key].replace(/\n/g, ' ').replace(/\|/g, '｜')).join(' | ')} |`)
          L.push('')
        }
        if (s.body?.trim()) L.push('', ...s.body.split('\n').map((l) => `  > ${l}`), '')
      }
      L.push('')
    }
    const fs = w.foreshadows.filter((f) => f.workId === work.id)
    if (fs.length) {
      const sc = flatScenes(work)
      L.push('### 伏線', '')
      for (const f of fs) L.push(`- ${f.title}：${f.links.map((l) => `${FS_ROLE_LABEL[l.role]}「${sc.find((r) => r.scene.id === l.sceneId)?.scene.title}」`).join(' → ')}`)
      L.push('')
    }
  }
  return L.join('\n')
}

/** 本文だけをつなげた原稿（作品 → 話・章 → シーンの見出しつき） */
export const toManuscript = (w: World) => {
  const L: string[] = []
  for (const work of w.works) {
    const scenes = flatScenes(work).filter((r) => r.scene.body?.trim())
    if (!scenes.length) continue
    L.push(`■ ${work.title}`, '')
    let unit = ''
    for (const r of scenes) {
      if (r.unit.id !== unit) {
        unit = r.unit.id
        L.push(`◆ ${r.unit.title}`, '')
      }
      L.push(`◇ ${r.scene.title}`, '', r.scene.body!.trimEnd(), '')
    }
    L.push('')
  }
  return L.join('\n')
}

export function DataView() {
  const { data, world, update, setData, saved } = useStore()
  const file = useRef<HTMLInputElement>(null)

  const importJson = async (f: File) => {
    try {
      const parsed = JSON.parse(await f.text())
      if (parsed?.version === 1 && Array.isArray(parsed.worlds)) {
        if (!confirm('今のデータをすべて置き換えます。よろしいですか？')) return
        setData(() => parsed as AppData)
      } else if (parsed?.entities && parsed?.events) {
        const w = { ...(parsed as World), id: newId() }
        setData((d) => ({ ...d, worlds: [...d.worlds, w], currentWorldId: w.id }))
      } else alert('このアプリのデータではないようです。')
    } catch {
      alert('JSONとして読めませんでした。')
    }
  }

  return (
    <div className="view narrow">
      <h3>この世界</h3>
      <label className="row"><span className="row-label">名前</span><span className="row-input"><input value={world.name} onChange={(e) => update((w) => { w.name = e.target.value })} /></span></label>
      <label className="row"><span className="row-label">メモ</span><span className="row-input"><textarea rows={3} value={world.note} onChange={(e) => update((w) => { w.note = e.target.value })} /></span></label>
      <div className="btns">
        <button onClick={() => download(`${world.name}_${stamp()}.md`, toMarkdown(world), 'text/markdown')}><FileText size={14} /> Markdown で書き出す</button>
        <button onClick={() => download(`${world.name}_本文_${stamp()}.txt`, toManuscript(world), 'text/plain')}><FileText size={14} /> 本文をテキストで書き出す</button>
        <button onClick={() => download(`${world.name}_${stamp()}.json`, JSON.stringify(world, null, 2), 'application/json')}><Download size={14} /> この世界を JSON で書き出す</button>
        <button className="danger" disabled={data.worlds.length <= 1} title={data.worlds.length <= 1 ? '世界が1つしかないので削除できません' : ''} onClick={() => {
          if (!confirm(`「${world.name}」を削除しますか？ 元に戻せません。`)) return
          setData((d) => { const worlds = d.worlds.filter((w) => w.id !== world.id); return { ...d, worlds, currentWorldId: worlds[0]?.id } })
        }}>この世界を削除</button>
      </div>

      <h3>世界の追加</h3>
      <div className="btns">
        <button onClick={() => { const w = emptyWorld('新しい世界'); setData((d) => ({ ...d, worlds: [...d.worlds, w], currentWorldId: w.id })) }}><Plus size={14} /> 空の世界を作る</button>
        <button onClick={() => { const w = sampleWorld(); setData((d) => ({ ...d, worlds: [...d.worlds, w], currentWorldId: w.id })) }}><Plus size={14} /> サンプルの世界を追加</button>
      </div>

      <h3>バックアップ</h3>
      <p className="muted small">データはこのブラウザの中（IndexedDB）に自動で保存されます（{saved === 'saved' ? '保存済み' : '保存中…'}）。ブラウザのデータを消すと失われるので、ときどき書き出してください。</p>
      <div className="btns">
        <button onClick={() => download(`plot-app-backup_${stamp()}.json`, JSON.stringify(data, null, 2), 'application/json')}><Download size={14} /> すべての世界を書き出す</button>
        <button onClick={() => file.current?.click()}><Upload size={14} /> JSON を読み込む</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = '' }} />
      </div>
      <p className="muted small">「すべての世界」のバックアップを読み込むと全体を置き換え、1つの世界の JSON を読み込むと世界として追加します。</p>
    </div>
  )
}
