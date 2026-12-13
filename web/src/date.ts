import type { WDate } from './types'

/** 日時の範囲の下端（月・日が省略されていればその年・月の最初） */
export const lo = (d: WDate) => d.y * 10000 + (d.m ?? 0) * 100 + (d.d ?? 0)
/** 日時の範囲の上端（月・日が省略されていればその年・月の最後） */
export const hi = (d: WDate) => d.y * 10000 + (d.m ?? 99) * 100 + (d.d ?? 99)

/** 年表に描くための連続値（年単位） */
export const num = (d: WDate) => d.y + ((d.m ?? 1) - 1) / 12 + ((d.d ?? 1) - 1) / 365

export const fmt = (d?: WDate) => {
  if (!d) return '—'
  let s = `${d.y}年`
  if (d.m) s += `${d.m}月`
  if (d.m && d.d) s += `${d.d}日`
  return s
}

export const fmtRange = (start: WDate, end?: WDate) =>
  end && lo(end) !== lo(start) ? `${fmt(start)} 〜 ${fmt(end)}` : fmt(start)

/** 日まで指定されているか（同時刻の判定に使う） */
export const precise = (d: WDate) => d.m !== undefined && d.d !== undefined

export const overlaps = (aStart: WDate, aEnd: WDate | undefined, bStart: WDate, bEnd: WDate | undefined) =>
  lo(aStart) <= hi(bEnd ?? bStart) && lo(bStart) <= hi(aEnd ?? aStart)
