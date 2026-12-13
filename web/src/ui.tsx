import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import type { ID, WDate } from './types'

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="閉じる">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="row">
      <span className="row-label">{label}</span>
      <span className="row-input">
        {children}
        {hint && <small className="hint">{hint}</small>}
      </span>
    </label>
  )
}

const toNum = (s: string) => (s.trim() === '' ? undefined : Number(s))

/** 年・月・日の入力。年を空にすると「未設定」 */
export function DateInput({ value, onChange, required }: { value?: WDate; onChange: (d: WDate | undefined) => void; required?: boolean }) {
  const set = (k: keyof WDate, s: string) => {
    const n = toNum(s)
    if (k === 'y') {
      if (n === undefined || Number.isNaN(n)) return onChange(required ? { ...(value ?? { y: 0 }), y: 0 } : undefined)
      return onChange({ ...(value ?? {}), y: n })
    }
    if (!value) return
    const next = { ...value, [k]: n }
    if (next.m === undefined) delete next.d
    onChange(next)
  }
  return (
    <span className="date-input">
      <input type="number" value={value?.y ?? ''} onChange={(e) => set('y', e.target.value)} placeholder="年" aria-label="年" />
      <span>年</span>
      <input type="number" min={1} max={12} value={value?.m ?? ''} onChange={(e) => set('m', e.target.value)} placeholder="月" aria-label="月" disabled={!value} />
      <span>月</span>
      <input type="number" min={1} max={31} value={value?.d ?? ''} onChange={(e) => set('d', e.target.value)} placeholder="日" aria-label="日" disabled={!value?.m} />
      <span>日</span>
    </span>
  )
}

export interface Option {
  id: ID
  label: string
  group?: string
}

/** 複数選択（チップ＋追加用のセレクト） */
export function MultiPicker({ options, value, onChange, placeholder = '＋ 追加' }: { options: Option[]; value: ID[]; onChange: (v: ID[]) => void; placeholder?: string }) {
  const byId = new Map(options.map((o) => [o.id, o]))
  const rest = options.filter((o) => !value.includes(o.id))
  const groups = [...new Set(rest.map((o) => o.group ?? ''))]
  return (
    <span className="picker">
      {value.map((id) => (
        <span key={id} className="chip">
          {byId.get(id)?.label ?? '（削除済み）'}
          <button type="button" onClick={() => onChange(value.filter((v) => v !== id))} aria-label="外す">
            <X size={12} />
          </button>
        </span>
      ))}
      {rest.length > 0 && (
        <select value="" onChange={(e) => e.target.value && onChange([...value, e.target.value])}>
          <option value="">{placeholder}</option>
          {groups.map((g) =>
            g ? (
              <optgroup key={g} label={g}>
                {rest.filter((o) => o.group === g).map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </optgroup>
            ) : (
              rest.filter((o) => !o.group).map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))
            ),
          )}
        </select>
      )}
    </span>
  )
}

export function Picker({ options, value, onChange, empty = '（なし）' }: { options: Option[]; value?: ID; onChange: (v: ID | undefined) => void; empty?: string }) {
  const groups = [...new Set(options.map((o) => o.group ?? ''))]
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">{empty}</option>
      {groups.map((g) =>
        g ? (
          <optgroup key={g} label={g}>
            {options.filter((o) => o.group === g).map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </optgroup>
        ) : (
          options.filter((o) => !o.group).map((o) => (
            <option key={o.id} value={o.id}>{o.label}</option>
          ))
        ),
      )}
    </select>
  )
}

/** タグ入力（空白か読点で区切る） */
export function TagsInput({ value, onChange, placeholder = '空白で区切る　例：重要 回想' }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState(value.join(' '))
  return (
    <input
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onChange(text.split(/[\s、,]+/).filter(Boolean))}
    />
  )
}

export function Tags({ tags }: { tags: string[] }) {
  if (!tags.length) return null
  return (
    <span className="tags">
      {tags.map((t) => (
        <span key={t} className="tag">#{t}</span>
      ))}
    </span>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}
