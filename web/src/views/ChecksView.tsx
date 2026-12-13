import { useMemo, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { useStore } from '../store'
import { useEditor } from '../editors'
import { checkWorld } from '../analysis'
import type { IssueLevel } from '../analysis'

const LEVEL: Record<IssueLevel, { label: string; icon: typeof AlertCircle }> = {
  error: { label: '矛盾', icon: AlertCircle },
  warn: { label: '注意', icon: AlertTriangle },
  info: { label: 'お知らせ', icon: Info },
}

export function ChecksView() {
  const { world } = useStore()
  const { openRef } = useEditor()
  const issues = useMemo(() => checkWorld(world), [world])
  const [filter, setFilter] = useState<IssueLevel | 'all'>('all')
  const list = issues.filter((i) => filter === 'all' || i.level === filter)
  const count = (l: IssueLevel) => issues.filter((i) => i.level === l).length

  return (
    <div className="view">
      <div className="toolbar">
        <div className="seg">
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>すべて {issues.length}</button>
          {(Object.keys(LEVEL) as IssueLevel[]).map((l) => (
            <button key={l} className={filter === l ? 'on' : ''} onClick={() => setFilter(l)}>{LEVEL[l].label} {count(l)}</button>
          ))}
        </div>
      </div>
      <p className="muted small">
        確認していること：死亡・消滅の後や誕生・成立の前の登場／同じ時期に別の場所にいる（日まで指定した出来事どうし）／関係の期間／情報を知った時点。
      </p>
      {list.length === 0 ? (
        <div className="empty"><CheckCircle2 size={20} /> 見つかった問題はありません。</div>
      ) : (
        <ul className="issues">
          {list.map((i, n) => {
            const Icon = LEVEL[i.level].icon
            return (
              <li key={n} className={`issue ${i.level}`}>
                <Icon size={16} />
                <span className="grow">{i.message}</span>
                <span className="issue-links">
                  {i.refs.slice(0, 4).map((r, k) => (
                    <button key={k} className="small" onClick={() => openRef(r)}>
                      {{ entity: '項目', event: '出来事', scene: 'シーン', relationship: '関係', knowledge: '情報開示' }[r.kind]}を開く
                    </button>
                  ))}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
