# プロットノート（plot-app）

ゲーム・短編動画・小説のための、自分用のプロット作成Webアプリ。
世界観と世界年表を土台にして、その上に作品（シーンの並び）を作る。

- 公開先：https://shiron0908.github.io/plot-app/（main に push すると GitHub Actions で自動で公開）
- 設計：[docs/feature-analysis.md](docs/feature-analysis.md)
- 本体：`web/`（Vite + React + TypeScript）
- 保存先：ブラウザの IndexedDB（自動保存）。「データ」画面から JSON / Markdown で書き出せる

## 起動

```powershell
cd plot-app/web
npm install
npm run dev
```

初めて開くとサンプルの世界「灰の王国」が入っている。矛盾チェックで引っかかるデータもわざと入れてある。

## ファイル構成

| ファイル | 内容 |
|---|---|
| `src/types.ts` | データの型（世界・項目・出来事・関係・作品・シーン・伏線・情報開示） |
| `src/date.ts` | 世界の中の日時（年・月・日。月や日は省略可）の比較と表示 |
| `src/analysis.ts` | C1 時点ビュー、C2 担当範囲、C3 矛盾チェック、C4 伏線の状態の計算 |
| `src/store.tsx` | 状態管理と IndexedDB への自動保存 |
| `src/editors.tsx` | 各項目の編集ダイアログ |
| `src/StoryEditor.tsx` / `src/writing.tsx` | 右側に常に表示する本文エディタと、開いているシーンの管理 |
| `src/mentions.ts` | 本文の中から世界観の名前を見つける（自動リンク） |
| `src/media.tsx` | 画像・YouTube・参考リンクの表示と追加 |
| `src/nav.tsx` | 項目の詳細を開く・集中モードの切り替え |
| `src/ai/tools.ts` / `src/ai/AiChat.tsx` | AIチャット（Claude Haiku 5.5）：AI に渡す要約、読む・変える道具、承認画面 |
| `src/views/*` | 各画面 |
| `src/sample.ts` | サンプルの世界 |
