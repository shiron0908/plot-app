import type { EntityType, Scene, World } from './types'
import { newId } from './types'

export const defaultTypes = (): EntityType[] => [
  { id: 't-char', name: 'キャラ', kind: 'character', color: '#c2410c' },
  { id: 't-place', name: '場所', kind: 'place', color: '#0f766e' },
  { id: 't-org', name: '組織', kind: 'other', color: '#6d28d9' },
  { id: 't-item', name: 'アイテム', kind: 'other', color: '#b45309' },
  { id: 't-term', name: '用語', kind: 'other', color: '#475569' },
  { id: 't-lore', name: '設定', kind: 'other', color: '#0369a1' },
]

export const emptyWorld = (name: string): World => ({
  id: newId(),
  name,
  note: '',
  types: defaultTypes(),
  entities: [],
  events: [],
  relationships: [],
  works: [],
  foreshadows: [],
  infos: [],
  knowledge: [],
  ideas: [],
  updatedAt: Date.now(),
})

const scene = (id: string, title: string, p: Partial<Scene> = {}): Scene => ({
  id,
  title,
  summary: '',
  eventIds: [],
  entityIds: [],
  tags: [],
  next: [],
  condition: '',
  flags: '',
  ...p,
})

/** 機能を一通り試せるサンプルの世界（矛盾もわざと入れてある） */
export const sampleWorld = (): World => ({
  ...emptyWorld('サンプル：灰の王国'),
  note: '機能を試すためのサンプルです。矛盾チェックで引っかかるデータもわざと入れています。',
  entities: [
    { id: 'c1', typeId: 't-char', name: 'リオ', summary: '主人公。霧の村の猟師', fields: [{ key: '年齢', value: '22（王暦312年）' }], tags: ['主要'], start: { y: 290 } },
    { id: 'c2', typeId: 't-char', name: 'セラ', summary: '元王国騎士。リオの相棒になる', fields: [], tags: ['主要'], start: { y: 288 } },
    { id: 'c3', typeId: 't-char', name: 'ガラン王', aliases: ['陛下'], summary: '灰の王国の最後の王', fields: [], tags: [], start: { y: 250 }, end: { y: 312, m: 3, d: 10 } },
    { id: 'c4', typeId: 't-char', name: 'カイ', summary: 'リオの兄。7年前に失踪', fields: [], tags: ['主要'], start: { y: 285 } },
    { id: 'c5', typeId: 't-char', name: 'ヴェル', aliases: ['宰相'], summary: '王国の宰相。黒幕', fields: [], tags: ['敵'], start: { y: 260 } },
    { id: 'p1', typeId: 't-place', name: '王都アステル', aliases: ['王都'], summary: '灰の王国の都', fields: [], tags: [], start: { y: 0 } },
    { id: 'p2', typeId: 't-place', name: '北の砦', summary: '国境の砦', fields: [], tags: [] },
    { id: 'p3', typeId: 't-place', name: '霧の村', summary: 'リオの故郷', fields: [], tags: [] },
    { id: 'o1', typeId: 't-org', name: '王国騎士団', summary: '王都陥落で壊滅', fields: [], tags: [], start: { y: 102 }, end: { y: 312, m: 3, d: 10 } },
    { id: 'i1', typeId: 't-item', name: '灰の剣', summary: '王家に伝わる剣', fields: [{ key: '能力', value: '禁術を斬る' }], tags: [] },
    { id: 'w1', typeId: 't-term', name: '王暦', summary: '建国の年を0年とする暦', fields: [], tags: [] },
    { id: 'l1', typeId: 't-lore', name: '禁術', summary: '命と引き換えに灰を操る古い魔法。王国では使うことが禁じられている', fields: [{ key: '代償', value: '使うほど体が灰になっていく' }], tags: [] },
  ],
  events: [
    { id: 'e1', title: '灰の王国の建国', summary: '', start: { y: 0 }, placeId: 'p1', entityIds: [], tags: ['歴史'] },
    { id: 'e2', title: '王国騎士団の創設', summary: '', start: { y: 102 }, placeId: 'p1', entityIds: ['o1'], tags: ['歴史'] },
    { id: 'e3', title: 'カイの失踪', summary: '霧の夜、カイが村から消える', start: { y: 305, m: 4, d: 1 }, placeId: 'p3', entityIds: ['c4', 'c1'], tags: [] },
    { id: 'e4', title: 'ヴェルが禁術を手に入れる', summary: '', start: { y: 310 }, entityIds: ['c5'], tags: ['秘密'] },
    { id: 'e5', title: '王都陥落', summary: '禁術で王都が灰に包まれる。ガラン王が死亡', start: { y: 312, m: 3, d: 10 }, placeId: 'p1', entityIds: ['c3', 'c5', 'c2', 'o1'], tags: ['重要'] },
    { id: 'e6', title: 'リオとセラの出会い', summary: '逃げてきたセラをリオが助ける', start: { y: 312, m: 3, d: 20 }, placeId: 'p3', entityIds: ['c1', 'c2'], tags: [] },
    { id: 'e7', title: '北の砦の戦い', summary: '', start: { y: 313, m: 6, d: 1 }, end: { y: 313, m: 6, d: 5 }, placeId: 'p2', entityIds: ['c1', 'c2', 'c4'], tags: ['重要'] },
    { id: 'e8', title: 'ガラン王の演説', summary: '（矛盾の例：王はすでに死んでいる）', start: { y: 313, m: 1, d: 1 }, placeId: 'p1', entityIds: ['c3'], tags: [] },
    { id: 'e9', title: 'カイが王都に現れる', summary: '（矛盾の例：同じ日に北の砦にもいる）', start: { y: 313, m: 6, d: 3 }, placeId: 'p1', entityIds: ['c4'], tags: [] },
  ],
  relationships: [
    { id: 'r1', fromId: 'c1', toId: 'c2', label: '反発', start: { y: 312, m: 3, d: 20 }, end: { y: 312, m: 12 }, note: '' },
    { id: 'r2', fromId: 'c1', toId: 'c2', label: '相棒', start: { y: 313 }, note: '' },
    { id: 'r3', fromId: 'c4', toId: 'c1', label: '兄', start: { y: 290 }, note: '' },
    { id: 'r4', fromId: 'c5', toId: 'c3', label: '仕える', start: { y: 280 }, end: { y: 312, m: 3, d: 10 }, note: '' },
    { id: 'r5', fromId: 'c5', toId: 'c4', label: '協力者（秘密）', start: { y: 310 }, note: '' },
    { id: 'r6', fromId: 'c2', toId: 'c3', label: '忠誠', start: { y: 306 }, end: { y: 312, m: 3, d: 10 }, note: '' },
  ],
  works: [
    {
      id: 'wk1',
      title: '灰の剣（ゲーム本編）',
      format: 'game',
      note: '',
      units: [
        {
          id: 'u1',
          title: '共通ルート',
          scenes: [
            scene('s1', '霧の村の出会い', { eventIds: ['e6'], entityIds: ['c1', 'c2'], next: ['s2'], flags: 'met_sera' }),
            scene('s2', '陥落の回想', { eventIds: ['e5'], next: ['s3'], summary: 'セラが王都陥落を語る' }),
            scene('s3', '北の砦の戦い', { eventIds: ['e7'], next: ['s4', 's5'] }),
          ],
        },
        { id: 'u2', title: 'セラルート', scenes: [scene('s4', 'セラの秘密', { entityIds: ['c2'], condition: 'セラの好感度 ≥ 3' })] },
        { id: 'u3', title: 'カイルート', scenes: [scene('s5', '兄との再会', { eventIds: ['e9'], entityIds: ['c1', 'c4'], condition: 'met_sera' })] },
      ],
    },
    {
      id: 'wk2',
      title: '灰の王国 断章（短編動画）',
      format: 'video',
      note: '1本60秒のショート動画シリーズ',
      targetSec: 60,
      units: [
        {
          id: 'u4',
          title: '#1 王の最期',
          scenes: [
            scene('v1', '燃える王都（フック）', {
              eventIds: ['e5'],
              durationSec: 8,
              cuts: [
                { id: 'cut1', durationSec: 3, shot: '空撮・引き', visual: '灰に包まれる王都', dialogue: '', telop: '王暦312年 王都アステル', sound: '低い鐘の音', note: '' },
                { id: 'cut2', durationSec: 5, shot: '寄り', visual: '崩れる城門、逃げる人々', dialogue: 'N「その日、王国は終わった」', telop: '', sound: '崩落音', note: '最初の3秒で状況が分かるように' },
              ],
            }),
            scene('v2', '王とヴェルの対面', {
              eventIds: ['e5'],
              entityIds: ['c3', 'c5'],
              durationSec: 35,
              cuts: [
                { id: 'cut3', durationSec: 10, shot: 'ロング', visual: '玉座の間。王の前にヴェル', dialogue: 'ガラン王「なぜだ、ヴェル」', telop: '', sound: 'BGM：静かな弦', note: '' },
                { id: 'cut4', durationSec: 15, shot: '切り返し', visual: 'ヴェルの手に禁術の書', dialogue: 'ヴェル「この国は、もう灰でしかない」', telop: '', sound: '', note: '' },
                { id: 'cut5', durationSec: 10, shot: '寄り', visual: '王の目に映る黒い炎', dialogue: '', telop: '', sound: '炎の音', note: '' },
              ],
            }),
            scene('v3', '灰が降る（引き）', { eventIds: ['e5'], durationSec: 12 }),
          ],
        },
        {
          id: 'u5',
          title: '#2 宰相の影',
          scenes: [scene('v4', '禁術の書', { eventIds: ['e4'], entityIds: ['c5'], durationSec: 40 }), scene('v5', '誰かの足音', { durationSec: 25 })],
        },
      ],
    },
  ],
  foreshadows: [
    { id: 'f1', workId: 'wk1', title: '灰の剣の刻印', note: '', links: [{ sceneId: 's1', role: 'plant' }, { sceneId: 's3', role: 'hint' }] },
    { id: 'f2', workId: 'wk1', title: '兄の腕時計', note: '', links: [{ sceneId: 's2', role: 'plant' }, { sceneId: 's5', role: 'payoff' }] },
    { id: 'f3', workId: 'wk2', title: '誰かの足音', note: '', links: [{ sceneId: 'v5', role: 'plant' }] },
  ],
  infos: [
    { id: 'n1', title: 'ヴェルが黒幕', detail: '王都陥落はヴェルの禁術による', eventId: 'e4' },
    { id: 'n2', title: 'カイは生きている', detail: '', eventId: 'e3' },
  ],
  knowledge: [
    { id: 'k1', infoId: 'n1', knower: { kind: 'entity', entityId: 'c2' }, eventId: 'e5', note: '陥落の場にいた' },
    { id: 'k2', infoId: 'n1', knower: { kind: 'audience', workId: 'wk1' }, sceneId: 's4', note: '' },
    { id: 'k3', infoId: 'n1', knower: { kind: 'audience', workId: 'wk2' }, sceneId: 'v4', note: '' },
    { id: 'k4', infoId: 'n2', knower: { kind: 'entity', entityId: 'c1' }, eventId: 'e9', note: '' },
    { id: 'k5', infoId: 'n2', knower: { kind: 'audience', workId: 'wk1' }, sceneId: 's5', note: '' },
    { id: 'k6', infoId: 'n1', knower: { kind: 'entity', entityId: 'c4' }, eventId: 'e2', note: '（矛盾の例：起きる前に知っている）' },
  ],
  ideas: [
    { id: 'idea1', text: '灰の剣は実は禁術そのものから作られている？', tags: ['設定'], createdAt: Date.now() },
    { id: 'idea2', text: '動画#3：騎士団最後の夜（セラ視点）', tags: ['動画'], createdAt: Date.now() },
  ],
})
