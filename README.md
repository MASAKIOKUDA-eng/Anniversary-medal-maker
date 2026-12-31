# Anniversary-medal-maker
記念メダル製造風アプリ

メインフレームのオンライン端末のような画面で、自分だけの記念メダルを作り、画像にして X に投稿できます。
図柄と金属の陰影は Rust で書き、WebAssembly としてブラウザの中で動かします。

## 動かす

Rust は `rust-toolchain.toml` の版が自動で入ります（rustup を使っている場合）。

```bash
./build.sh   # Rust を変えたときだけ
python3 -m http.server 8000 --bind 127.0.0.1 -d web
```

http://localhost:8000 を開きます。

## 操作

番号と文字を入れて ENTER で刻印します。画面の表示を押しても同じ操作ができます。

| キー | 動き | キー | 動き |
|---|---|---|---|
| ENTER | 刻印（刻印中はとばす） | F7 | 表と裏の切り替え |
| F2 | おまかせ | F8 | 画像保存 |
| F3 | 前の図柄に戻す | F9 | X の投稿画面 |
| F4 | 同じ種類の別の絵柄 | F10 | 音 |

## 構成

| 場所 | 役割 |
|---|---|
| `crates/medal-core` | 図柄・高さマップ・陰影。`unsafe` 禁止、外部クレート 0 |
| `crates/medal-wasm` | ブラウザとの境界。番号と大きさを確かめる |
| `web/` | 画面。JavaScript のライブラリは使わない |
| `web/fonts` | 同梱の書体 DotGothic16（SIL OFL 1.1） |
| `web/_headers` | CSP などのセキュリティヘッダー |
| `wrangler.jsonc` | medal.mob.engineer の配信設定（Cloudflare Workers）。手順は `docs/deploy.md` |
| `docs/` | 要件と計画 |

## 安全のための決まり

- 入力した文字は端末の中だけで処理し、送信も保存もしません
- 入力は canvas に描くだけで、HTML として扱いません
- 依存と GitHub Actions は版を固定します。外部クレートが増えると CI が止まります

## 開発

AI-DLC（`.aidlc-version` で固定）を使います。main へは PR で入れます。
