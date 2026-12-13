import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { ID } from './types'
import { useStore } from './store'

/** 本文エディタで開いているシーン（世界ごとに覚えておく） */
const Ctx = createContext<{ sceneId?: ID; setSceneId: (id: ID) => void } | null>(null)

const key = (worldId: ID) => `plot-app:writing:${worldId}`

export function WritingProvider({ children }: { children: ReactNode }) {
  const { world } = useStore()
  const [sceneId, setState] = useState<ID | undefined>(() => localStorage.getItem(key(world.id)) ?? undefined)

  useEffect(() => {
    setState(localStorage.getItem(key(world.id)) ?? undefined)
  }, [world.id])

  const setSceneId = (id: ID) => {
    localStorage.setItem(key(world.id), id)
    setState(id)
  }

  return <Ctx.Provider value={{ sceneId, setSceneId }}>{children}</Ctx.Provider>
}

export function useWriting() {
  const c = useContext(Ctx)
  if (!c) throw new Error('WritingProvider がありません')
  return c
}

/** 文字数（空白と改行を除く。ルビ記法の読みがなは数えない） */
export const countChars = (s: string) =>
  s
    .replace(/[|｜]([^《|｜\n]+)《[^》\n]*》/g, '$1')
    .replace(/([\p{Script=Han}々〆ヶ]+)《[^》\n]*》/gu, '$1')
    .replace(/\s/g, '').length
