import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import Anthropic from '@anthropic-ai/sdk'
import { Check, KeyRound, RotateCcw, Send, Sparkles, Square, Trash2, X } from 'lucide-react'
import { useStore } from '../store'
import type { World } from '../types'
import { TOOLS, runTool, worldDigest } from './tools'
import { useWriting } from '../writing'
import { findScene } from '../analysis'
import type { Change } from './tools'

const MODEL = 'claude-haiku-5-5'
const KEY = 'plot-app:anthropic-key'
const AUTO = 'plot-app:ai-auto-apply'

const SYSTEM = `あなたはゲーム・短編動画・小説のプロットを書く人の相棒です。ユーザーが作っている世界観、年表、作品とシーンの本文を読み、相談に乗り、必要ならデータを直します。

- 日本語で、短く具体的に答える。
- 世界の要約はこの下にある。詳しく知りたいときは get_entity / get_scene / search_text を使う。矛盾を探すときは run_checks と snapshot_at も使い、アプリのチェックで拾えない矛盾（設定と本文の食い違い、年齢や時系列のずれ、関係の向きや期間の不自然さ）も自分で探す。
- 変更は update_entity / create_entity / set_relationship / delete_relationship / set_event / update_scene で提案する。提案はユーザーが承認したときだけ反映される。却下されたら理由を聞くか別の案を出す。
- 頼まれていない大きな変更（本文の書き換えなど）は、提案する前に文章で確認する。
- id は要約や道具の結果に出てくるものだけを使う。日時は世界の中の暦（年・月・日）。`

/** 画面に出す1件 */
type Item =
  | { kind: 'user'; text: string }
  | { kind: 'assistant'; id: string; text: string }
  | { kind: 'tool'; text: string }
  | { kind: 'change'; id: string; change: Change; state: 'pending' | 'applied' | 'rejected'; undo?: World }
  | { kind: 'error'; text: string }

interface Chat {
  items: Item[]
  busy: boolean
  send: (text: string) => void
  stop: () => void
  decide: (id: string, ok: boolean) => void
  decideAll: (ok: boolean) => void
  undo: (id: string) => void
  clear: () => void
  apiKey: string
  setApiKey: (k: string) => void
  autoApply: boolean
  setAutoApply: (v: boolean) => void
}

const Ctx = createContext<Chat | null>(null)
export const useChat = () => {
  const c = useContext(Ctx)
  if (!c) throw new Error('ChatProvider がありません')
  return c
}

const toolLabel: Record<string, string> = {
  get_entity: '項目を読んでいます',
  get_scene: 'シーンを読んでいます',
  search_text: '検索しています',
  run_checks: '矛盾チェックを実行しています',
  snapshot_at: 'その時点の状態を調べています',
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const { world, update, setData } = useStore()
  const { sceneId } = useWriting()
  const [items, setItems] = useState<Item[]>([])
  const [busy, setBusy] = useState(false)
  const [apiKey, setKeyState] = useState(() => localStorage.getItem(KEY) ?? '')
  const [autoApply, setAutoState] = useState(() => localStorage.getItem(AUTO) === '1')
  const messages = useRef<Anthropic.MessageParam[]>([])
  /** 会話の最初に決めた指示文と、最後に AI に渡した要約 */
  const systemRef = useRef('')
  const digestRef = useRef('')
  /** 次に AI へ伝えること（元に戻した変更など） */
  const notes = useRef<string[]>([])
  const worldRef = useRef(world)
  worldRef.current = world
  const stream = useRef<{ abort: () => void } | null>(null)
  /** 承認待ちの道具呼び出し（全部決まったら会話を続ける） */
  const waiting = useRef<{ results: Anthropic.ToolResultBlockParam[]; pending: Map<string, Change> } | null>(null)

  // 世界を切り替えたら会話をやり直す
  useEffect(() => {
    messages.current = []
    systemRef.current = ''
    notes.current = []
    waiting.current = null
    setItems([])
  }, [world.id])

  const setApiKey = (k: string) => {
    localStorage.setItem(KEY, k)
    setKeyState(k)
  }
  const setAutoApply = (v: boolean) => {
    localStorage.setItem(AUTO, v ? '1' : '0')
    setAutoState(v)
  }

  const push = (it: Item) => setItems((xs) => [...xs, it])

  /** 変更を反映して、元に戻すための世界を返す */
  const applyChange = (change: Change) => {
    const before = structuredClone(worldRef.current)
    update(change.apply)
    return before
  }

  /** AI とのやりとりを、道具の呼び出しがなくなるまで続ける */
  const loop = async () => {
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
    setBusy(true)
    let retries = 0
    try {
      for (let turn = 0; turn < 20; turn++) {
        // 指示文は会話の最初の形のまま固定する（変えると、それまでの思考の記録が使えなくなる）
        const w = worldRef.current
        if (!systemRef.current) {
          systemRef.current = SYSTEM + '\n\n' + worldDigest(w)
          digestRef.current = worldDigest(w)
        }
        // データが変わっていたら、会話の後ろに最新の要約を追記する（前の履歴は書き換えない）
        const digest = worldDigest(w)
        const last = messages.current[messages.current.length - 1]
        if ((digest !== digestRef.current || notes.current.length) && last?.role === 'user') {
          const head = notes.current.length ? notes.current.join('\n') + '\n\n' : ''
          messages.current.push({ role: 'system', content: `${head}データが変わりました。最新の世界の要約です（これより前の要約は古い）：\n\n${digest}` })
          digestRef.current = digest
          notes.current = []
        }
        const s = client.messages.stream({
          model: MODEL,
          max_tokens: 64000,
          cache_control: { type: 'ephemeral' },
          system: systemRef.current,
          tools: TOOLS.map((t) => ({ ...t, eager_input_streaming: true })),
          messages: messages.current,
        })
        stream.current = s
        // 返事の文字は届いた分だけ表示する（更新関数の中で状態を書き換えない：開発時は2回呼ばれるため）
        const replyId = crypto.randomUUID()
        let reply = ''
        s.on('text', (delta) => {
          const first = reply === ''
          reply += delta
          const text = reply
          setItems((xs) => (first ? [...xs, { kind: 'assistant', id: replyId, text }] : xs.map((x) => (x.kind === 'assistant' && x.id === replyId ? { ...x, text } : x))))
        })

        let msg: Anthropic.Message
        try {
          msg = await s.finalMessage()
          retries = 0
        } catch (err) {
          // 道具の入力が読めなかった・接続が切れた場合は1回だけやり直す。API のエラーはそのまま
          if (err instanceof Anthropic.APIUserAbortError || err instanceof Anthropic.APIError || retries++ >= 1) throw err
          continue
        }

        if (msg.stop_reason === 'refusal') {
          push({ kind: 'error', text: 'この依頼には答えられないと判断されました。言い方を変えてみてください。' })
          return
        }
        const uses = msg.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use')
        if (msg.stop_reason === 'max_tokens' && uses.length) {
          push({ kind: 'error', text: '応答が長すぎて途中で切れました。範囲を絞ってもう一度頼んでください。' })
          return
        }
        messages.current.push({ role: 'assistant', content: msg.content })
        if (msg.stop_reason === 'pause_turn') continue
        if (!uses.length) {
          if (!msg.content.some((b) => b.type === 'text' && b.text.trim())) push({ kind: 'error', text: 'AI の返事が空でした。もう一度頼んでみてください。' })
          return
        }

        const results: Anthropic.ToolResultBlockParam[] = []
        const pending = new Map<string, Change>()
        for (const u of uses) {
          const r = runTool(worldRef.current, u.name, u.input)
          if ('error' in r) {
            results.push({ type: 'tool_result', tool_use_id: u.id, is_error: true, content: r.error })
          } else if ('text' in r) {
            push({ kind: 'tool', text: toolLabel[u.name] ?? u.name })
            results.push({ type: 'tool_result', tool_use_id: u.id, content: r.text })
          } else if (autoApply) {
            const undo = applyChange(r.change)
            push({ kind: 'change', id: u.id, change: r.change, state: 'applied', undo })
            results.push({ type: 'tool_result', tool_use_id: u.id, content: '反映しました' })
          } else {
            pending.set(u.id, r.change)
            push({ kind: 'change', id: u.id, change: r.change, state: 'pending' })
          }
        }
        if (pending.size) {
          // ユーザーが決めるまで止める（decide で続きを始める）
          waiting.current = { results, pending }
          return
        }
        messages.current.push({ role: 'user', content: results })
      }
    } catch (err) {
      if (err instanceof Anthropic.APIUserAbortError) push({ kind: 'error', text: '止めました。' })
      else if (err instanceof Anthropic.AuthenticationError) push({ kind: 'error', text: 'API キーが正しくありません。設定を確認してください。' })
      else if (err instanceof Anthropic.RateLimitError) push({ kind: 'error', text: '利用の上限に達しました。少し待ってから試してください。' })
      else if (err instanceof Anthropic.APIConnectionError) push({ kind: 'error', text: '接続できませんでした。ネットワークを確認してください。' })
      else if (err instanceof Anthropic.APIError) push({ kind: 'error', text: `エラー（${err.status}）：${err.message}` })
      else push({ kind: 'error', text: String(err) })
      // 途中で終わった会話は、最後の assistant の道具呼び出しが宙に浮かないように戻す
      const last = messages.current[messages.current.length - 1]
      if (last?.role === 'assistant' && Array.isArray(last.content) && last.content.some((b) => b.type === 'tool_use')) messages.current.pop()
    } finally {
      stream.current = null
      if (!waiting.current) setBusy(false)
    }
  }

  const send = (text: string) => {
    const t = text.trim()
    if (!t || busy || waiting.current) return
    push({ kind: 'user', text: t })
    const open = findScene(worldRef.current, sceneId)
    messages.current.push({ role: 'user', content: open ? `${t}\n\n（本文エディタで開いているシーン：${open.scene.id}「${open.scene.title}」）` : t })
    loop()
  }

  /** 承認待ちがすべて決まったら会話を続ける */
  const resumeIfDone = () => {
    const wt = waiting.current
    if (!wt || wt.pending.size) return
    waiting.current = null
    messages.current.push({ role: 'user', content: wt.results })
    loop()
  }

  const decideOne = (id: string, ok: boolean) => {
    const wt = waiting.current
    const change = wt?.pending.get(id)
    if (!wt || !change) return
    wt.pending.delete(id)
    let undo: World | undefined
    if (ok) undo = applyChange(change)
    wt.results.push({ type: 'tool_result', tool_use_id: id, content: ok ? 'ユーザーが承認し、反映しました' : 'ユーザーが却下しました。反映していません' })
    setItems((xs) => xs.map((x) => (x.kind === 'change' && x.id === id ? { ...x, state: ok ? 'applied' : 'rejected', undo } : x)))
  }

  const decide = (id: string, ok: boolean) => {
    decideOne(id, ok)
    resumeIfDone()
  }

  const decideAll = (ok: boolean) => {
    for (const id of [...(waiting.current?.pending.keys() ?? [])]) decideOne(id, ok)
    resumeIfDone()
  }

  /** 反映した変更を、反映する前の状態に戻す（その後の編集も戻る） */
  const undo = (id: string) => {
    const it = items.find((x) => x.kind === 'change' && x.id === id)
    if (!it || it.kind !== 'change' || !it.undo) return
    const before = it.undo
    setData((d) => ({ ...d, worlds: d.worlds.map((w) => (w.id === before.id ? before : w)) }))
    setItems((xs) => xs.map((x) => (x.kind === 'change' && x.id === id ? { ...x, state: 'rejected', undo: undefined } : x)))
    notes.current.push(`ユーザーが「${it.change.title}」を元に戻しました。`)
    push({ kind: 'tool', text: `「${it.change.title}」を元に戻しました` })
  }

  /** 止める。承認待ちの変更はすべて却下にして、続きは始めない */
  const stop = () => {
    stream.current?.abort()
    const wt = waiting.current
    if (wt) {
      for (const id of [...wt.pending.keys()]) decideOne(id, false)
      waiting.current = null
      messages.current.push({ role: 'user', content: wt.results })
      setBusy(false)
    }
  }

  const clear = () => {
    stop()
    messages.current = []
    systemRef.current = ''
    notes.current = []
    waiting.current = null
    setItems([])
    setBusy(false)
  }

  return (
    <Ctx.Provider value={{ items, busy, send, stop, decide, decideAll, undo, clear, apiKey, setApiKey, autoApply, setAutoApply }}>
      {children}
    </Ctx.Provider>
  )
}

const EXAMPLES = ['矛盾しているところを探して、直し方を提案して', '人物の相関を整理して、足りない関係を追加して', '今開いているシーンの本文と設定が食い違っていないか見て', 'カイの過去の出来事を年表に足す案を出して']

export function AiChatView() {
  const c = useChat()
  const [text, setText] = useState('')
  const [keyDraft, setKeyDraft] = useState('')
  const [showKey, setShowKey] = useState(!c.apiKey)
  const end = useRef<HTMLDivElement>(null)
  const pendingCount = c.items.filter((x) => x.kind === 'change' && x.state === 'pending').length

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" })
  }, [c.items])

  const submit = () => {
    c.send(text)
    setText('')
  }

  return (
    <div className="view ai-chat">
      <div className="toolbar">
        <span className="muted small"><Sparkles size={13} /> Claude Haiku 5.5</span>
        <label className="inline small" title="オンにすると、AI の変更を確認なしで反映します（あとで元に戻せます）">
          <input type="checkbox" checked={c.autoApply} onChange={(e) => c.setAutoApply(e.target.checked)} /> 変更を確認なしで反映
        </label>
        <span className="spacer" />
        <button className="small" onClick={() => setShowKey(!showKey)}><KeyRound size={13} /> API キー</button>
        <button className="small" onClick={c.clear} disabled={!c.items.length}><Trash2 size={13} /> 会話を消す</button>
      </div>

      {showKey && (
        <div className="ai-key">
          <p className="small">
            Anthropic の API キーを入れてください（<a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">Claude Console</a> で作れます）。
            キーはこのブラウザの中だけに保存され、Anthropic の API にだけ送られます。
          </p>
          <div className="media-add">
            <input type="password" value={keyDraft} onChange={(e) => setKeyDraft(e.target.value)} placeholder={c.apiKey ? '保存済み（変えるときだけ入力）' : 'sk-ant-...'} aria-label="API キー" autoComplete="off" />
            <button className="small primary" disabled={!keyDraft.trim()} onClick={() => { c.setApiKey(keyDraft.trim()); setKeyDraft(''); setShowKey(false) }}>保存</button>
            {c.apiKey && <button className="small" onClick={() => c.setApiKey('')}>消す</button>}
          </div>
        </div>
      )}

      <div className="ai-log">
        {c.items.length === 0 && (
          <div className="ai-empty">
            <p className="muted">世界観・年表・シーンの本文を AI が読んで、相談に乗ったり直したりします。変更は確認してから反映します。</p>
            <div className="ai-examples">
              {EXAMPLES.map((e) => <button key={e} className="small" disabled={!c.apiKey} onClick={() => c.send(e)}>{e}</button>)}
            </div>
          </div>
        )}
        {c.items.map((it, i) => {
          switch (it.kind) {
            case 'user':
              return <div key={i} className="ai-msg user">{it.text}</div>
            case 'assistant':
              return <div key={i} className="ai-msg assistant">{it.text}</div>
            case 'tool':
              return <div key={i} className="ai-tool muted small">{it.text}</div>
            case 'error':
              return <div key={i} className="ai-tool error small">{it.text}</div>
            case 'change':
              return (
                <div key={i} className={`ai-change ${it.state}`}>
                  <div className="ai-change-head">
                    <strong>{it.change.title}</strong>
                    <span className="spacer" />
                    {it.state === 'pending' && (
                      <>
                        <button className="small" onClick={() => c.decide(it.id, false)}><X size={13} /> 却下</button>
                        <button className="small primary" onClick={() => c.decide(it.id, true)}><Check size={13} /> 反映</button>
                      </>
                    )}
                    {it.state === 'applied' && (
                      <>
                        <span className="ok small">反映済み</span>
                        {it.undo && <button className="small" onClick={() => c.undo(it.id)} title="この変更の前の状態に戻します（その後の編集も戻ります）"><RotateCcw size={13} /> 元に戻す</button>}
                      </>
                    )}
                    {it.state === 'rejected' && <span className="muted small">反映していません</span>}
                  </div>
                  {it.change.reason && <p className="small muted">{it.change.reason}</p>}
                  <table className="ai-diff">
                    <tbody>
                      {it.change.diff.map(([k, a, b], j) => (
                        <tr key={j}>
                          <th>{k}</th>
                          <td className="before">{a || '（なし）'}</td>
                          <td className="after">{b}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
          }
        })}
        {c.busy && pendingCount === 0 && <div className="ai-tool muted small">考えています…</div>}
        {pendingCount > 1 && (
          <div className="btns">
            <button className="small" onClick={() => c.decideAll(false)}>すべて却下</button>
            <button className="small primary" onClick={() => c.decideAll(true)}>すべて反映（{pendingCount}件）</button>
          </div>
        )}
        <div ref={end} />
      </div>

      <div className="ai-input">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
          rows={2}
          placeholder={c.apiKey ? '相談や頼みごとを書く（Enter で送信、Shift+Enter で改行）' : '先に API キーを設定してください'}
          disabled={!c.apiKey}
          aria-label="AI への入力"
        />
        {c.busy ? (
          <button onClick={c.stop} title="止める"><Square size={14} /></button>
        ) : (
          <button className="primary" onClick={submit} disabled={!text.trim() || !c.apiKey || pendingCount > 0} title="送信"><Send size={14} /></button>
        )}
      </div>
    </div>
  )
}
