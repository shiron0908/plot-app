import { useRef, useState } from 'react'
import type { ClipboardEvent, DragEvent } from 'react'
import { ExternalLink, ImagePlus, Trash2, X } from 'lucide-react'
import type { Media } from './types'
import { newId } from './types'

/** YouTube のURLから動画IDを取り出す（watch / youtu.be / shorts / embed / live） */
export const youtubeId = (url: string) => {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\.|^m\./, '')
    if (host === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null
    if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      if (u.searchParams.get('v')) return u.searchParams.get('v')
      const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([\w-]+)/)
      if (m) return m[2]
    }
  } catch {
    // URL でなければ何もしない
  }
  return null
}

const isImageUrl = (url: string) => /^data:image\//.test(url) || /\.(png|jpe?g|gif|webp|avif|svg)(\?.*)?$/i.test(url)

/** URLの種類を見分ける */
export const mediaFromUrl = (raw: string): Media | null => {
  const url = raw.trim()
  if (!/^https?:\/\//i.test(url)) return null
  if (youtubeId(url)) return { id: newId(), kind: 'youtube', url, caption: '' }
  return { id: newId(), kind: isImageUrl(url) ? 'image' : 'link', url, caption: '' }
}

/** 取り込んだ画像を縮小して data URL にする（保存容量を抑えるため長辺 1280px まで） */
const fileToDataUrl = (file: File, max = 1280) =>
  new Promise<string>((resolve, reject) => {
    const img = new Image()
    const src = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(src)
      if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
        // アニメーションやベクター画像はそのまま
        const r = new FileReader()
        r.onload = () => resolve(String(r.result))
        r.onerror = reject
        r.readAsDataURL(file)
        return
      }
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k)
      c.height = Math.round(img.height * k)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      resolve(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85))
    }
    img.onerror = () => {
      URL.revokeObjectURL(src)
      reject(new Error('画像を読み込めません'))
    }
    img.src = src
  })

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** 1つの資料の表示 */
export function MediaView({ m, onZoom }: { m: Media; onZoom?: (m: Media) => void }) {
  if (m.kind === 'youtube') {
    const id = youtubeId(m.url)
    return (
      <div className="media-yt">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}`}
          title={m.caption || 'YouTube'}
          loading="lazy"
          allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    )
  }
  if (m.kind === 'image') {
    return <img className="media-img" src={m.url} alt={m.caption} loading="lazy" onClick={() => onZoom?.(m)} />
  }
  return (
    <a className="media-link" href={m.url} target="_blank" rel="noreferrer noopener">
      <ExternalLink size={14} />
      <span className="ellipsis">{hostOf(m.url)}</span>
    </a>
  )
}

/** 資料の一覧と追加。URLを貼る・画像をドロップ・画像を貼り付けるだけで追加できる */
export function MediaBoard({ media, onChange }: { media: Media[]; onChange: (m: Media[]) => void }) {
  const [url, setUrl] = useState('')
  const [err, setErr] = useState('')
  const [drag, setDrag] = useState(false)
  const [zoom, setZoom] = useState<Media | null>(null)
  const file = useRef<HTMLInputElement>(null)

  const add = (items: Media[]) => items.length && onChange([...media, ...items])

  const addUrl = (raw: string) => {
    const lines = raw.split(/\s+/).filter(Boolean)
    const items = lines.map(mediaFromUrl).filter((x): x is Media => !!x)
    if (!items.length) {
      setErr('http:// か https:// で始まるURLを入れてください')
      return
    }
    setErr('')
    setUrl('')
    add(items)
  }

  const addFiles = async (files: FileList | File[]) => {
    const imgs = [...files].filter((f) => f.type.startsWith('image/'))
    if (!imgs.length) return
    try {
      const urls = await Promise.all(imgs.map((f) => fileToDataUrl(f)))
      add(urls.map((u, i) => ({ id: newId(), kind: 'image', url: u, caption: imgs[i].name.replace(/\.[^.]+$/, '') })))
      setErr('')
    } catch (e) {
      setErr(String((e as Error).message))
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrag(false)
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files)
    else addUrl(e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'))
  }

  const onPaste = (e: ClipboardEvent) => {
    const files = [...e.clipboardData.files]
    if (files.length) {
      e.preventDefault()
      addFiles(files)
    }
  }

  const set = (id: string, p: Partial<Media>) => onChange(media.map((m) => (m.id === id ? { ...m, ...p } : m)))

  return (
    <div className={`media-board ${drag ? 'drag' : ''}`} onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
      {media.length > 0 && (
        <div className="media-grid">
          {media.map((m) => (
            <figure key={m.id} className={`media-item ${m.kind}`}>
              <MediaView m={m} onZoom={setZoom} />
              <figcaption>
                <input value={m.caption} placeholder="メモ" onChange={(e) => set(m.id, { caption: e.target.value })} aria-label="資料のメモ" />
                <button className="icon" onClick={() => onChange(media.filter((x) => x.id !== m.id))} aria-label="資料を削除" title="削除"><Trash2 size={14} /></button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      <div className="media-add">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onPaste={(e) => {
            onPaste(e)
            const t = e.clipboardData.getData('text')
            if (!e.defaultPrevented && /^https?:\/\//.test(t.trim())) {
              e.preventDefault()
              addUrl(t)
            }
          }}
          onKeyDown={(e) => e.key === 'Enter' && addUrl(url)}
          placeholder="画像・YouTube・参考ページのURLを貼り付け（画像はドロップや貼り付けでも追加）"
          aria-label="資料のURL"
        />
        <button className="small" onClick={() => file.current?.click()}><ImagePlus size={14} /> 画像を選ぶ</button>
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />
      </div>
      {err && <p className="error small">{err}</p>}

      {zoom && (
        <div className="lightbox" onClick={() => setZoom(null)}>
          <button className="icon close" aria-label="閉じる"><X size={20} /></button>
          <img src={zoom.url} alt={zoom.caption} />
          {zoom.caption && <p>{zoom.caption}</p>}
        </div>
      )}
    </div>
  )
}
