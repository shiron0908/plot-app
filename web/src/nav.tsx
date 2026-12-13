import { createContext, useContext } from 'react'
import type { Entity, ID } from './types'

/** 画面の移動（詳細を開く・集中モード） */
export interface Nav {
  /** 左側に項目の詳細を表示する */
  showEntity: (id: ID) => void
  /** 項目を作って、すぐ詳細（編集できる画面）を開く */
  createEntity: (e: Entity) => void
  focus: boolean
  setFocus: (v: boolean) => void
}

export const NavContext = createContext<Nav | null>(null)

export function useNav() {
  const c = useContext(NavContext)
  if (!c) throw new Error('NavContext がありません')
  return c
}
