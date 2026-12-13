import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { get, set } from 'idb-keyval'
import type { AppData, World } from './types'
import { emptyWorld, sampleWorld } from './sample'

const KEY = 'plot-app-data'

interface Store {
  data: AppData
  world: World
  /** 今の世界を書き換える（fn の中で world を直接変更してよい） */
  update: (fn: (w: World) => void) => void
  setData: (fn: (d: AppData) => AppData) => void
  saved: 'saving' | 'saved'
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setDataState] = useState<AppData | null>(null)
  const [saved, setSaved] = useState<'saving' | 'saved'>('saved')
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    get<AppData>(KEY).then((d) => {
      if (d && d.worlds?.length) setDataState(d)
      else {
        const w = sampleWorld()
        setDataState({ version: 1, worlds: [w], currentWorldId: w.id })
      }
    })
  }, [])

  // 自動保存（少し待ってから IndexedDB に書く）
  useEffect(() => {
    if (!data) return
    setSaved('saving')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      set(KEY, data).then(() => setSaved('saved'))
    }, 400)
  }, [data])

  const setData = useCallback((fn: (d: AppData) => AppData) => {
    setDataState((d) => (d ? fn(d) : d))
  }, [])

  const update = useCallback((fn: (w: World) => void) => {
    setDataState((d) => {
      if (!d) return d
      const idx = Math.max(0, d.worlds.findIndex((w) => w.id === d.currentWorldId))
      const w = structuredClone(d.worlds[idx])
      fn(w)
      w.updatedAt = Date.now()
      const worlds = d.worlds.slice()
      worlds[idx] = w
      return { ...d, worlds }
    })
  }, [])

  if (!data) return <div className="loading">読み込み中…</div>

  let world = data.worlds.find((w) => w.id === data.currentWorldId) ?? data.worlds[0]
  if (!world) world = emptyWorld('新しい世界')

  return <Ctx.Provider value={{ data, world, update, setData, saved }}>{children}</Ctx.Provider>
}

export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider がありません')
  return s
}
