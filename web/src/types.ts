export type ID = string

/** 世界の中の日時。月・日は省略できる（省略すると「その年のどこか」） */
export interface WDate {
  y: number
  m?: number
  d?: number
}

export type EntityKind = 'character' | 'place' | 'other'

export interface EntityType {
  id: ID
  name: string
  kind: EntityKind
  color: string
}

export interface Field {
  key: string
  value: string
}

/** 世界観の項目（キャラ・場所・組織・アイテム・用語…） */
export interface Entity {
  id: ID
  typeId: ID
  name: string
  /** 本文の中でこの項目を指す別の呼び方（例：ガラン王 → 王、陛下） */
  aliases?: string[]
  summary: string
  fields: Field[]
  tags: string[]
  /** キャラなら生年、それ以外なら成立・建設など */
  start?: WDate
  /** キャラなら没年、それ以外なら消滅・崩壊など */
  end?: WDate
  /** 参考資料・イメージ画像・動画 */
  media?: Media[]
}

/** 参考資料（画像はURLか、取り込んだ画像をデータとして保存） */
export interface Media {
  id: ID
  kind: 'image' | 'youtube' | 'link'
  /** 画像のURL / data URL、YouTube や参考ページのURL */
  url: string
  caption: string
}

/** 世界で実際に起きた出来事（時系列） */
export interface WEvent {
  id: ID
  title: string
  summary: string
  start: WDate
  end?: WDate
  placeId?: ID
  entityIds: ID[]
  tags: string[]
}

export interface Relationship {
  id: ID
  fromId: ID
  toId: ID
  label: string
  start?: WDate
  end?: WDate
  note: string
}

export type Format = 'game' | 'video' | 'novel'

/** 作品の中で見せる場面（語り順） */
export interface Scene {
  id: ID
  title: string
  summary: string
  eventIds: ID[]
  entityIds: ID[]
  tags: string[]
  /** 小説：視点人物 */
  povId?: ID
  /** 短編動画：尺（秒）。カットがあればカットの合計を使う */
  durationSec?: number
  /** 短編動画：カット表 */
  cuts?: Cut[]
  /** 本文（小説の本文、ゲームのシナリオ、動画の台本など） */
  body?: string
  /** ゲーム：分岐先 */
  next: ID[]
  /** ゲーム：発生条件 */
  condition: string
  /** ゲーム：このシーンで立つフラグ */
  flags: string
}

/** 短編動画のカット（1行） */
export interface Cut {
  id: ID
  durationSec?: number
  /** ショット：サイズ・アングル・カメラの動き */
  shot: string
  /** 映像：画面に映るもの・動き */
  visual: string
  /** セリフ・ナレーション */
  dialogue: string
  /** テロップ・字幕 */
  telop: string
  /** 音：BGM・効果音 */
  sound: string
  note: string
}

export const CUT_FIELDS: { key: 'shot' | 'visual' | 'dialogue' | 'telop' | 'sound' | 'note'; label: string; placeholder: string }[] = [
  { key: 'shot', label: 'ショット', placeholder: '寄り / 引き / パン' },
  { key: 'visual', label: '映像', placeholder: '画面に映るもの' },
  { key: 'dialogue', label: 'セリフ・ナレーション', placeholder: '' },
  { key: 'telop', label: 'テロップ', placeholder: '' },
  { key: 'sound', label: '音', placeholder: 'BGM・効果音' },
  { key: 'note', label: 'メモ', placeholder: '' },
]

export const blankCut = (): Cut => ({ id: crypto.randomUUID(), shot: '', visual: '', dialogue: '', telop: '', sound: '', note: '' })

export interface Unit {
  id: ID
  title: string
  scenes: Scene[]
}

export interface Work {
  id: ID
  title: string
  format: Format
  note: string
  /** 短編動画：1本あたりの目標尺（秒） */
  targetSec?: number
  units: Unit[]
}

export type FsRole = 'plant' | 'hint' | 'payoff'

export interface Foreshadow {
  id: ID
  workId: ID
  title: string
  note: string
  links: { sceneId: ID; role: FsRole }[]
}

/** 情報開示表の「情報」（秘密・真相など） */
export interface InfoItem {
  id: ID
  title: string
  detail: string
  /** その情報の元になる出来事（これより前に知るのはおかしい） */
  eventId?: ID
}

export type Knower = { kind: 'entity'; entityId: ID } | { kind: 'audience'; workId: ID }

/** 誰がいつその情報を知るか */
export interface Knowledge {
  id: ID
  infoId: ID
  knower: Knower
  /** キャラが知る時点（世界の出来事） */
  eventId?: ID
  /** プレイヤー・視聴者・キャラが知る場面 */
  sceneId?: ID
  note: string
}

export interface Idea {
  id: ID
  text: string
  tags: string[]
  createdAt: number
}

export interface World {
  id: ID
  name: string
  note: string
  types: EntityType[]
  entities: Entity[]
  events: WEvent[]
  relationships: Relationship[]
  works: Work[]
  foreshadows: Foreshadow[]
  infos: InfoItem[]
  knowledge: Knowledge[]
  ideas: Idea[]
  updatedAt: number
}

export interface AppData {
  version: 1
  worlds: World[]
  currentWorldId?: ID
  /** 済ませたデータの移行（同じ移行を2回しないため） */
  migrations?: string[]
}

export const FORMAT_LABEL: Record<Format, { name: string; unit: string; scene: string }> = {
  game: { name: 'ゲーム', unit: 'ルート / 章', scene: 'イベント' },
  video: { name: '短編動画', unit: '話（1本）', scene: 'カット / 場面' },
  novel: { name: '小説', unit: '章', scene: 'シーン' },
}

export const FS_ROLE_LABEL: Record<FsRole, string> = {
  plant: '仕込み',
  hint: '匂わせ',
  payoff: '回収',
}

export const newId = () => crypto.randomUUID()
